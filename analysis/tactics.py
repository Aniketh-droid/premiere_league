"""Tactical radar: how each side plays, on nine axes, from its own match numbers.

Each axis is a per-game average ranked against the rest of that season's league (0 = least
of anyone, 100 = most). A single match can be ranked the same way against every team-game
of the season, which is what the match page shows: how this game's performances compare,
not a season average leaking results from after kick-off.

Axes and their source:
  possession     share of the ball (FotMob team stats)
  directness     accurate long balls as a share of accurate passes (FotMob player stats)
  width          accurate crosses per game
  penetration    touches in the opposition box per game
  creation       xG per game
  shot_quality   non-penalty xG per shot
  set_pieces     xG from set pieces per game
  ball_winning   recoveries per game
  solidity       xG conceded per game, inverted (100 = concedes least)
"""
import sqlite3
from collections import Counter, defaultdict

import numpy as np

from ingest import sources
from ingest.constants import DB_PATH, SEASONS

AXES = [
    ("possession", "Possession"), ("directness", "Directness"), ("width", "Width"),
    ("penetration", "Box presence"), ("creation", "Chance creation"), ("shot_quality", "Shot quality"),
    ("set_pieces", "Set pieces"), ("ball_winning", "Ball-winning"), ("solidity", "Solidity"),
]
INVERTED = {"solidity"}
SET_PIECES = {"SetPiece", "FromCorner", "FreeKick", "ThrowInSetPiece"}


def _team_sum(d, team_id, name, field="value"):
    tot, seen = 0.0, False
    for p in (d["content"].get("playerStats") or {}).values():
        if p.get("teamId") != team_id:
            continue
        for g in p.get("stats") or []:
            s = (g.get("stats") or {}).get(name)
            if s and s.get("stat"):
                tot += s["stat"].get(field) or 0
                seen = True
                break
    return tot if seen else None


def match_values(conn, m, d=None):
    """{team_id: {axis: value}} for one finished match (None where FotMob has nothing)."""
    d = d if d is not None else sources.match_details(m["match_id"])
    if not d:
        return None
    h, a = m["home_team_id"], m["away_team_id"]
    xg = {h: m["home_xg"], a: m["away_xg"]}
    poss = dict(conn.execute("SELECT team_id, possession_pct FROM match_team_stats WHERE match_id = ?", (m["match_id"],)).fetchall())
    shots = defaultdict(list)
    for t, x, sit in conn.execute("SELECT team_id, xg, situation FROM shots WHERE match_id = ?", (m["match_id"],)):
        shots[t].append((x or 0, sit))
    out = {}
    for t, o in ((h, a), (a, h)):
        passes = _team_sum(d, t, "Accurate passes")
        longs = _team_sum(d, t, "Accurate long balls")
        np_shots = [x for x, s in shots[t] if s != "Penalty"]
        out[t] = {
            "possession": poss.get(t),
            "directness": 100 * longs / passes if passes and longs is not None else None,
            "width": _team_sum(d, t, "Accurate crosses"),
            "penetration": _team_sum(d, t, "Touches in opposition box"),
            "creation": xg[t],
            "shot_quality": sum(np_shots) / len(np_shots) if np_shots else None,
            "set_pieces": sum(x for x, s in shots[t] if s in SET_PIECES),
            "ball_winning": _team_sum(d, t, "Recoveries"),
            "solidity": xg[o],
        }
    return out


def _pct(v, dist, inverted=False):
    if v is None or not dist:
        return None
    below = sum(1 for x in dist if x < v) + 0.5 * sum(1 for x in dist if x == v)
    p = 100 * below / len(dist)
    return round(100 - p if inverted else p)


def _identity(axes):
    """A one-line read of a side's style from its highest and lowest axes."""
    words = {"possession": ("keeps the ball", "cedes the ball"), "directness": ("goes long", "plays short"),
             "width": ("attacks down the flanks", "rarely crosses"), "penetration": ("lives in the box", "struggles to get into the box"),
             "creation": ("creates plenty", "creates little"), "shot_quality": ("works good shooting chances", "shoots from distance"),
             "set_pieces": ("is dangerous from set pieces", "offers little from set pieces"),
             "ball_winning": ("wins the ball back often", "rarely wins it back"), "solidity": ("concedes little", "concedes plenty")}
    ranked = sorted(((k, v) for k, v in axes.items() if v is not None), key=lambda kv: -kv[1])
    hi = [words[k][0] for k, v in ranked[:2] if v >= 70]
    lo = [words[k][1] for k, v in ranked[::-1][:1] if v <= 25]
    parts = hi + lo
    if not parts:
        return "A balanced side with no extreme on any axis."
    s = ", ".join(parts[:-1]) + (" and " if len(parts) > 1 else "") + parts[-1]
    return s[0].upper() + s[1:] + "."


