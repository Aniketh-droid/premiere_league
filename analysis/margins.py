"""Fine margins: the three things a table of results hides.

    game_state      points won from losing positions and dropped from winning ones, how long each side
                    spends ahead, level and behind, and when its goals come (six 15-minute slices)
    comebacks       the season's great escapes and collapses, ranked by the in-game win chance the
                    eventual result had to overcome (fed from the match pages' win-probability curves)
    finishing       players: goals against xG with a range from their own shots (finisher or lucky?),
                    and placement (xGOT against xG on target); keepers: goals prevented against xGOT faced
    match_winners   points added by each scorer: the swing in his side's expected points the moment each
                    goal went in, read off the match's win-probability curve (a stoppage-time winner is
                    worth about two points, a fifth goal in a rout next to nothing)
    how_they_score  each club's xG made and allowed from open play, counters, corners, other set
                    pieces and penalties, per game, against the league

Shots come from the db (every season) and, for xGOT and the keeper who faced each shot, from the
cached FotMob match pages (every match on the site has one). No API calls.

    python -m analysis.margins        # print the boards and run the checks
"""
from collections import defaultdict

import numpy as np

from analysis.match_report import tmin, _goal_dist
from ingest import sources

SLICES = [(0, 15, "0-15"), (16, 30, "16-30"), (31, 45, "31-45+"), (46, 60, "46-60"), (61, 75, "61-75"), (76, 200, "76-90+")]
KINDS = [("open", "Open play", {"RegularPlay", "IndividualPlay"}), ("counter", "Counter-attacks", {"FastBreak"}),
         ("corner", "Corners", {"FromCorner"}), ("set", "Other set pieces", {"SetPiece", "FreeKick", "ThrowInSetPiece"}),
         ("pen", "Penalties", {"Penalty"})]
MIN_SHOTS, MIN_FACED = 20, 30          # below this a player's or keeper's range is too wide to say anything


def _finished(conn, season):
    return [dict(r) for r in conn.execute(
        "SELECT * FROM matches WHERE season = ? AND status = 'finished' ORDER BY date_utc", (season,))]


def _pts(gf, ga):
    return 3 if gf > ga else 1 if gf == ga else 0


# ---------------------------------------------------------------- game state

def game_state(conn, season):
    """Per club: points from games it trailed in, points dropped from games it led, the share of
    minutes ahead / level / behind, and goals for and against in each 15-minute slice."""
    goals = defaultdict(list)
    for mid, tid, mi, ad in conn.execute("SELECT match_id, team_id, minute, added_time FROM goals"):
        goals[mid].append((tmin(mi, ad), tid))
    rows = {}
    for m in _finished(conn, season):
        G = sorted(goals[m["match_id"]])
        end = max([95] + [t + 1 for t, _ in G])
        for t_id, o_id in ((m["home_team_id"], m["away_team_id"]), (m["away_team_id"], m["home_team_id"])):
            r = rows.setdefault(t_id, {"team_id": t_id, "played": 0, "pts": 0, "led": 0, "trailed": 0, "dropped": 0, "won_back": 0,
                                       "mins": {"ahead": 0, "level": 0, "behind": 0},
                                       "slices_for": [0] * len(SLICES), "slices_against": [0] * len(SLICES)})
            us = them = 0
            led = trailed = False
            last = 0
            for t, scorer in G + [(end, None)]:
                state = "ahead" if us > them else "behind" if us < them else "level"
                r["mins"][state] += t - last
                last = t
                if scorer is None:
                    break
                k = next(i for i, (lo, hi, _) in enumerate(SLICES) if lo <= t <= hi)
                if scorer == t_id:
                    us += 1
                    r["slices_for"][k] += 1
                else:
                    them += 1
                    r["slices_against"][k] += 1
                led |= us > them
                trailed |= us < them
            p = _pts(us, them)
            r["played"] += 1
            r["pts"] += p
            if led:
                r["led"] += 1
                r["dropped"] += 3 - p
            if trailed:
                r["trailed"] += 1
                r["won_back"] += p
    for r in rows.values():
        tot = sum(r["mins"].values()) or 1
        r["mins"] = {k: round(v / tot, 3) for k, v in r["mins"].items()}
        r["net"] = r["won_back"] - r["dropped"]          # + = takes more from losing positions than it throws away
    league = {"slices": [round(sum(r["slices_for"][k] for r in rows.values()) / max(1, sum(r["played"] for r in rows.values())), 3)
                         for k in range(len(SLICES))]}           # goals a game in each slice, one side
    return {"clubs": sorted(rows.values(), key=lambda r: -r["net"]), "slices": [s[2] for s in SLICES], "league": league}


