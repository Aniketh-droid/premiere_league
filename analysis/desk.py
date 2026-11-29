"""The manager's desk: how each current Premier League manager runs a game, from every
league match in the data since 2021/22 in which he picked the team.

Per manager: record, points per game home and away, the shapes he picks and what they
return, when and in what game state he changes things, what his substitutes produce, and
how often his sides recover from falling behind. Every figure is ranked against the other
current managers, so the page can say who changes things earliest or trusts his bench most.

    python -m analysis.desk
"""
import sqlite3
from collections import Counter, defaultdict

import numpy as np

from ingest.constants import DB_PATH, SEASONS

MIN_GAMES = 15           # fewer than this and a manager's patterns are noise

BUCKETS = [(0, 45, "1st half"), (46, 46, "Half-time"), (47, 60, "47-60"), (61, 70, "61-70"),
           (71, 80, "71-80"), (81, 200, "81+")]


def _pts(gf, ga):
    return 3 if gf > ga else 1 if gf == ga else 0


def manager_rows(conn):
    """Every league match each coach managed: result, shape, state, from his side's view."""
    rows = conn.execute("""
        SELECT c.coach_id, c.team_id, m.match_id, m.season, m.date_utc,
               m.home_team_id = c.team_id AS home,
               CASE WHEN m.home_team_id = c.team_id THEN m.home_goals_ft ELSE m.away_goals_ft END AS gf,
               CASE WHEN m.home_team_id = c.team_id THEN m.away_goals_ft ELSE m.home_goals_ft END AS ga,
               CASE WHEN m.home_team_id = c.team_id THEN m.home_goals_ht ELSE m.away_goals_ht END AS gf_ht,
               CASE WHEN m.home_team_id = c.team_id THEN m.away_goals_ht ELSE m.home_goals_ht END AS ga_ht,
               CASE WHEN m.home_team_id = c.team_id THEN m.home_xg ELSE m.away_xg END AS xgf,
               CASE WHEN m.home_team_id = c.team_id THEN m.away_xg ELSE m.home_xg END AS xga,
               f.formation
        FROM match_coaches c JOIN matches m USING (match_id)
        LEFT JOIN match_formations f ON f.match_id = c.match_id AND f.team_id = c.team_id
        WHERE m.status = 'finished'
        ORDER BY m.date_utc""").fetchall()
    by = defaultdict(list)
    for r in rows:
        by[r["coach_id"]].append(dict(r))
    return by


def change_swing(conn):
    """{(match_id, team_id): residual}: the side's xG difference per 90 after its first change minus
    before it, less the league's average for a first change made in the same game state at the same
    stage. A side that is behind attacks more whoever comes on; this takes that out, so + means his
    side did better after he changed things than sides normally do in that spot. Only first changes
    between 30' and 80' count: a shorter window either side is too noisy to read.
    It measures what happened after the change, not what the change caused."""
    from analysis.match_report import tmin
    from statistics import mean
    shots, goals, first = defaultdict(list), defaultdict(list), {}
    for mid, tid, mi, ad, xg in conn.execute("SELECT match_id, team_id, minute, added_time, xg FROM shots"):
        shots[mid].append((tmin(mi, ad), tid, xg or 0))
    for mid, tid, mi, ad in conn.execute("SELECT match_id, team_id, minute, added_time FROM goals"):
        goals[mid].append((tmin(mi, ad), tid))
    for mid, tid, mi in conn.execute("SELECT match_id, team_id, minute FROM substitutions"):
        t = tmin(mi)
        first[(mid, tid)] = min(first.get((mid, tid), 999), t)
    raw = {}
    for (mid, tid), t in first.items():
        if not 30 <= t <= 80 or mid not in shots:
            continue
        S = shots[mid]
        end = max([95] + [x[0] + 1 for x in S])
        diff = lambda lo, hi: sum((x if team == tid else -x) for tt, team, x in S if lo <= tt < hi)
        d = diff(t, end) / (end - t) * 90 - diff(0, t) / t * 90
        us = sum(1 for tt, team in goals[mid] if tt < t and team == tid)
        them = sum(1 for tt, team in goals[mid] if tt < t and team != tid)
        key = ("leading" if us > them else "trailing" if us < them else "level", 0 if t <= 55 else 1 if t <= 70 else 2)
        raw[(mid, tid)] = (d, key)
    by_key = defaultdict(list)
    for d, key in raw.values():
        by_key[key].append(d)
    base = {k: mean(v) for k, v in by_key.items()}
    return {k: d - base[key] for k, (d, key) in raw.items()}


def _tenure_start(conn, coach, team):
    """When his current spell at this club began, from the tenure table (may predate this data)."""
    r = conn.execute("SELECT MAX(start_date) FROM coach_tenures WHERE coach_id = ? AND team_id = ?", (coach, team)).fetchone()
    return r[0][:10] if r and r[0] else None


