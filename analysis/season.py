"""Season-level analysis for the home page, built on six seasons of history, not just this one.

    award_race        Golden Boot and assists: projected finals, likely range, chance of winning
    team_units        best attack / midfield / defence now, and projected most goals / fewest conceded
    contender_cases   why each title and relegation candidate is where the simulation puts them
    patterns          long-window findings: breaks, star dependency, late goals, home advantage,
                      promoted sides, champions' pace, the new-manager bounce
"""
import math
from collections import defaultdict
from statistics import mean

import numpy as np

from analysis.preview import break_calendar


AVAILABILITY = 0.9
RATE_SD = 0.25


def _ord(n):
    return f"{n}{'th' if 11 <= n % 100 <= 13 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


# ---------------------------------------------------------------- Golden Boot / assists

def award_race(conn, season, prev_season, remaining, names, sims=20000, seed=11):
    """Project final goals and assists for the leading candidates.

    Rate per 90 = this season's non-penalty xG (or xA) per 90 blended with last season's, the blend
    trusting this season more as minutes build up; goals are then scaled by a shrunk finishing
    ratio (goals / xG over both seasons, pulled towards 1) and penalties added for the taker.
    Remaining minutes = the player's average share of his team's minutes x its remaining matches."""
    rng = np.random.default_rng(seed)
    pl = {}
    for s, key in ((season, "cur"), (prev_season, "prev")):
        for r in conn.execute("""SELECT s.player_id, s.team_id, SUM(s.minutes) AS mins, SUM(s.goals) AS g, SUM(s.assists) AS a,
                                         SUM(s.xa) AS xa, COUNT(*) AS apps
                                    FROM match_player_stats s JOIN matches m USING (match_id)
                                   WHERE m.season = ? GROUP BY s.player_id, s.team_id""", (s,)):
            e = pl.setdefault(r["player_id"], {"cur": {}, "prev": {}})
            prevd = e[key]
            prevd["mins"] = prevd.get("mins", 0) + (r["mins"] or 0)
            for k in ("g", "a", "xa", "apps"):
                prevd[k] = prevd.get(k, 0) + (r[k] or 0)
            if key == "cur":
                e["team"] = r["team_id"]
        for r in conn.execute("""SELECT sh.player_id, SUM(CASE WHEN situation != 'Penalty' THEN xg ELSE 0 END) AS npxg,
                                         SUM(CASE WHEN situation = 'Penalty' THEN 1 ELSE 0 END) AS pens,
                                         SUM(CASE WHEN situation != 'Penalty' AND outcome = 'Goal' THEN 1 ELSE 0 END) AS npg
                                    FROM shots sh JOIN matches m USING (match_id) WHERE m.season = ? GROUP BY sh.player_id""", (s,)):
            if r["player_id"] in pl:
                pl[r["player_id"]][key].update(npxg=r["npxg"] or 0, pens=r["pens"] or 0, npg=r["npg"] or 0)
    team_games = {t: n for t, n in conn.execute("""SELECT t, COUNT(*) FROM (SELECT home_team_id AS t FROM matches WHERE season = ? AND status = 'finished'
                                                     UNION ALL SELECT away_team_id FROM matches WHERE season = ? AND status = 'finished') GROUP BY t""", (season, season))}
    team_pens = defaultdict(int)
    for r in conn.execute("""SELECT sh.team_id, sh.player_id FROM shots sh JOIN matches m USING (match_id)
                              WHERE m.season IN (?, ?) AND situation = 'Penalty'""", (season, prev_season)):
        team_pens[(r["team_id"], r["player_id"])] += 1

    rows = []
    for pid, e in pl.items():
        cur, prev, team = e["cur"], e["prev"], e.get("team")
        if not team or not cur.get("mins"):
            continue
        mc, mp = cur["mins"], prev.get("mins", 0)
        w = mc / (mc + 900)                                        # 900 min of this season = half weight
        r_np = (w * cur.get("npxg", 0) / mc + (1 - w) * (prev.get("npxg", 0) / mp if mp >= 450 else cur.get("npxg", 0) / mc)) * 90
        r_xa = (w * cur.get("xa", 0) / mc + (1 - w) * (prev.get("xa", 0) / mp if mp >= 450 else cur.get("xa", 0) / mc)) * 90
        npg, npxg = cur.get("npg", 0) + prev.get("npg", 0), cur.get("npxg", 0) + prev.get("npxg", 0)
        finish = min(1.15, max(0.85, (npg + 8) / (npxg + 8)))      # finishing skill, shrunk towards 1 and capped
        pens_team = sum(v for (t, p), v in team_pens.items() if t == team)
        pen_share = team_pens.get((team, pid), 0) / pens_team if pens_team >= 2 else 0
        gp = team_games.get(team, 1)
        mins_per_game = mc / gp
        rem = remaining.get(team, 0) * AVAILABILITY          # players miss ~10% of games to injury, rotation, bans
        lam_g = (r_np * finish * mins_per_game / 90 + pen_share * 0.12 * 0.78) * rem
        lam_a = r_xa * mins_per_game / 90 * rem
        rows.append({"player_id": pid, "team_id": team, "name": names.get(pid, str(pid)), "goals": cur.get("g", 0), "assists": cur.get("a", 0),
                     "lam_g": lam_g, "lam_a": lam_a, "npxg90": round(r_np, 2), "xa90": round(r_xa, 2), "finish": round(finish, 2),
                     "mins_per_game": round(mins_per_game), "pen_share": round(pen_share, 2), "prev_goals": prev.get("g", 0), "prev_assists": prev.get("a", 0)})

    def race(key, lam_key, label, n_show=6):
        cand = sorted(rows, key=lambda r: -(r[key] + r[lam_key]))[:25]
        if not cand:
            return []
        # uncertainty in each player's true rate, not just match-to-match luck: a +/-25% (1 sd) multiplier per simulation
        mult = rng.lognormal(0.0, RATE_SD, size=(len(cand), sims))
        finals = np.array([[r[key]] for r in cand]) + rng.poisson(np.array([[r[lam_key]] for r in cand]) * mult)
        best = finals.max(axis=0)
        win = ((finals == best) / (finals == best).sum(axis=0)).sum(axis=1) / sims   # ties shared
        out = []
        for i, r in enumerate(cand):
            lo, hi = np.percentile(finals[i], [10, 90])
            why = (f"{r['npxg90' if key == 'goals' else 'xa90']:.2f} expected {label} per 90 (this season blended with last), "
                   f"{r['mins_per_game']} minutes a game")
            if key == "goals" and abs(r["finish"] - 1) >= 0.08:
                why += f", finishing {'above' if r['finish'] > 1 else 'below'} his chances over two seasons ({r['finish']:.2f}x)"
            if key == "goals" and r["pen_share"] >= 0.5:
                why += ", on penalties"
            out.append({**{k: r[k] for k in ("player_id", "team_id", "name")}, "now": r[key],
                        "projected": round(float(finals[i].mean()), 1), "low": int(lo), "high": int(hi),
                        "p_win": round(float(win[i]), 3), "why": why})
        out.sort(key=lambda r: -r["p_win"])
        return out[:n_show]

    return {"goals": race("goals", "lam_g", "goals"), "assists": race("assists", "lam_a", "assists")}


