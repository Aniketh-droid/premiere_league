"""Previews for upcoming fixtures: team news priced by the player model, likely scorers and
creators, a cards outlook, and the trends worth watching, each with its reason. Uses only
matches before kick-off (six seasons of history in the db) and the latest team news.

    team_news      who is missing and what each absence costs, from player ratings
    scorers        anytime-scorer and assist chances from each player's recent share of his team's chances
    cards          expected bookings, from both teams' habits, derby history and the most-booked players
    trends         form, streaks, splits and history that bear on this fixture
"""
import math
from collections import defaultdict
from statistics import mean

from analysis import players
from analysis.club_facts import derby

LOOKBACK = 8              # team matches used for players' shares of chances
PEN_XG = 0.78


def _team_matches(conn, team_id, before, n=None, season=None):
    q = """SELECT match_id, season, date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft, home_xg, away_xg
             FROM matches WHERE status = 'finished' AND date_utc < ? AND (home_team_id = ? OR away_team_id = ?)"""
    args = [before, team_id, team_id]
    if season:
        q += " AND season = ?"
        args.append(season)
    q += " ORDER BY date_utc DESC" + (f" LIMIT {int(n)}" if n else "")
    rows = [dict(r) for r in conn.execute(q, args)]
    for r in rows:
        home = r["home_team_id"] == team_id
        r["gf"], r["ga"] = (r["home_goals_ft"], r["away_goals_ft"]) if home else (r["away_goals_ft"], r["home_goals_ft"])
        r["xgf"], r["xga"] = (r["home_xg"], r["away_xg"]) if home else (r["away_xg"], r["home_xg"])
        r["venue"], r["opp"] = ("H", r["away_team_id"]) if home else ("A", r["home_team_id"])
        r["pts"] = 3 if r["gf"] > r["ga"] else 1 if r["gf"] == r["ga"] else 0
    return rows


# ---------------------------------------------------------------- team news

def team_news(conn, match, ens, names):
    out = {}
    for team in (match["home_team_id"], match["away_team_id"]):
        rows = conn.execute("SELECT player_id, name, reason, expected_return FROM match_unavailable WHERE match_id = ? AND team_id = ?",
                            (match["match_id"], team)).fetchall()
        recent = [r["match_id"] for r in _team_matches(conn, team, match["date_utc"], 6)]
        items = []
        for r in rows:
            starts = sum(1 for mid in recent if conn.execute(
                "SELECT 1 FROM match_lineups WHERE match_id = ? AND player_id = ? AND starter = 1", (mid, r["player_id"])).fetchone())
            att = dfn = 0.0
            if ens and r["player_id"] in ens.lm.index:
                i = ens.lm.index[r["player_id"]]
                att, dfn = float(ens.lm.att[i]), float(ens.lm.dfn[i])
            # a regular starter's absence: his side creates exp(-att) as much and concedes exp(def) as much
            cost = []
            if starts >= 3 and att > 0.015:
                cost.append(f"{round((1 - math.exp(-att)) * 100)}% fewer expected goals")
            if starts >= 3 and dfn > 0.015:
                cost.append(f"{round((math.exp(dfn) - 1) * 100)}% more expected goals conceded")
            impact = (att + dfn) if starts >= 3 else 0
            back = (r["expected_return"] or "").lower()
            back = "" if not back else ", doubtful" if back == "doubtful" else f", expected back {back}"
            text = f"{r['name']}: {r['reason'] or 'out'}{back}"
            text += f". Started {starts} of the last {len(recent)}."
            if cost:
                text += f" Without him the player model expects roughly {' and '.join(cost)}."
            elif starts >= 3:
                text += " The ratings see him as close to average, so little change."
            else:
                text += " Not a regular starter lately, so little change."
            items.append({"player_id": r["player_id"], "name": r["name"], "impact": round(impact, 3), "text": text})
        items.sort(key=lambda x: -x["impact"])
        out[str(team)] = items
    return out


# ---------------------------------------------------------------- scorers and creators

def _n(k, word):
    return f"{k} {word}" + ("" if k == 1 else "s")