def desk(conn):
    names = dict(conn.execute("SELECT coach_id, name FROM coaches").fetchall())
    current = max(SEASONS)
    by = manager_rows(conn)
    subs = defaultdict(list)
    for r in conn.execute("SELECT match_id, team_id, minute, score_state, player_in_id FROM substitutions"):
        subs[(r[0], r[1])].append((r[2], r[3], r[4]))
    sub_goals = Counter()
    for mid, tid, scorer, minute in conn.execute("SELECT match_id, team_id, scorer_id, minute FROM goals WHERE is_own_goal = 0"):
        for m_, st, pin in subs.get((mid, tid), []):
            if pin == scorer and m_ <= minute:
                sub_goals[(mid, tid)] += 1
    first_goal = {}
    for mid, tid, minute, added in conn.execute("SELECT match_id, team_id, minute, added_time FROM goals ORDER BY minute, added_time"):
        first_goal.setdefault(mid, tid)

    # league-wide baselines over the same matches
    all_first = [min(s[0] for s in v) for v in subs.values() if v]
    league = {"first_sub": sum(all_first) / len(all_first)}

    opp_of = {}
    for mid, h, a in conn.execute("SELECT match_id, home_team_id, away_team_id FROM matches"):
        opp_of[(mid, h)] = a
        opp_of[(mid, a)] = h
    swing = change_swing(conn)
    out = []
    for coach, games in by.items():
        now = [g for g in games if g["season"] == current]
        if not now:
            continue
        team_now = now[-1]["team_id"]
        if games[-1]["team_id"] != team_now:
            continue
        n = len(games)
        pts = [_pts(g["gf"], g["ga"]) for g in games]
        home = [p for p, g in zip(pts, games) if g["home"]]
        away = [p for p, g in zip(pts, games) if not g["home"]]
        shapes = defaultdict(list)
        for p, g in zip(pts, games):
            if g["formation"]:
                shapes[g["formation"]].append(p)
        my_subs = [s for g in games for s in subs.get((g["match_id"], g["team_id"]), [])]
        firsts = [min(s[0] for s in subs[(g["match_id"], g["team_id"])]) for g in games if subs.get((g["match_id"], g["team_id"]))]
        state = Counter(s[1] for s in my_subs)
        timing = Counter()
        for m_, _, _ in my_subs:
            for lo, hi, lab in BUCKETS:
                if lo <= m_ <= hi:
                    timing[lab] += 1
                    break
        behind_ht = [(g, p) for g, p in zip(games, pts) if g["gf_ht"] is not None and g["gf_ht"] < g["ga_ht"]]
        conceded_first = [(g, p) for g, p in zip(games, pts) if first_goal.get(g["match_id"]) not in (None, g["team_id"])]
        sg = sum(sub_goals[(g["match_id"], g["team_id"])] for g in games)
        teams_managed = list(dict.fromkeys(g["team_id"] for g in games))
        sw = [swing[(g["match_id"], g["team_id"])] for g in games if (g["match_id"], g["team_id"]) in swing]
        out.append({
            "coach_id": coach, "name": names.get(coach, "?"), "team_id": team_now, "teams": teams_managed,
            "games": n, "since": _tenure_start(conn, coach, team_now) or next(g["date_utc"][:10] for g in games if g["team_id"] == team_now),
            "w": sum(p == 3 for p in pts), "d": sum(p == 1 for p in pts), "l": sum(p == 0 for p in pts),
            "ppg": round(sum(pts) / n, 2),
            "ppg_home": round(sum(home) / len(home), 2) if home else None,
            "ppg_away": round(sum(away) / len(away), 2) if away else None,
            "xgd": round(sum((g["xgf"] or 0) - (g["xga"] or 0) for g in games) / n, 2),
            "shapes": sorted(({"formation": f, "games": len(v), "ppg": round(sum(v) / len(v), 2)} for f, v in shapes.items()),
                             key=lambda s: -s["games"])[:5],
            "first_sub": round(sum(firsts) / len(firsts), 1) if firsts else None,
            "subs_per_game": round(len(my_subs) / n, 2),
            "sub_state": {k: round(state[k] / len(my_subs), 3) for k in ("leading", "level", "trailing")} if my_subs else None,
            "sub_state_n": {k: state[k] for k in ("leading", "level", "trailing")}, "subs_total": len(my_subs),
            "sub_timing": [{"label": lab, "share": round(timing[lab] / len(my_subs), 3)} for _, _, lab in BUCKETS] if my_subs else [],
            "sub_goals": sg, "sub_goals_per_10": round(10 * sg / n, 2),
            "change_swing": round(sum(sw) / len(sw), 2) if len(sw) >= 10 else None, "change_swing_n": len(sw),
            # 95% interval: one game's swing has a spread of about 2 xG, so most managers sit inside the noise
            "change_swing_ci": round(1.96 * float(np.std(sw, ddof=1)) / len(sw) ** 0.5, 2) if len(sw) >= 10 else None,
            "behind_ht": len(behind_ht), "behind_ht_ppg": round(sum(p for _, p in behind_ht) / len(behind_ht), 2) if behind_ht else None,
            "conceded_first": len(conceded_first),
            "conceded_first_ppg": round(sum(p for _, p in conceded_first) / len(conceded_first), 2) if conceded_first else None,
            "form": [{"match_id": g["match_id"], "pts": p, "gf": g["gf"], "ga": g["ga"], "date": g["date_utc"][:10], "home": bool(g["home"]),
                      "opp": opp_of.get((g["match_id"], g["team_id"]))} for g, p in list(zip(games, pts))[-10:]],
        })
    # rank each measure among current managers (1 = most)
    keys = ["ppg", "xgd", "first_sub", "subs_per_game", "sub_goals_per_10", "behind_ht_ppg", "conceded_first_ppg", "change_swing"]
    ranked = [m for m in out if m["games"] >= MIN_GAMES]     # only established managers are ranked
    for k in keys:
        vals = sorted((m[k] for m in ranked if m[k] is not None), reverse=True)
        for m in out:
            m.setdefault("rank", {})[k] = vals.index(m[k]) + 1 if m in ranked and m[k] is not None else None
    for m in out:
        m["ranked_among"] = len(ranked) if m in ranked else None
        m["report"] = _report(m, len(ranked) if m in ranked else 0, league, None)
        m["signature"] = _signature(m, len(ranked), league) if m in ranked else [
            f"Only {m['games']} league {'game' if m['games'] == 1 else 'games'} in charge in this data: too few to read his habits yet."]
    out.sort(key=lambda m: -m["ppg"])
    return {"managers": out, "league": {k: round(v, 1) for k, v in league.items()}, "count": len(out)}