def comebacks(swings, n=6):
    """swings: [{team_id, opp, page, score, result, low, t, ...}] gathered from each played match's
    win-probability curve: for a side that won or drew, `low` is its lowest chance of that result's
    points; for a side that lost, `high` its highest chance of winning. Returns the great escapes
    (lowest chance overcome) and the collapses (highest chance thrown away)."""
    escapes = sorted((s for s in swings if s["kind"] == "escape"), key=lambda s: s["p"])[:n]
    collapses = sorted((s for s in swings if s["kind"] == "collapse"), key=lambda s: -s["p"])[:n]
    return {"escapes": escapes, "collapses": collapses}


def match_swings(match, curve, page):
    """The escape and collapse entries one match contributes, from its minute-by-minute [pH, pD, pA]."""
    hg, ag = match["home_goals_ft"], match["away_goals_ft"]
    out = []
    if not curve or hg is None:
        return out
    for side, t_id, o_id, gf, ga in ((0, match["home_team_id"], match["away_team_id"], hg, ag), (2, match["away_team_id"], match["home_team_id"], ag, hg)):
        base = {"team_id": t_id, "opp": o_id, "page": page, "score": f"{gf}-{ga}", "home": side == 0, "date": match["date_utc"][:10]}
        if gf > ga:          # won: how unlikely was the win at its worst moment
            t = int(np.argmin([c[side] for c in curve]))
            out.append(base | {"kind": "escape", "result": "won", "p": curve[t][side], "t": t})
        elif gf == ga and hg + ag > 0:   # drew from behind: how unlikely was at least a point
            pts = [c[side] + c[1] for c in curve]
            t = int(np.argmin(pts))
            if pts[t] < 0.5:
                out.append(base | {"kind": "escape", "result": "drew", "p": round(pts[t], 4), "t": t})
        if gf < ga:          # lost: how likely was the win at its best moment
            t = int(np.argmax([c[side] for c in curve]))
            out.append(base | {"kind": "collapse", "result": "lost", "p": curve[t][side], "t": t})
        elif gf == ga:       # drew from a winning position
            t = int(np.argmax([c[side] for c in curve]))
            if curve[t][side] > 0.6:
                out.append(base | {"kind": "collapse", "result": "drew", "p": curve[t][side], "t": t})
    return out


# ---------------------------------------------------------------- match-winners

def goal_values(conn, match, curve, page):
    """One entry per non-own goal: its scorer and the expected points it added to his side."""
    if not curve:
        return []
    home, out = match["home_team_id"], []
    for g in conn.execute("SELECT team_id, minute, added_time, scorer_id, is_own_goal FROM goals WHERE match_id = ?",
                          (match["match_id"],)):
        t = min(tmin(g["minute"], g["added_time"]), len(curve) - 2)
        side = 0 if g["team_id"] == home else 2
        # ponytail: two goals in the same minute share one curve step (rare); per-event curves if it matters
        xp = lambda c: 3 * c[side] + c[1]
        if g["is_own_goal"] or not g["scorer_id"]:
            continue
        out.append({"player_id": g["scorer_id"], "team_id": g["team_id"], "t": t, "page": page,
                    "value": round(xp(curve[t + 1]) - xp(curve[t]), 3),
                    "opp": match["away_team_id"] if side == 0 else home, "date": match["date_utc"][:10]})
    return out


def match_winners(values, conn, n=15):
    """Scorers ranked by expected points their goals added, with each one's single most valuable goal."""
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    by = defaultdict(list)
    for v in values:
        by[v["player_id"]].append(v)
    rows = []
    for pid, gs in by.items():
        best = max(gs, key=lambda v: v["value"])
        rows.append({"player_id": pid, "name": names.get(pid, "?"), "team_id": gs[-1]["team_id"], "goals": len(gs),
                     "points": round(sum(v["value"] for v in gs), 2), "best": best,
                     "values": sorted(round(v["value"], 2) for v in gs)[::-1]})
    rows.sort(key=lambda r: -r["points"])
    return {"players": rows[:n], "goals": len(values),
            "per_goal": round(sum(v["value"] for v in values) / max(len(values), 1), 3)}


# ---------------------------------------------------------------- finishing