# ---------------------------------------------------------------- team units

def team_units(conn, season, dc, ens, remaining_fixtures, names):
    teams = {r[0] for r in conn.execute("SELECT home_team_id FROM matches WHERE season = ?", (season,))}
    played = defaultdict(list)
    for r in conn.execute("""SELECT home_team_id, away_team_id, home_goals_ft, away_goals_ft, home_xg, away_xg FROM matches
                              WHERE season = ? AND status = 'finished'""", (season,)):
        played[r["home_team_id"]].append((r["home_goals_ft"], r["away_goals_ft"], r["home_xg"], r["away_xg"]))
        played[r["away_team_id"]].append((r["away_goals_ft"], r["home_goals_ft"], r["away_xg"], r["home_xg"]))
    pos = dict(conn.execute("SELECT player_id, position FROM players").fetchall())
    units = []
    for t in teams:
        g = played.get(t, [])
        xi = ens.last_xi(t) if ens else []
        by = defaultdict(float)
        for p in xi:
            if p in ens.lm.index:
                i = ens.lm.index[p]
                role = {"Keeper": "def", "Defender": "def", "Midfielder": "mid", "Attacker": "att", "Forward": "att"}.get(pos.get(p), "mid")
                by["att" if role == "att" else role] += float(ens.lm.att[i] + ens.lm.dfn[i]) if role == "mid" else float(ens.lm.att[i] if role == "att" else ens.lm.dfn[i])
        # projections: goals still to come from the model over the remaining fixtures
        gf_rem = ga_rem = 0.0
        for h, a in remaining_fixtures:
            if t in (h, a):
                lam, mu = dc.rates(h, a)
                gf_rem += lam if t == h else mu
                ga_rem += mu if t == h else lam
        n = len(g) or 1
        sp = conn.execute("""SELECT SUM(CASE WHEN situation IN ('SetPiece','FromCorner','FreeKick','ThrowInSetPiece') THEN xg ELSE 0 END)
                               FROM shots sh JOIN matches m USING (match_id) WHERE m.season = ? AND sh.team_id = ?""", (season, t)).fetchone()[0] or 0
        xgf_t, xga_t = sum(x[2] or 0 for x in g), sum(x[3] or 0 for x in g)
        units.append({"xg_share": round(xgf_t / (xgf_t + xga_t), 3) if xgf_t + xga_t else 0.5,
                      "finishing": round(sum(x[0] for x in g) - xgf_t, 1), "sp_xg": round(sp / n, 2),"team_id": t, "games": len(g), "gf": sum(x[0] for x in g), "ga": sum(x[1] for x in g),
                      "xgf": round(sum(x[2] or 0 for x in g) / n, 2), "xga": round(sum(x[3] or 0 for x in g) / n, 2),
                      "att_players": round(by["att"], 3), "mid_players": round(by["mid"], 3), "def_players": round(by["def"], 3),
                      "proj_gf": round(sum(x[0] for x in g) + gf_rem), "proj_ga": round(sum(x[1] for x in g) + ga_rem)})

    def top(key, rev=True, n=3):
        return [u["team_id"] for u in sorted(units, key=lambda u: (-u[key] if rev else u[key]))[:n]]
    return {
        "units": units,
        "boards": [
            {"title": "Best attack", "key": "xgf", "teams": top("xgf"), "unit": "xG created per game",
             "note": "Chances created per game this season: the best single guide to future goals."},
            {"title": "Best defence", "key": "xga", "teams": top("xga", rev=False), "unit": "xG allowed per game",
             "note": "Chances allowed per game: fewer means a harder side to break down."},
            {"title": "Controls games", "key": "xg_share", "teams": top("xg_share"), "unit": "share of the chances",
             "note": "Share of all the xG in their matches: the side that dictates where the chances fall."},
            {"title": "Most clinical", "key": "finishing", "teams": top("finishing"), "unit": "goals minus xG",
             "note": "Goals scored above the quality of their chances. Big numbers rarely last."},
            {"title": "Set-piece threat", "key": "sp_xg", "teams": top("sp_xg"), "unit": "set-piece xG per game",
             "note": "Chances from corners, free kicks and throw-in routines."},
            {"title": "Most goals by May", "key": "proj_gf", "teams": top("proj_gf"), "unit": "projected goals",
             "note": "Goals so far plus the model's expected goals in every remaining fixture."},
            {"title": "Fewest conceded by May", "key": "proj_ga", "teams": top("proj_ga", rev=False), "unit": "projected goals against",
             "note": "Conceded so far plus the model's expected goals against in every remaining fixture."},
        ],
    }