def _nth(k):
    return f"{k}{'th' if 10 <= k % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(k % 10, 'th')}"


def _report(m, n, league, team_name):
    """The desk in words: every figure on it, said once, with where it ranks."""
    r = m["rank"]
    rk = lambda k, low=False: (f" ({_nth(n + 1 - r[k] if low else r[k])} of {n})" if r.get(k) and n else "")
    out = []
    ppg = m["ppg"]
    band = ("title-winning" if ppg >= 2.1 else "Champions League" if ppg >= 1.8 else "European" if ppg >= 1.55 else
            "mid-table" if ppg >= 1.25 else "survival-level")
    out.append(f"{m['name']} has taken {ppg:.2f} points a game{rk('ppg')} over {m['games']} Premier League matches in this data, "
               f"{band} form, winning {m['w']}, drawing {m['d']} and losing {m['l']}.")
    if m["ppg_home"] is not None and m["ppg_away"] is not None:
        gap = m["ppg_home"] - m["ppg_away"]
        out.append(f"His sides take {m['ppg_home']:.2f} at home and {m['ppg_away']:.2f} away"
                   + (" — a big home edge." if gap > 0.6 else " — barely any difference on the road." if abs(gap) < 0.2 else "."))
    out.append(f"On chances they are {'+' if m['xgd'] >= 0 else '−'}{abs(m['xgd']):.2f} xG a game{rk('xgd')}"
               + (", so the results are backed by the performances." if (m["xgd"] > 0.3 and ppg >= 1.6) or (m["xgd"] < -0.3 and ppg < 1.2)
                  else ", and the results have run ahead of the performances." if m["xgd"] < 0.1 and ppg >= 1.6
                  else ", better than the results suggest." if m["xgd"] > 0.1 and ppg < 1.3 else "."))
    if m["shapes"]:
        top = m["shapes"][0]
        share = top["games"] / m["games"]
        others = ", ".join(f"{s['formation']} ({s['games']} {'game' if s['games'] == 1 else 'games'})" for s in m["shapes"][1:3])
        out.append(f"His default shape is {top['formation']}, used in {round(share * 100)}% of games for {top['ppg']:.2f} points a game"
                   + (f"; he also turns to {others}." if others else "."))
    if m["first_sub"] is not None:
        diff = m["first_sub"] - league["first_sub"]
        tempo = "earlier than most" if diff < -2 else "later than most" if diff > 2 else "around the league norm"
        early = f", {_nth(n + 1 - r['first_sub'])} earliest of {n}" if r.get("first_sub") and n else ""
        out.append(f"He makes his first change at {m['first_sub']:.0f}' on average, {tempo} (league {league['first_sub']:.0f}'{early}), "
                   f"and uses {m['subs_per_game']:.1f} substitutes a game.")
    if m["sub_state"]:
        st = m["sub_state"]
        lead = max(st, key=st.get)
        out.append(f"Most of his changes come when his side is {'behind' if lead == 'trailing' else lead} ({round(st[lead] * 100)}%)"
                   + (f"; {round(st['trailing'] * 100)}% come from behind." if lead != "trailing" else "."))
    out.append(f"His bench has scored {m['sub_goals']} {'goal' if m['sub_goals'] == 1 else 'goals'}, {m['sub_goals_per_10']:.1f} every ten games{rk('sub_goals_per_10')}.")
    if m.get("change_swing") is not None:
        v = m["change_swing"]
        clear = abs(v) > m["change_swing_ci"]
        out.append(f"After his first change his sides' xG difference moves {'+' if v >= 0 else '−'}{abs(v):.2f} a game "
                   f"(±{m['change_swing_ci']:.2f}) against what sides normally do at that score and stage, over {m['change_swing_n']} games"
                   + ((": the games turn his way once he acts, by more than chance would explain." if v > 0 else
                       ": the games drift away from him after he acts, by more than chance would explain.") if clear else
                      ": within what chance alone would produce, so no pattern to read yet."))
    if m["behind_ht_ppg"] is not None:
        g = lambda k: f"{k} {'game' if k == 1 else 'games'}"
        hr = f", {_nth(r['behind_ht_ppg'])} of {n}" if r.get("behind_ht_ppg") and n else ""
        cf = f", after conceding first {m['conceded_first_ppg']:.2f} ({g(m['conceded_first'])})" if m["conceded_first_ppg"] is not None else ""
        out.append(f"Behind at half-time his teams average {m['behind_ht_ppg']:.2f} points ({g(m['behind_ht'])}{hr}){cf}.")
    if not n or m["games"] < MIN_GAMES:
        out.append(f"With only {m['games']} games in charge here, read all of this as a first impression, not a pattern.")
    return out