def _range(xs, lo=0.025, hi=0.975):
    """The 2.5% and 97.5% points of the goals a run of shots would produce if each went in at its xG."""
    d = np.cumsum(_goal_dist(xs, n=len(xs) + 2))
    return int(np.searchsorted(d, lo)), int(np.searchsorted(d, hi))


def _verdict(actual, lo, hi):
    return "above" if actual > hi else "below" if actual < lo else "inside"


def finishing(conn, seasons):
    """Players with MIN_SHOTS non-penalty shots and keepers with MIN_FACED shots on target faced, over
    the given seasons. A player is a clear finisher only when his goals sit above the range his own
    shots would produce 95% of the time; otherwise the gap is within luck."""
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    team_of = {}
    for pid, tid, s in conn.execute("SELECT player_id, team_id, season FROM player_team_season ORDER BY season"):
        if s in seasons:
            team_of[pid] = tid                       # the latest season wins
    P = defaultdict(lambda: {"xg": [], "goals": 0, "xgot": 0.0, "xg_on": 0.0, "on": 0})
    K = defaultdict(lambda: {"xgot": [], "conceded": 0})
    ms = [r[0] for s in seasons for r in conn.execute("SELECT match_id FROM matches WHERE season = ? AND status = 'finished'", (s,))]
    for mid in ms:
        d = sources.match_details(mid)
        if not d:
            continue
        for s in (d["content"].get("shotmap") or {}).get("shots") or []:
            if s.get("isOwnGoal"):
                continue
            goal = s.get("eventType") == "Goal"
            xg, xgot = s.get("expectedGoals") or 0, s.get("expectedGoalsOnTarget")
            pid, kid = s.get("playerId"), s.get("keeperId")
            if s.get("situation") != "Penalty" and pid:
                p = P[pid]
                p["xg"].append(xg)
                p["goals"] += goal
                if s.get("isOnTarget") and xgot is not None:
                    p["on"] += 1
                    p["xgot"] += xgot
                    p["xg_on"] += xg
            if kid and s.get("isOnTarget") and xgot is not None and not s.get("isSavedOffLine"):
                K[kid]["xgot"].append(xgot)
                K[kid]["conceded"] += goal
    players = []
    for pid, p in P.items():
        if len(p["xg"]) < MIN_SHOTS:
            continue
        xg = sum(p["xg"])
        lo, hi = _range(p["xg"])
        players.append({"player_id": pid, "name": names.get(pid, "?"), "team_id": team_of.get(pid), "shots": len(p["xg"]),
                        "goals": p["goals"], "xg": round(xg, 2), "diff": round(p["goals"] - xg, 2), "lo": lo, "hi": hi,
                        "verdict": _verdict(p["goals"], lo, hi), "xg_shot": round(xg / len(p["xg"]), 3),
                        "on_target": p["on"], "placement": round(p["xgot"] - p["xg_on"], 2)})
    keepers = []
    for kid, k in K.items():
        if len(k["xgot"]) < MIN_FACED:
            continue
        lo, hi = _range(k["xgot"])
        xgot = sum(k["xgot"])
        keepers.append({"player_id": kid, "name": names.get(kid, "?"), "team_id": team_of.get(kid), "faced": len(k["xgot"]),
                        "conceded": k["conceded"], "xgot": round(xgot, 2), "prevented": round(xgot - k["conceded"], 2),
                        "lo": lo, "hi": hi, "verdict": {"above": "below", "below": "above"}.get(_verdict(k["conceded"], lo, hi), "inside")})
    players.sort(key=lambda r: -r["diff"])
    keepers.sort(key=lambda r: -r["prevented"])
    return {"players": players, "keepers": keepers, "seasons": list(seasons), "min_shots": MIN_SHOTS, "min_faced": MIN_FACED}


# ---------------------------------------------------------------- how they score