def scorers(conn, match, ens, names, unavailable, form=None):
    """Anytime-scorer / assist chances for each side's likely players, strongest first."""
    out = {}
    for team, is_home in ((match["home_team_id"], True), (match["away_team_id"], False)):
        lam_team = ens.rates(match["home_team_id"], match["away_team_id"])[0 if is_home else 1] if ens else 1.3
        mids = [r["match_id"] for r in _team_matches(conn, team, match["date_utc"], LOOKBACK)]
        if not mids:
            out[str(team)] = []
            continue
        ph = ",".join("?" * len(mids))
        shots = conn.execute(f"""SELECT player_id, situation, xg FROM shots WHERE team_id = ? AND match_id IN ({ph})""", [team, *mids]).fetchall()
        team_np = sum(s["xg"] or 0 for s in shots if s["situation"] != "Penalty") or 1e-9
        pens = defaultdict(int)
        for s in shots:
            if s["situation"] == "Penalty":
                pens[s["player_id"]] += 1
        pen_rate = sum(pens.values()) / len(mids)                      # penalties per match lately
        taker = max(pens, key=pens.get) if pens else None
        np_by = defaultdict(float)
        for s in shots:
            if s["situation"] != "Penalty":
                np_by[s["player_id"]] += s["xg"] or 0
        stats = conn.execute(f"""SELECT player_id, SUM(minutes) AS mins, COUNT(*) AS apps, SUM(xa) AS xa, SUM(goals) AS g, SUM(assists) AS a
                                  FROM match_player_stats WHERE team_id = ? AND match_id IN ({ph}) GROUP BY player_id""", [team, *mids]).fetchall()
        team_xa = sum((r["xa"] or 0) for r in stats) or 1e-9
        rows = []
        for r in stats:
            pid = r["player_id"]
            if pid in unavailable or not r["mins"]:
                continue
            exp_min = r["mins"] / len(mids)                         # includes games he didn't play
            share = np_by[pid] / team_np
            lam = lam_team * share * (1 if exp_min >= 30 else exp_min / 30)
            if pid == taker:
                lam += pen_rate * PEN_XG
            p_goal = 1 - math.exp(-lam)
            p_assist = 1 - math.exp(-lam_team * 0.7 * (r["xa"] or 0) / team_xa)
            if p_goal < 0.08 and p_assist < 0.08:
                continue
            mins = f"about {round(exp_min)} minutes a game"
            record = f"{_n(r['g'] or 0, 'goal')} and {_n(r['a'] or 0, 'assist')} in that spell"
            reason = f"{round(share * 100)}% of the team's open-play shot quality over the last {len(mids)}, {mins}"
            if pid == taker:
                reason += "; takes the penalties"
            xa_share = (r["xa"] or 0) / team_xa
            rows.append({"player_id": pid, "name": names.get(pid, str(pid)), "p_goal": round(p_goal, 3), "p_assist": round(p_assist, 3),
                         "reason": f"{reason}; {record}" + (f"; {fn}." if (fn := players.form_note((form or {}).get(pid))) else "."),
                         "assist_reason": f"sets up {round(xa_share * 100)}% of the team's chances (by expected assists) over the last {len(mids)}, {mins}; {record}."})
        rows.sort(key=lambda x: -x["p_goal"])
        out[str(team)] = rows[:5]
        out[f"{team}_creators"] = sorted(rows, key=lambda x: -x["p_assist"])[:3]
    return out


# ---------------------------------------------------------------- cards