# ---------------------------------------------------------------- title and relegation cases

def contender_cases(conn, season, prev_season, projection, table, dc, remaining_fixtures, names, injuries):
    """Two to four reasons per title and relegation candidate."""
    prev_table = {r["team_id"]: (i + 1, r["points"]) for i, r in enumerate(conn.execute(
        """WITH res AS (SELECT home_team_id AS t, home_goals_ft AS gf, away_goals_ft AS ga FROM matches WHERE season = ? AND status = 'finished'
                        UNION ALL SELECT away_team_id, away_goals_ft, home_goals_ft FROM matches WHERE season = ? AND status = 'finished')
           SELECT t AS team_id, SUM(CASE WHEN gf > ga THEN 3 WHEN gf = ga THEN 1 ELSE 0 END) AS points, SUM(gf) - SUM(ga) AS gd
             FROM res GROUP BY t ORDER BY points DESC, gd DESC""", (prev_season, prev_season)).fetchall())}
    current = {r[0] for r in conn.execute("SELECT home_team_id FROM matches WHERE season = ?", (season,))}
    strength = {t: float(sum(dc._params(t))) for t in current}
    rank = {t: i + 1 for i, t in enumerate(sorted(strength, key=lambda t: -strength[t]))}
    xpts = defaultdict(float)
    pts = {r["team_id"]: r["points"] for r in table}
    from analysis.match_report import _matrix
    from models.poisson_baseline import outcome_probs
    for r in conn.execute("SELECT home_team_id, away_team_id, home_xg, away_xg FROM matches WHERE season = ? AND status = 'finished'", (season,)):
        if r["home_xg"] is None:
            continue
        ph, pd, pa = outcome_probs(_matrix(max(r["home_xg"], 0.01), max(r["away_xg"], 0.01)))
        xpts[r["home_team_id"]] += 3 * ph + pd
        xpts[r["away_team_id"]] += 3 * pa + pd
    diff = {}
    for t in strength:
        opps = [a if h == t else h for h, a in remaining_fixtures if t in (h, a)]
        diff[t] = mean(strength.get(o, min(strength.values())) for o in opps) if opps else 0

    def case(t, kind):
        why = []
        pos, ppts = prev_table.get(t, (None, None))
        why.append(f"Last season: {_ord(pos)} with {ppts} points." if pos else "Promoted: no Premier League season last year to lean on.")
        why.append(f"The model rates them {_ord(rank.get(t, 20))} of {len(rank)} on attack and defence combined, weighting recent seasons, not just this one."
                   if t in {x for x in dc.teams} else "No Premier League history in the model yet, so it starts them at the level of past promoted sides.")
        if t in xpts and t in pts:
            gap = pts[t] - xpts[t]
            if abs(gap) >= 2:
                why.append(f"Their {pts[t]} points so far are {abs(gap):.0f} {'more' if gap > 0 else 'fewer'} than their chances deserved ({xpts[t]:.1f} expected points), so the table {'flatters' if gap > 0 else 'undersells'} them.")
        ranked = sorted(diff, key=lambda x: -diff[x])
        pos_d = ranked.index(t) + 1 if t in diff else None
        if pos_d and (pos_d <= 5 or pos_d >= 16):
            why.append(f"{'One of the toughest' if pos_d <= 5 else 'One of the kindest'} run-ins left: {_ord(pos_d)} hardest remaining schedule.")
        inj = injuries.get(t)
        if inj:
            why.append(f"Missing now: {inj}.")
        return {"team_id": t, "kind": kind, "why": why}

    title = sorted(projection["title"].items(), key=lambda kv: -kv[1])[:4]
    rel = sorted(projection["relegation"].items(), key=lambda kv: -kv[1])[:4]
    return {"title": [case(int(t), "title") | {"p": p} for t, p in title if p > 0.005],
            "relegation": [case(int(t), "relegation") | {"p": p} for t, p in rel if p > 0.02]}