def opponent_adjusted(games, dist):
    """{team: {axis: season average}} with each game's number corrected for the opponent: what sides
    usually do against that opponent, set against the league average, is taken off. 55% of the ball
    against Manchester City counts for more than 55% against a side that sits deep. One pass, not
    iterated, and the opponent's figure includes this game; both are small next to a season of games."""
    league = {k: float(np.mean(v)) for k, v in dist.items() if v}
    against = defaultdict(lambda: defaultdict(list))      # what each club's opponents did against it
    for g in games.values():
        if len(g) != 2:
            continue
        (t1, v1), (t2, v2) = g.items()
        for k in league:
            if v2.get(k) is not None:
                against[t1][k].append(v2[k])
            if v1.get(k) is not None:
                against[t2][k].append(v1[k])
    allow = {t: {k: float(np.mean(v)) for k, v in d.items()} for t, d in against.items()}
    per = defaultdict(lambda: defaultdict(list))
    for g in games.values():
        if len(g) != 2:
            continue
        (t1, v1), (t2, v2) = g.items()
        for t, v, o in ((t1, v1, t2), (t2, v2, t1)):
            for k, x in v.items():
                if x is not None and k in allow.get(o, {}):
                    per[t][k].append(x - (allow[o][k] - league[k]))
    return {t: {k: float(np.mean(v)) for k, v in d.items()} for t, d in per.items()}


def season_profile(conn, season):
    ms = conn.execute("SELECT * FROM matches WHERE season = ? AND status = 'finished' ORDER BY date_utc", (season,)).fetchall()
    games, per_team = {}, defaultdict(lambda: defaultdict(list))
    for m in ms:
        v = match_values(conn, m)
        if not v:
            continue
        games[str(m["match_id"])] = {str(t): {k: (round(x, 3) if x is not None else None) for k, x in vals.items()} for t, vals in v.items()}
        for t, vals in v.items():
            for k, x in vals.items():
                if x is not None:
                    per_team[t][k].append(x)
    dist = {k: sorted(x for g in games.values() for tv in g.values() if (x := tv.get(k)) is not None) for k, _ in AXES}
    avgs = {t: {k: float(np.mean(v)) for k, v in d.items()} for t, d in per_team.items()}
    adj = opponent_adjusted(games, dist)
    teams = {}
    for t, a in avgs.items():
        A = adj.get(str(t), {})
        axes = {}
        for k, _ in AXES:            # ranked after allowing for the opponents faced; raw stays as played
            col = [x[k] for x in adj.values() if k in x]
            axes[k] = _pct(A.get(k), col, k in INVERTED) if k in A else None
        teams[str(t)] = {"axes": axes, "raw": {k: round(v, 3) for k, v in a.items()}, "adj": {k: round(v, 3) for k, v in A.items()},
                         "games": len(per_team[t]["creation"]), "identity": _identity(axes)}
    # baselines: the average club (every axis at the league's middle) and the average top-four side
    table = defaultdict(int)
    for m in ms:
        h, a, hg, ag = m["home_team_id"], m["away_team_id"], m["home_goals_ft"], m["away_goals_ft"]
        table[h] += 3 if hg > ag else 1 if hg == ag else 0
        table[a] += 3 if ag > hg else 1 if hg == ag else 0
    top4 = [t for t in sorted(table, key=lambda t: -table[t]) if t in avgs][:4]
    base = {}
    for name, group in (("league", list(avgs)), ("top4", top4)):
        raw = {k: float(np.mean([avgs[t][k] for t in group if k in avgs[t]])) for k, _ in AXES}
        A = {k: float(np.mean([adj[str(t)][k] for t in group if k in adj.get(str(t), {})])) for k, _ in AXES}
        axes = {k: _pct(A[k], [x[k] for x in adj.values() if k in x], k in INVERTED) for k, _ in AXES}
        base[name] = {"raw": {k: round(v, 3) for k, v in raw.items()}, "axes": axes,
                      "teams": [int(t) for t in group] if name == "top4" else None}
    return {"teams": teams, "games": games, "dist": {k: [round(x, 3) for x in v] for k, v in dist.items()}, "baselines": base}


