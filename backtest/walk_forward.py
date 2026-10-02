"""Walk-forward backtest (architecture §6).

For each matchday X of the test season: fit on every finished match dated
before matchday X kicks off (earlier seasons included — never anything later),
predict matchday X, score it, roll forward.

Scores per match:
  - RPS (ranked probability score) on home/draw/away — lower is better
  - log loss on home/draw/away
  - log loss on the exact scoreline
against two references: a naive one that predicts the training window's base rates,
and the betting market (Pinnacle closing odds, margin removed; backtest/market.py),
the sharpest public forecast and the number that actually matters.

Optionally (--table-from N) also runs the season simulator from matchday N and
compares expected finishing positions with the actual final table.

Usage:
    python -m backtest.walk_forward --season 2025/2026 --start-round 6
    python -m backtest.walk_forward --season 2025/2026 --table-from 19
    python -m backtest.walk_forward --all            # every backtest season, pooled, with a CI vs the market
    python -m backtest.walk_forward --all --lineups  # + the lineup-aware player model (models/lineup.py)
"""
import argparse
from collections import Counter, defaultdict

import numpy as np

from backtest.market import market_probs
from models.lineup import Ensemble, LineupModel, load_stints
from models.poisson_baseline import DixonColes, MAX_GOALS, load_finished, outcome_probs
from models.season_sim import simulate

EPS = 1e-12
# (season, first round scored): each is predicted only from earlier matches; 2021/22 is training only
BACKTEST_SEASONS = [("2022/2023", 1), ("2023/2024", 1), ("2024/2025", 1), ("2025/2026", 1), ("2026/2027", 1)]


def rps(probs, outcome):
    """probs = (home, draw, away); outcome index 0/1/2."""
    obs = np.zeros(3)
    obs[outcome] = 1
    return float(((np.cumsum(probs) - np.cumsum(obs))[:2] ** 2).sum() / 2)


def outcome_idx(hg, ag):
    return 0 if hg > ag else 1 if hg == ag else 2


def season_rounds(conn, season):
    rows = [dict(r) for r in conn.execute(
        """SELECT match_id, round, date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft
             FROM matches WHERE season = ? AND status = 'finished' ORDER BY date_utc""", (season,))]
    if any(r["round"] is None for r in rows):   # round not parsed: approximate as blocks of 10
        for i, r in enumerate(rows):
            r["round"] = i // 10 + 1
    rounds = defaultdict(list)
    for r in rows:
        rounds[r["round"]].append(r)
    return dict(sorted(rounds.items()))


def backtest_matches(conn, season, start_round, quiet=False, lineups=False):
    """Returns (model, naive, market) score lists; market only covers matches with odds,
    and model_scores['vs_market'] holds the paired per-match RPS differences for those."""
    rounds = season_rounds(conn, season)
    model_scores, naive_scores, market_scores = defaultdict(list), defaultdict(list), defaultdict(list)
    try:
        market = market_probs(conn, season)
    except Exception as e:             # no odds (offline, or a season the site doesn't list yet)
        print(f"  no market odds for {season}: {e}")
        market = {}

    for rnd, fixtures in rounds.items():
        if rnd < start_round:
            continue
        cutoff = min(f["date_utc"] for f in fixtures)
        train = load_finished(conn, before=cutoff)
        if len(train) < 50:
            continue
        model = DixonColes.fit(train, as_of=cutoff)
        adj = None
        if lineups:
            adj = Ensemble(conn, model, LineupModel.fit(load_stints(conn, before=cutoff), cutoff), cutoff)

        # naive reference: training-window outcome rates + empirical scoreline freqs
        base = Counter(outcome_idx(m[3], m[4]) for m in train)
        naive_1x2 = np.array([base[0], base[1], base[2]]) / len(train)
        score_freq = Counter((min(m[3], MAX_GOALS), min(m[4], MAX_GOALS)) for m in train)

        for f in fixtures:
            hg, ag = f["home_goals_ft"], f["away_goals_ft"]
            o = outcome_idx(hg, ag)
            if adj:     # the XIs as announced before kick-off: the same information the closing odds have
                m = adj.score_matrix(f["home_team_id"], f["away_team_id"],
                                     adj.xi(f["match_id"], f["home_team_id"]), adj.xi(f["match_id"], f["away_team_id"]))
            else:
                m = model.score_matrix(f["home_team_id"], f["away_team_id"])
            p = np.array(outcome_probs(m))
            model_scores["rps"].append(rps(p, o))
            model_scores["logloss_1x2"].append(-np.log(p[o] + EPS))
            model_scores["logloss_score"].append(-np.log(m[min(hg, MAX_GOALS), min(ag, MAX_GOALS)] + EPS))

            mk = market.get((f["home_team_id"], f["away_team_id"]))
            if mk is not None:
                market_scores["rps"].append(rps(mk, o))
                market_scores["logloss_1x2"].append(-np.log(mk[o] + EPS))
                model_scores["vs_market"].append(model_scores["rps"][-1] - market_scores["rps"][-1])

            # every forecast kept, for calibration: model, outcome, market, naive
            model_scores.setdefault("_probs", []).append((p.tolist(), int(o), (list(map(float, mk)) if mk is not None else None), list(map(float, naive_1x2))))
            naive_scores["rps"].append(rps(naive_1x2, o))
            naive_scores["logloss_1x2"].append(-np.log(naive_1x2[o] + EPS))
            p_score = (score_freq[(min(hg, MAX_GOALS), min(ag, MAX_GOALS))] + 1) / (len(train) + (MAX_GOALS + 1) ** 2)
            naive_scores["logloss_score"].append(-np.log(p_score))

        if not quiet:
            print(f"  round {rnd:>2}: trained on {len(train):>4} matches, "
                  f"RPS {np.mean(model_scores['rps'][-len(fixtures):]):.4f}")

    n = len(model_scores["rps"])
    print(f"\n{season}, rounds >= {start_round}: {n} matches scored")
    report(model_scores, naive_scores, market_scores)
    return model_scores, naive_scores, market_scores