# ---------------------------------------------------------------- long-window patterns

def patterns(conn, names):
    """Findings from every season in the db (2021/22 onwards), each with its sample size."""
    out = []
    rows = [dict(r) for r in conn.execute("""SELECT match_id, season, round, date_utc, home_team_id, away_team_id, home_goals_ft AS hg,
                                                     away_goals_ft AS ag, home_xg, away_xg FROM matches WHERE status = 'finished' ORDER BY date_utc""")]
    seasons = sorted({r["season"] for r in rows})

    # home advantage over time
    ha = []
    for s in seasons:
        rs = [r for r in rows if r["season"] == s]
        if len(rs) >= 100:
            ha.append((s, sum(r["hg"] > r["ag"] for r in rs) / len(rs), mean(r["hg"] - r["ag"] for r in rs)))
    if len(ha) >= 3:
        out.append({"title": "Home advantage", "figure": f"{round(ha[-1][1] * 100)}%",
                    "text": "Home win rate by season: " + ", ".join(f"{s[2:4]}/{s[7:9]} {round(w * 100)}%" for s, w, _ in ha)
                            + f". Home sides average {ha[-1][2]:+.2f} goals a game this season."})

    # first match after an international break
    br = break_calendar(conn)["first_after"]
    after = [r for r in rows if r["match_id"] in br]
    if len(after) >= 60:
        def upset_rate(rs):
            return mean((r["hg"] < r["ag"]) for r in rs)
        normal = [r for r in rows if r["match_id"] not in br]
        g_a, g_n = mean(r["hg"] + r["ag"] for r in after), mean(r["hg"] + r["ag"] for r in normal)
        hw_a, hw_n = mean(r["hg"] > r["ag"] for r in after), mean(r["hg"] > r["ag"] for r in normal)
        flat = abs(g_a - g_n) < 0.15 and abs(hw_a - hw_n) < 0.04
        out.append({"title": "After international breaks", "figure": f"{g_a:.2f}",
                    "text": f"Across {len(after)} first-games-back since 2021: {g_a:.2f} goals a game against {g_n:.2f} otherwise, "
                            f"home sides winning {round(hw_a * 100)}% (normally {round(hw_n * 100)}%). "
                            + ("League-wide, breaks change almost nothing; any effect is club by club, and match previews flag the clubs where it's real."
                               if flat else "A real shift worth factoring in.")})

    # late goals
    g = conn.execute("SELECT minute FROM goals").fetchall()
    if g:
        late = sum(1 for x in g if x["minute"] >= 76) / len(g)
        out.append({"title": "The last 15 minutes", "figure": f"{round(late * 100)}%",
                    "text": f"Of {len(g):,} goals since 2021, {round(late * 100)}% came after the 75th minute: the busiest spell of any game, as legs tire and trailing sides chase."})

    # promoted sides
    prom = []
    for i in range(1, len(seasons)):
        prev_teams = {r["home_team_id"] for r in rows if r["season"] == seasons[i - 1]}
        cur = [r for r in rows if r["season"] == seasons[i]]
        if len(cur) < 380:
            continue
        teams = {r["home_team_id"] for r in cur}
        new = teams - prev_teams
        pts = defaultdict(int)
        for r in cur:
            pts[r["home_team_id"]] += 3 if r["hg"] > r["ag"] else 1 if r["hg"] == r["ag"] else 0
            pts[r["away_team_id"]] += 3 if r["ag"] > r["hg"] else 1 if r["hg"] == r["ag"] else 0
        order = sorted(teams, key=lambda t: -pts[t])
        for t in new:
            prom.append((pts[t], order.index(t) + 1 <= 17))
    if len(prom) >= 6:
        out.append({"title": "Promoted sides", "figure": f"{sum(s for _, s in prom)}/{len(prom)}",
                    "text": f"Of {len(prom)} promoted clubs since 2022/23, {sum(s for _, s in prom)} stayed up. They averaged {mean(p for p, _ in prom):.0f} points."})

    # champions' pace
    champs = []
    for s in seasons:
        rs = [r for r in rows if r["season"] == s]
        if len(rs) < 380:
            continue
        pts, by_round = defaultdict(int), defaultdict(dict)
        for r in rs:
            pts[r["home_team_id"]] += 3 if r["hg"] > r["ag"] else 1 if r["hg"] == r["ag"] else 0
            pts[r["away_team_id"]] += 3 if r["ag"] > r["hg"] else 1 if r["hg"] == r["ag"] else 0
            for t in (r["home_team_id"], r["away_team_id"]):
                by_round[t][r["round"]] = pts[t]
        champ = max(pts, key=pts.get)
        champs.append((s, names.get(champ, "?"), pts[champ], by_round[champ]))
    if champs:
        out.append({"title": "Champions' pace", "figure": f"{round(mean(c[2] for c in champs))}",
                    "text": "Title winners since 2021: " + ", ".join(f"{c[1]} {c[2]} pts ({c[0][2:4]}/{c[0][7:9]})" for c in champs)
                            + ". After ten rounds they averaged " + f"{mean(c[3].get(10, 0) for c in champs):.0f} points."})

    # new-manager bounce
    tn = conn.execute("""SELECT ct.team_id, ct.start_date FROM coach_tenures ct
                          WHERE ct.start_date > (SELECT MIN(date_utc) FROM matches) """).fetchall()
    before_ppg, after_ppg = [], []
    for r in tn:
        ms = [x for x in rows if r["team_id"] in (x["home_team_id"], x["away_team_id"])]
        pre = [x for x in ms if x["date_utc"][:10] < r["start_date"]][-6:]
        post = [x for x in ms if x["date_utc"][:10] >= r["start_date"]][:6]
        if len(pre) == 6 and len(post) == 6:
            f = lambda x: 3 if (x["hg"] > x["ag"]) == (x["home_team_id"] == r["team_id"]) and x["hg"] != x["ag"] else 1 if x["hg"] == x["ag"] else 0
            before_ppg.append(mean(f(x) for x in pre))
            after_ppg.append(mean(f(x) for x in post))
    if len(before_ppg) >= 8:
        out.append({"title": "The new-manager bounce", "figure": f"{mean(after_ppg) - mean(before_ppg):+.2f}",
                    "text": f"Across {len(before_ppg)} managerial changes since 2021, sides took {mean(before_ppg):.2f} points a game in the six before and "
                            f"{mean(after_ppg):.2f} in the six after. Part of that is just regression: sides sack managers after unusually bad runs."})
    return out