def round_report(conn, season):
    """The latest complete round in tactics: the common practice, the sides that went rogue, and any
    decision out of the ordinary. Each item is only included when the data shows it."""
    cur = conn.execute("SELECT * FROM matches WHERE season = ? ORDER BY date_utc", (season,))
    cols = [c[0] for c in cur.description]
    ms = [dict(zip(cols, r)) for r in cur]
    rounds = defaultdict(list)
    for m in ms:
        rounds[m["round"]].append(m)
    done = [r for r, v in rounds.items() if r is not None and all(x["status"] == "finished" for x in v)]
    if not done:
        return None
    rnd = max(done)
    this = rounds[rnd]
    ids = {m["match_id"] for m in this}
    form = {(r[0], r[1]): r[2] for r in conn.execute("SELECT match_id, team_id, formation FROM match_formations")}
    poss = {(r[0], r[1]): r[2] for r in conn.execute("SELECT match_id, team_id, possession_pct FROM match_team_stats")}
    xi = defaultdict(set)
    for mid, t, pid, st in conn.execute("SELECT match_id, team_id, player_id, starter FROM match_lineups"):
        if st:
            xi[(mid, t)].add(pid)
    first_sub = {}
    ht_subs = Counter()
    for mid, t, minute in conn.execute("SELECT match_id, team_id, minute FROM substitutions"):
        if mid in ids:
            first_sub[(mid, t)] = min(first_sub.get((mid, t), 999), minute or 999)
            if minute in (45, 46):
                ht_subs[(mid, t)] += 1
    # each side's history before this round: this season and last
    allm = conn.execute("SELECT match_id, home_team_id, away_team_id, date_utc FROM matches WHERE status = 'finished' ORDER BY date_utc").fetchall()
    cutoff = min(m["date_utc"] for m in this)
    hist = defaultdict(list)
    for mid, h, a, d in allm:
        if d < cutoff:
            for t in (h, a):
                hist[t].append(mid)
    used = Counter(form.get((m["match_id"], t)) for m in this for t in (m["home_team_id"], m["away_team_id"]))
    used.pop(None, None)
    season_forms = Counter(form.get((m["match_id"], t)) for m in ms if m["status"] == "finished" and m["match_id"] not in ids for t in (m["home_team_id"], m["away_team_id"]))
    season_forms.pop(None, None)
    n_sides = sum(used.values())
    back3 = sum(v for f, v in used.items() if f and f.startswith(("3", "5")))
    common = [{"formation": f, "sides": v, "share": round(v / n_sides, 3), "season_share": round(season_forms.get(f, 0) / max(1, sum(season_forms.values())), 3)}
              for f, v in used.most_common(4)]
    rogue, surprises = [], []
    for m in this:
        for t, o, home in ((m["home_team_id"], m["away_team_id"], True), (m["away_team_id"], m["home_team_id"], False)):
            gf, ga = (m["home_goals_ft"], m["away_goals_ft"]) if home else (m["away_goals_ft"], m["home_goals_ft"])
            res = "won" if gf > ga else "drew" if gf == ga else "lost"
            base = {"team_id": t, "opp": o, "match_id": m["match_id"], "score": f"{gf}-{ga}", "result": res}
            f = form.get((m["match_id"], t))
            prev = [form.get((x, t)) for x in hist[t][-38:] if form.get((x, t))]
            if f and len(prev) >= 8:
                k = sum(1 for x in prev if x == f)
                if k / len(prev) <= 0.12:
                    usual = Counter(prev).most_common(1)[0][0]
                    rogue.append(base | {"kind": "shape", "what": f"switched to {f}", "detail": f"a shape used in {k} of their previous {len(prev)} league games; their usual is {usual}", "size": 1 - k / len(prev)})
            p = poss.get((m["match_id"], t))
            prevp = [poss.get((x, t)) for x in hist[t][-19:] if poss.get((x, t)) is not None]
            if p is not None and len(prevp) >= 6:
                mu = float(np.mean(prevp))
                if abs(p - mu) >= 15:
                    rogue.append(base | {"kind": "ball", "what": f"{'kept' if p > mu else 'gave up'} the ball", "detail": f"{p:.0f}% possession against a norm of {mu:.0f}% over their last {len(prevp)} games", "size": abs(p - mu) / 30})
            fs = first_sub.get((m["match_id"], t))
            if fs and fs <= 35:
                surprises.append(base | {"kind": "early", "what": f"made a change at {fs}'", "detail": "a first-half change; the data does not say whether it was forced by injury", "minute": fs})
            if ht_subs.get((m["match_id"], t), 0) >= 2:
                surprises.append(base | {"kind": "halftime", "what": f"made {ht_subs[(m['match_id'], t)]} changes at half-time", "detail": "a double change at the break is rare"})
            last = next((x for x in reversed(hist[t]) if xi.get((x, t))), None)
            now = xi.get((m["match_id"], t))
            if last and now:
                changes = len(now - xi[(last, t)])
                if changes >= 5:
                    surprises.append(base | {"kind": "rotation", "what": f"made {changes} changes to the starting XI", "detail": "from their previous league game", "changes": changes})
    rogue.sort(key=lambda x: -x["size"])
    return {"round": rnd, "season": season, "common": common, "back_three": back3, "sides": n_sides, "rogue": rogue[:6], "surprises": surprises[:6]}


def site_data(conn):
    return {"axes": [{"key": k, "label": l, "inverted": k in INVERTED} for k, l in AXES],
            "seasons": {s: season_profile(conn, s) for s in SEASONS},
            "round": round_report(conn, max(SEASONS))}


if __name__ == "__main__":
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())
    p = season_profile(conn, "2025/2026")
    for t, v in sorted(p["teams"].items(), key=lambda kv: -kv[1]["axes"]["creation"])[:8]:
        print(f"{names[int(t)]:24s} {v['games']:2d} {v['axes']}  {v['identity']}")