def how_they_score(conn, season):
    """{clubs: {team: {for: {kind: xG a game}, against: {...}, goals_for: {...}, goals_against: {...}}}, league: {...}}."""
    games = defaultdict(int)
    for m in _finished(conn, season):
        games[m["home_team_id"]] += 1
        games[m["away_team_id"]] += 1
    kind_of = {sit: k for k, _, sits in KINDS for sit in sits}
    xf, xa = defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float))
    gf, ga = defaultdict(lambda: defaultdict(int)), defaultdict(lambda: defaultdict(int))
    for mid, tid, sit, xg, out, h, a in conn.execute("""
            SELECT s.match_id, s.team_id, s.situation, s.xg, s.outcome, m.home_team_id, m.away_team_id
              FROM shots s JOIN matches m USING (match_id) WHERE m.season = ? AND m.status = 'finished'""", (season,)):
        k = kind_of.get(sit, "open")
        opp = a if tid == h else h
        xf[tid][k] += xg or 0
        xa[opp][k] += xg or 0
        if out == "Goal":
            gf[tid][k] += 1
            ga[opp][k] += 1
    clubs = {}
    for t, n in games.items():
        clubs[str(t)] = {"games": n,
                         "for": {k: round(xf[t][k] / n, 3) for k, *_ in KINDS}, "against": {k: round(xa[t][k] / n, 3) for k, *_ in KINDS},
                         "goals_for": {k: gf[t][k] for k, *_ in KINDS}, "goals_against": {k: ga[t][k] for k, *_ in KINDS}}
    league = {side: {k: round(float(np.mean([c[side][k] for c in clubs.values()])), 3) for k, *_ in KINDS} for side in ("for", "against")}
    return {"kinds": [{"key": k, "label": l} for k, l, _ in KINDS], "clubs": clubs, "league": league}


if __name__ == "__main__":
    from ingest import db
    from ingest.constants import SEASONS
    conn = db.connect()
    names = dict(conn.execute("SELECT team_id, short_name FROM teams").fetchall())
    season = SEASONS[0]
    G = game_state(conn, season)
    table = {r["team_id"]: r["points"] for r in __import__("ingest.db", fromlist=["standings"]).standings(conn, season)}
    for r in G["clubs"]:
        assert r["pts"] == table[r["team_id"]], (names[r["team_id"]], r["pts"], table[r["team_id"]])   # the timelines rebuild the table
        assert abs(sum(r["mins"].values()) - 1) < 0.01
    print(f"{season} game state (won back, dropped, net):")
    for r in G["clubs"][:3] + G["clubs"][-3:]:
        print(f"  {names[r['team_id']]:16s} +{r['won_back']:2d} −{r['dropped']:2d} = {r['net']:+d}   ahead {r['mins']['ahead']:.0%} behind {r['mins']['behind']:.0%}")
    F = finishing(conn, SEASONS)
    clear = [p for p in F["players"] if p["verdict"] != "inside"]
    print(f"finishing: {len(F['players'])} players, {len(clear)} clear of luck; {len(F['keepers'])} keepers")
    for p in F["players"][:5]:
        print(f"  {p['name']:24s} {p['goals']:2d} from {p['xg']:5.2f} xG (range {p['lo']}-{p['hi']}) {p['verdict']}")
    for k in F["keepers"][:3]:
        print(f"  GK {k['name']:21s} prevented {k['prevented']:+.2f} ({k['conceded']} vs {k['xgot']:.1f} xGOT, range {k['lo']}-{k['hi']}) {k['verdict']}")
    # a range must hold the expected value: a player exactly on his xG is never 'clear'
    lo, hi = _range([0.1] * 50)
    assert lo <= 5 <= hi and _verdict(5, lo, hi) == "inside"
    # a stoppage-time winner in a level game is worth about two points; a fifth goal in a rout next to nothing
    import sqlite3
    from analysis.match_report import win_prob_curve
    mem = sqlite3.connect(":memory:"); mem.row_factory = sqlite3.Row
    mem.execute("CREATE TABLE goals (match_id, team_id, minute, added_time, scorer_id, is_own_goal)")
    for mid, goals in ((1, [(90, 3)]), (2, [(10, 0), (20, 0), (30, 0), (40, 0), (85, 0)])):
        mem.executemany("INSERT INTO goals VALUES (?, 1, ?, ?, 9, 0)", [(mid, m, a) for m, a in goals])
        curve, _ = win_prob_curve(1.4, 1.4, [{"t": tmin(m, a), "team_id": 1} for m, a in goals], [], 1)
        vals = goal_values(mem, {"match_id": mid, "home_team_id": 1, "away_team_id": 2, "date_utc": "2026-01-01"}, curve, 0)
        assert (vals[-1]["value"] > 1.5) if mid == 1 else (vals[-1]["value"] < 0.05), vals[-1]
    H = how_they_score(conn, season)
    print("league xG a game by kind:", H["league"]["for"])
    assert abs(sum(H["league"]["for"].values()) - sum(H["league"]["against"].values())) < 0.01