def star_dependency(conn, season, ens, names, n=5):
    """Clubs leaning hardest on one player: his share of the team's xG + xA, and how the team does without him."""
    out = []
    teams = {r[0] for r in conn.execute("SELECT home_team_id FROM matches WHERE season = ?", (season,))}
    for t in teams:
        rows = conn.execute("""SELECT s.player_id, SUM(COALESCE(s.xg,0) + COALESCE(s.xa,0)) AS inv, SUM(s.minutes) AS mins
                                 FROM match_player_stats s JOIN matches m USING (match_id)
                                WHERE s.team_id = ? AND m.season = ? GROUP BY s.player_id""", (t, season)).fetchall()
        tot = sum(r["inv"] or 0 for r in rows)
        if tot < 3:
            continue
        star = max(rows, key=lambda r: r["inv"] or 0)
        share = (star["inv"] or 0) / tot
        rating = ""
        if ens and star["player_id"] in ens.lm.index:
            att = float(ens.lm.att[ens.lm.index[star["player_id"]]])
            if att > 0.01:
                rating = f" Without him the player model expects about {round((1 - math.exp(-att)) * 100)}% fewer expected goals."
        out.append({"team_id": t, "player_id": star["player_id"], "name": names.get(star["player_id"], "?"), "share": round(share, 2),
                    "text": f"{names.get(star['player_id'], '?')} is involved in {round(share * 100)}% of {names[t]}'s expected goals and assists this season.{rating}"})
    out.sort(key=lambda r: -r["share"])
    return out[:n]


