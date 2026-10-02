"""Phase 2: Monte Carlo season simulator (architecture §6).

Starts from the actual table, samples every remaining fixture's scoreline from
the Phase 1 Dixon-Coles matrix, and tallies final positions.

Usage:
    python -m models.season_sim                 # current season, 10k sims
    python -m models.season_sim --sims 50000
"""
import argparse

import numpy as np

from models.poisson_baseline import DixonColes, load_finished


def simulate(model, played, remaining, n_sims=10_000, seed=0):
    """
    played:    [(home_id, away_id, hg, ag)] already finished this season
    remaining: [(home_id, away_id)] still to play
    Returns (team_ids, positions) where positions[s, k] is team k's 1-based finish in sim s.
    """
    rng = np.random.default_rng(seed)
    teams = sorted({t for m in played for t in m[:2]} | {t for m in remaining for t in m})
    idx = {t: i for i, t in enumerate(teams)}
    n = len(teams)

    pts = np.zeros((n_sims, n))
    gf = np.zeros((n_sims, n))
    ga = np.zeros((n_sims, n))

    def add(i, j, hg, ag):
        gf[:, i] += hg; ga[:, i] += ag
        gf[:, j] += ag; ga[:, j] += hg
        pts[:, i] += np.where(hg > ag, 3, np.where(hg == ag, 1, 0))
        pts[:, j] += np.where(ag > hg, 3, np.where(hg == ag, 1, 0))

    for h, a, hg, ag in played:
        add(idx[h], idx[a], np.full(n_sims, hg), np.full(n_sims, ag))

    for h, a in remaining:
        m = model.score_matrix(h, a)
        flat = rng.choice(m.size, size=n_sims, p=m.ravel())
        hg, ag = np.divmod(flat, m.shape[1])
        add(idx[h], idx[a], hg, ag)

    # rank by points, then GD, then GF, then random (stand-in for H2H tiebreaks)
    key = pts * 1e6 + (gf - ga + 500) * 1e3 + gf + rng.random((n_sims, n))
    order = np.argsort(-key, axis=1)
    positions = np.empty_like(order)
    np.put_along_axis(positions, order, np.arange(1, n + 1)[None, :].repeat(n_sims, 0), axis=1)
    return teams, positions, pts


def summarize(teams, positions, pts):
    n = len(teams)
    return sorted(({
        "team_id": t,
        "exp_points": float(pts[:, k].mean()),
        "title": float((positions[:, k] == 1).mean()),
        "top4": float((positions[:, k] <= 4).mean()),
        "relegation": float((positions[:, k] > n - 3).mean()),
        "exp_position": float(positions[:, k].mean()),
    } for k, t in enumerate(teams)), key=lambda r: r["exp_position"])


def main():
    from ingest import db
    from ingest.constants import CURRENT_SEASON

    ap = argparse.ArgumentParser()
    ap.add_argument("--season", default=CURRENT_SEASON)
    ap.add_argument("--sims", type=int, default=10_000)
    args = ap.parse_args()

    conn = db.connect()
    model = DixonColes.fit(load_finished(conn))
    played = [tuple(r) for r in conn.execute(
        """SELECT home_team_id, away_team_id, home_goals_ft, away_goals_ft FROM matches
           WHERE season = ? AND status = 'finished'""", (args.season,))]
    remaining = [tuple(r) for r in conn.execute(
        """SELECT home_team_id, away_team_id FROM matches
           WHERE season = ? AND status != 'finished'""", (args.season,))]
    if len(played) + len(remaining) < 380:
        print(f"WARNING: only {len(played) + len(remaining)} fixtures known for {args.season} "
              "(expected 380) — run ingest.fotmob without --skip-details to get the fixture list")

    teams, positions, pts = simulate(model, played, remaining, args.sims)
    names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())
    print(f"{args.season}: {len(played)} played, {len(remaining)} remaining, {args.sims} sims\n")
    print(f"{'team':<26}{'xPts':>6}{'xPos':>6}{'title':>8}{'top4':>8}{'releg':>8}")
    for r in summarize(teams, positions, pts):
        print(f"{names.get(r['team_id'], r['team_id']):<26}{r['exp_points']:>6.1f}{r['exp_position']:>6.1f}"
              f"{r['title']:>8.1%}{r['top4']:>8.1%}{r['relegation']:>8.1%}")


if __name__ == "__main__":
    main()
