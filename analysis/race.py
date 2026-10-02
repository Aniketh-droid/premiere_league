"""The season race: title, top-four and relegation odds as they stood after every round.

For each round, the club model is refitted on every match played before that round finished
(history seasons included) and the rest of the season is simulated from there, with the
results already in fixed. Nothing after the cut-off is used, so the curves show what the
model believed at the time, including where it was wrong.

    python -m analysis.race 2025/2026
"""
import sqlite3
import sys
from collections import defaultdict


from ingest.constants import DB_PATH
from models.poisson_baseline import DixonColes, load_finished
from models.season_sim import simulate

N_SIMS = 5000


def _odds(model, played, remaining, n_sims, seed):
    teams, positions, pts = simulate(model, played, remaining, n_sims=n_sims, seed=seed)
    n = len(teams)
    return {t: {"title": round(float((positions[:, k] == 1).mean()), 3),
                "top4": round(float((positions[:, k] <= 4).mean()), 3),
                "releg": round(float((positions[:, k] > n - 3).mean()), 3),
                "xpts": round(float(pts[:, k].mean()), 1)}
            for k, t in enumerate(teams)}


def season_race(conn, season, n_sims=N_SIMS):
    ms = [dict(r) for r in conn.execute("SELECT * FROM matches WHERE season = ? ORDER BY date_utc", (season,))]
    teams = sorted({m["home_team_id"] for m in ms} | {m["away_team_id"] for m in ms})
    by_round = defaultdict(list)
    for m in ms:
        by_round[m["round"]].append(m)
    # a round is 'complete' once all of its matches are finished; cut-off = its last kick-off
    cuts = [(0, min(m["date_utc"] for m in ms))]
    for r in sorted(k for k in by_round if k is not None):
        rm = by_round[r]
        if all(m["status"] == "finished" for m in rm):
            cuts.append((r, max(m["date_utc"] for m in rm)))
    points = []
    for r, cut in cuts:
        before = cut if r == 0 else cut[:10] + "T23:59:59Z"
        fit_on = load_finished(conn, before=before)
        model = DixonColes.fit(fit_on, as_of=before[:10])
        done = (lambda m: m["date_utc"] < before) if r == 0 else (lambda m: m["date_utc"] <= before)   # pre-season: nothing played yet
        played = [(m["home_team_id"], m["away_team_id"], m["home_goals_ft"], m["away_goals_ft"])
                  for m in ms if m["status"] == "finished" and done(m)]
        remaining = [(m["home_team_id"], m["away_team_id"]) for m in ms
                     if not (m["status"] == "finished" and done(m))]
        table = defaultdict(int)
        for h, a, hg, ag in played:
            table[h] += 3 if hg > ag else 1 if hg == ag else 0
            table[a] += 3 if ag > hg else 1 if hg == ag else 0
        odds = _odds(model, played, remaining, n_sims, seed=r)
        points.append({"round": r, "date": cut[:10], "played": len(played),
                       "teams": {str(t): odds[t] | {"pts": table.get(t, 0)} for t in teams}})
    final = None
    if all(m["status"] == "finished" for m in ms):
        table = defaultdict(int)
        for m in ms:
            h, a, hg, ag = m["home_team_id"], m["away_team_id"], m["home_goals_ft"], m["away_goals_ft"]
            table[h] += 3 if hg > ag else 1 if hg == ag else 0
            table[a] += 3 if ag > hg else 1 if hg == ag else 0
        order = sorted(teams, key=lambda t: -table[t])
        final = {"champion": order[0], "top4": order[:4], "relegated": order[-3:]}
    return {"season": season, "teams": teams, "rounds": points, "final": final, "n_sims": n_sims}


if __name__ == "__main__":
    import time
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    t0 = time.time()
    r = season_race(conn, sys.argv[1] if len(sys.argv) > 1 else "2026/2027")
    names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())
    print(f"{len(r['rounds'])} rounds in {time.time() - t0:.0f}s")
    for p in r["rounds"][:: max(1, len(r["rounds"]) // 6)] + r["rounds"][-1:]:
        top = sorted(p["teams"].items(), key=lambda kv: -kv[1]["title"])[:3]
        print(p["round"], p["date"], [(names[int(t)][:10], v["title"]) for t, v in top])
    print("final", r["final"] and names[r["final"]["champion"]])