# ---------------------------------------------------------------- the deserved table

def _match_xpts(conn, m):
    """(home xPts, away xPts) from replaying the match's shots; None when the match has no shots."""
    from analysis.match_report import match_shots, xg_verdict
    v = xg_verdict(match_shots(conn, m["match_id"]), m["home_team_id"])
    return tuple(v["xpts"]) if v else None


def deserved_table(conn, season, upto=None):
    """Points against deserved points: every match's shots replayed with their xG, summed per club.
    upto: only matches before this date (for the predictive check)."""
    q = "SELECT * FROM matches WHERE season = ? AND status = 'finished'" + (" AND date_utc < ?" if upto else "")
    rows = {}
    for m in conn.execute(q, (season, upto) if upto else (season,)):
        x = _match_xpts(conn, m)
        if x is None:
            continue
        hg, ag = m["home_goals_ft"], m["away_goals_ft"]
        for t, xp, gf, ga in ((m["home_team_id"], x[0], hg, ag), (m["away_team_id"], x[1], ag, hg)):
            r = rows.setdefault(t, {"team_id": t, "played": 0, "pts": 0, "xpts": 0.0})
            r["played"] += 1
            r["pts"] += 3 if gf > ga else 1 if gf == ga else 0
            r["xpts"] += xp
    out = sorted(rows.values(), key=lambda r: -r["xpts"])
    for i, r in enumerate(out, 1):
        r["xpts"] = round(r["xpts"], 1)
        r["gap"] = round(r["pts"] - r["xpts"], 1)          # + = more points than the chances deserved
        r["deserved_pos"] = i
    return out