def cards(conn, match, names, player_names, unavailable, derby_factor):
    home, away, before = match["home_team_id"], match["away_team_id"], match["date_utc"]

    def team_rate(team):
        mids = [r["match_id"] for r in _team_matches(conn, team, before, 10)]
        if not mids:
            return 1.8, []
        ph = ",".join("?" * len(mids))
        n = conn.execute(f"SELECT COUNT(*) FROM cards WHERE team_id = ? AND card_type = 'yellow' AND match_id IN ({ph})", [team, *mids]).fetchone()[0]
        players = conn.execute(f"""
            SELECT c.player_id, COUNT(*) AS y,
                   (SELECT SUM(minutes) FROM match_player_stats s WHERE s.player_id = c.player_id AND s.team_id = ? AND s.match_id IN ({ph})) AS mins
              FROM cards c WHERE c.team_id = ? AND c.card_type = 'yellow' AND c.match_id IN ({ph})
             GROUP BY c.player_id""", [team, *mids, team, *mids]).fetchall()
        risk = []
        for p in players:
            if p["player_id"] in unavailable or not p["mins"] or p["mins"] < 300:
                continue
            per90 = p["y"] / p["mins"] * 90
            risk.append({"player_id": p["player_id"], "name": player_names.get(p["player_id"], "?"), "per90": round(per90, 2),
                         "p": round(1 - math.exp(-per90 * min(1, p["mins"] / len(mids) / 90)), 3),
                         "reason": f"{_n(p['y'], 'yellow')} in his last {len(mids)} team games ({round(p['mins'])} minutes)"})
        risk.sort(key=lambda x: -x["p"])
        return n / len(mids), risk[:2]

    rh, ph_ = team_rate(home)
    ra, pa_ = team_rate(away)
    d = derby(names[home], names[away])
    exp_cards = (rh + ra) * (derby_factor if d else 1.0)
    p_over = 1 - sum(math.exp(-exp_cards) * exp_cards ** k / math.factorial(k) for k in range(4))
    why = [f"{names[home]} average {rh:.1f} yellows a game lately, {names[away]} {ra:.1f}."]
    if d:
        why.append(f"It's {d}: in the data, derbies average {round((derby_factor - 1) * 100)}% more cards than other games.")
    return {"expected": round(exp_cards, 1), "p_over_3_5": round(p_over, 3), "why": why, "at_risk": ph_ + pa_}


def derby_card_factor(conn, names):
    rows = conn.execute("SELECT m.match_id, m.home_team_id, m.away_team_id, (SELECT COUNT(*) FROM cards c WHERE c.match_id = m.match_id) AS n FROM matches m WHERE status = 'finished'").fetchall()
    d = [r["n"] for r in rows if derby(names.get(r["home_team_id"], ""), names.get(r["away_team_id"], ""))]
    o = [r["n"] for r in rows if not derby(names.get(r["home_team_id"], ""), names.get(r["away_team_id"], ""))]
    return (mean(d) / mean(o)) if d and o else 1.0


# ---------------------------------------------------------------- trends

def _streaks(rows):
    """Current runs, newest first."""
    out = {}
    def run(cond):
        n = 0
        for r in rows:
            if not cond(r):
                break
            n += 1
        return n
    out["unbeaten"] = run(lambda r: r["pts"] > 0)
    out["winless"] = run(lambda r: r["pts"] < 3)
    out["wins"] = run(lambda r: r["pts"] == 3)
    out["scored"] = run(lambda r: r["gf"] > 0)
    out["clean"] = run(lambda r: r["ga"] == 0)
    out["conceded"] = run(lambda r: r["ga"] > 0)
    return out