def _signature(m, n, league):
    """Two or three lines on what stands out, only where he is near the top or bottom of the group."""
    out, r = [], m["rank"]
    if r["ppg"] == 1:
        out.append(f"The best record of any current manager: {m['ppg']:.2f} points a game over {m['games']} games.")
    if m["first_sub"] is not None:
        if r["first_sub"] >= n - 2:
            out.append(f"Changes things earliest of any current manager: first substitution on average at {m['first_sub']:.0f}' (league {league['first_sub']:.0f}').")
        elif r["first_sub"] <= 3:
            out.append(f"Among the slowest to change: first substitution on average at {m['first_sub']:.0f}' (league {league['first_sub']:.0f}').")
    if m["sub_state"] and m["sub_state"]["trailing"] >= 0.5:
        out.append(f"{round(m['sub_state']['trailing'] * 100)}% of his substitutions come with his side behind.")
    if r["sub_goals_per_10"] and r["sub_goals_per_10"] <= 3 and m["sub_goals"] >= 3:
        out.append(f"His substitutes have scored {m['sub_goals']} goals in {m['games']} games.")
    if m["behind_ht_ppg"] is not None and m["behind_ht"] >= 5:
        if r["behind_ht_ppg"] <= 3:
            out.append(f"Takes points from half-time deficits: {m['behind_ht_ppg']:.2f} points a game when behind at the break ({m['behind_ht']} games).")
        elif r["behind_ht_ppg"] >= n - 2:
            out.append(f"Rarely takes points from half-time deficits: {m['behind_ht_ppg']:.2f} points a game when behind at the break ({m['behind_ht']} games).")
    if m.get("change_swing") is not None and abs(m["change_swing"]) > m["change_swing_ci"]:
        out.append(f"His games {'turn his way' if m['change_swing'] > 0 else 'drift away from him'} after he makes changes: xG difference "
                   f"{m['change_swing']:+.2f} a game against the norm for the score and stage, clear of chance.")
    if m["shapes"]:
        top = m["shapes"][0]
        share = top["games"] / m["games"]
        if share >= 0.8:
            out.append(f"A one-system manager: {top['formation']} in {round(share * 100)}% of his games.")
        elif len(m["shapes"]) >= 3 and share < 0.5:
            out.append(f"Changes shape often: {len(m['shapes'])} systems, none in more than half his games.")
    return out[:3]


if __name__ == "__main__":
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    d = desk(conn)
    print(d["count"], d["league"])
    for m in d["managers"][:20]:
        print(f"{m['name']:22s} {m['games']:3d} ppg {m['ppg']} first {m['first_sub']} goals {m['sub_goals']} | {' / '.join(m['signature'])}")