def deserved_check(conn, seasons):
    """Does the deserved table after half a season predict second-half points per game better than
    the real table does? Returns mean absolute error of each, pooled over the seasons."""
    err = {"pts": [], "xpts": []}
    for s in seasons:
        dates = [r[0] for r in conn.execute("SELECT date_utc FROM matches WHERE season = ? AND status = 'finished' ORDER BY date_utc", (s,))]
        if len(dates) < 380:
            continue
        mid = dates[190]
        first = {r["team_id"]: r for r in deserved_table(conn, s, upto=mid)}
        full = {r["team_id"]: r for r in deserved_table(conn, s)}
        for t, a in first.items():
            b = full[t]
            later = (b["pts"] - a["pts"]) / max(1, b["played"] - a["played"])
            err["pts"].append(abs(a["pts"] / a["played"] - later))
            err["xpts"].append(abs(a["xpts"] / a["played"] - later))
    return {k: round(float(np.mean(v)), 3) for k, v in err.items()}, len(err["pts"])


if __name__ == "__main__":
    from ingest import db
    from ingest.constants import SEASONS
    conn = db.connect()
    seasons = [r[0] for r in conn.execute("SELECT DISTINCT season FROM matches ORDER BY season")]
    e, n = deserved_check(conn, seasons)
    print(f"second-half points a game, predicted from the first half ({n} club-seasons): mean abs error "
          f"real table {e['pts']}, deserved table {e['xpts']}")
    assert e["xpts"] < e["pts"], "the deserved table no longer predicts better than the real one: change the page's wording"
    for r in deserved_table(conn, max(SEASONS))[:5]:
        print(r)