def trends(conn, match, names, breaks):
    home, away, before = match["home_team_id"], match["away_team_id"], match["date_utc"]
    facts = []

    def add(w, team, text):
        facts.append({"w": w, "team_id": team, "text": text})

    for team in (home, away):
        n = names[team]
        last = _team_matches(conn, team, before, 12)
        if not last:
            add(1.0, team, f"{n} have no Premier League history in the data: newly promoted, so the model leans on the average of past promoted sides.")
            continue
        st = _streaks(last)
        if st["unbeaten"] >= 5:
            add(st["unbeaten"] / 5, team, f"{n} are unbeaten in {st['unbeaten']} league games.")
        if st["winless"] >= 5:
            add(st["winless"] / 5, team, f"{n} haven't won in {st['winless']}.")
        if st["wins"] >= 3:
            add(st["wins"] / 3, team, f"{n} have won {st['wins']} in a row.")
        if st["scored"] >= 8:
            add(st["scored"] / 8, team, f"{n} have scored in {st['scored']} straight games.")
        if st["clean"] >= 3:
            add(st["clean"] / 3, team, f"{n} have kept {st['clean']} clean sheets in a row.")
        if st["conceded"] >= 8:
            add(st["conceded"] / 8, team, f"{n} have conceded in {st['conceded']} straight games.")
        # form on chances vs results over the last six
        six = last[:6]
        if len(six) == 6 and all(r["xgf"] is not None for r in six):
            xgd = sum(r["xgf"] - r["xga"] for r in six)
            gd = sum(r["gf"] - r["ga"] for r in six)
            pts = sum(r["pts"] for r in six)
            if xgd - gd >= 3:
                add(1.3, team, f"{n} have been unlucky: {pts} points from six, but the chances say better (xG difference {xgd:+.1f}, goal difference {gd:+d}). Results tend to follow chances.")
            elif gd - xgd >= 3:
                add(1.3, team, f"{n} have ridden their luck: goal difference {gd:+d} over six games from an xG difference of only {xgd:+.1f}. That usually cools.")
        # late goals over the last two seasons
        mids = [r["match_id"] for r in _team_matches(conn, team, before, 50)]
        if len(mids) >= 20:
            ph = ",".join("?" * len(mids))
            g = conn.execute(f"SELECT team_id, minute FROM goals WHERE match_id IN ({ph})", mids).fetchall()
            scored = [x["minute"] for x in g if x["team_id"] == team]
            conceded = [x["minute"] for x in g if x["team_id"] != team]
            if len(scored) >= 15 and sum(m >= 76 for m in scored) / len(scored) >= 0.32:
                add(1.1, team, f"{n} finish strongly: {round(sum(m >= 76 for m in scored) / len(scored) * 100)}% of their goals in the last {len(mids)} games came after the 75th minute (league norm about 25%).")
            if len(conceded) >= 15 and sum(m >= 76 for m in conceded) / len(conceded) >= 0.33:
                add(1.1, team, f"{n} fade late: {round(sum(m >= 76 for m in conceded) / len(conceded) * 100)}% of the goals they've conceded lately came after the 75th minute.")
            sp = conn.execute(f"SELECT SUM(CASE WHEN situation IN ('SetPiece','FromCorner','FreeKick','ThrowInSetPiece') THEN xg ELSE 0 END), SUM(xg) FROM shots WHERE team_id = ? AND match_id IN ({ph})", [team, *mids]).fetchone()
            if sp[1] and sp[0] / sp[1] >= 0.33:
                add(1.0, team, f"{n} rely on set pieces: {round(sp[0] / sp[1] * 100)}% of their xG over the last {len(mids)} games came from dead balls (league norm about 25%).")
        # after international breaks, across the six seasons
        if breaks.get("first_after"):
            if match["match_id"] in breaks["first_after"] or breaks.get("next_is_after_break"):
                rs = [r for r in _team_matches(conn, team, before) if r["match_id"] in breaks["first_after"]]
                if len(rs) >= 6:
                    ppg_b = mean(r["pts"] for r in rs)
                    allp = mean(r["pts"] for r in _team_matches(conn, team, before))
                    if abs(ppg_b - allp) >= 0.35:
                        add(1.4, team, f"This is {n}'s first game after an international break. Across {len(rs)} such games since 2021 they average {ppg_b:.2f} points, against {allp:.2f} normally.")
    # head to head, six seasons
    h2h = [r for r in _team_matches(conn, home, before) if r["opp"] == away]
    if len(h2h) >= 3:
        w = sum(r["pts"] == 3 for r in h2h); d = sum(r["pts"] == 1 for r in h2h); l = len(h2h) - w - d
        gpg = mean(r["gf"] + r["ga"] for r in h2h)
        text = f"Since 2021 these two have met {len(h2h)} times: {names[home]} {w} wins, {d} draws, {l} losses, {gpg:.1f} goals a game."
        at_home = [r for r in h2h if r["venue"] == "H"]
        if len(at_home) >= 3 and all(r["pts"] == 3 for r in at_home[:3]):
            text += f" {names[home]} have won the last {min(len(at_home), 3)} at home."
        elif not any(r["pts"] == 3 for r in h2h[:5]) and len(h2h) >= 5:
            text += f" {names[home]} haven't beaten them in the last {min(len(h2h), 5)}."
        add(1.2, None, text)
    facts.sort(key=lambda f: -f["w"])
    return [{k: v for k, v in f.items() if k != "w"} for f in facts[:7]]


def break_calendar(conn):
    """Matches that were a team's first after a break of 13+ days in the league calendar."""
    rows = conn.execute("SELECT match_id, date_utc, home_team_id, away_team_id FROM matches WHERE status IN ('finished','scheduled') ORDER BY date_utc").fetchall()
    last_seen, first_after = {}, set()
    from datetime import datetime
    d = lambda s: datetime.fromisoformat(s[:10]).toordinal()
    for r in rows:
        for t in (r["home_team_id"], r["away_team_id"]):
            if t in last_seen and d(r["date_utc"]) - last_seen[t] >= 13 and d(r["date_utc"]) - last_seen[t] <= 30:
                first_after.add(r["match_id"])
            last_seen[t] = d(r["date_utc"])
    return {"first_after": first_after}