def report(model_scores, naive_scores, market_scores):
    print(f"{'metric':<16}{'model':>12}{'naive':>10}{'market':>10}")
    for k in ("rps", "logloss_1x2", "logloss_score"):
        mk = f"{np.mean(market_scores[k]):>10.4f}" if market_scores.get(k) else f"{'-':>10}"
        print(f"{k:<16}{np.mean(model_scores[k]):>12.4f}{np.mean(naive_scores[k]):>10.4f}{mk}")
    d = np.array(model_scores.get("vs_market", []))
    if len(d) > 1:
        half = 1.96 * d.std(ddof=1) / np.sqrt(len(d))
        verdict = "indistinguishable from" if abs(d.mean()) < half else "worse than" if d.mean() > 0 else "better than"
        print(f"model - market RPS {d.mean():+.4f} ± {half:.4f} (95% CI, {len(d)} matches): {verdict} the market")


def backtest_table(conn, season, from_round, n_sims=10_000):
    rounds = season_rounds(conn, season)
    if from_round not in rounds:
        raise SystemExit(f"round {from_round} not found for {season}")
    cutoff = min(f["date_utc"] for f in rounds[from_round])
    all_matches = [f for fx in rounds.values() for f in fx]
    played = [(f["home_team_id"], f["away_team_id"], f["home_goals_ft"], f["away_goals_ft"])
              for f in all_matches if f["date_utc"] < cutoff]
    remaining = [(f["home_team_id"], f["away_team_id"]) for f in all_matches if f["date_utc"] >= cutoff]

    model = DixonColes.fit(load_finished(conn, before=cutoff), as_of=cutoff)
    teams, positions, _ = simulate(model, played, remaining, n_sims)

    from ingest.db import standings
    actual = {r["team_id"]: pos for pos, r in enumerate(standings(conn, season), start=1)}
    names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())

    exp = {t: positions[:, k].mean() for k, t in enumerate(teams)}
    errs = [abs(exp[t] - actual[t]) for t in teams if t in actual]
    champ = min(actual, key=actual.get)
    print(f"\n{season}: table simulated from round {from_round} "
          f"({len(played)} played, {len(remaining)} simulated)")
    print(f"{'team':<26}{'xPos':>6}{'actual':>8}")
    for t in sorted(teams, key=exp.get):
        print(f"{names.get(t, t):<26}{exp[t]:>6.1f}{actual.get(t, '-'):>8}")
    print(f"\nmean |xPos - actual| = {np.mean(errs):.2f}")
    print(f"P(actual champion {names.get(champ)}) = {(positions[:, teams.index(champ)] == 1).mean():.1%}")


def main():
    from ingest import db
    from ingest.constants import PREVIOUS_SEASON

    ap = argparse.ArgumentParser()
    ap.add_argument("--season", default=PREVIOUS_SEASON)
    ap.add_argument("--all", action="store_true", help="every backtest season pooled (BACKTEST_SEASONS)")
    ap.add_argument("--lineups", action="store_true", help="the production ensemble: club model + player model from the announced XIs")
    ap.add_argument("--start-round", type=int, default=6,
                    help="first matchday to score (earlier rounds give a thin training window)")
    ap.add_argument("--table-from", type=int, metavar="ROUND",
                    help="also simulate the season from this matchday and compare with the final table")
    args = ap.parse_args()

    conn = db.connect()
    if args.all:
        pooled = [defaultdict(list), defaultdict(list), defaultdict(list)]
        for season, start in BACKTEST_SEASONS:
            for acc, part in zip(pooled, backtest_matches(conn, season, start, quiet=True, lineups=args.lineups)):
                for k, v in part.items():
                    acc[k] += v
        print(f"\nall backtest seasons pooled: {len(pooled[0]['rps'])} matches")
        report(*pooled)
        return
    backtest_matches(conn, args.season, args.start_round, lineups=args.lineups)
    if args.table_from:
        backtest_table(conn, args.season, args.table_from)


if __name__ == "__main__":
    main()
