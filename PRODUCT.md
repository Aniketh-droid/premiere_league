# Product

<!-- impeccable:product-schema 1 -->

## Platform



## Web Stack

Static site in the repo: a Python export script turns `data/epl.db` plus model
outputs into JSON; plain HTML/CSS/JS under `web/`, no framework, no build step.
Matches the architecture doc's "no web framework" rule.

## Users

Primary: people viewing this as a portfolio showcase of a football analytics /
ML project — recruiters, peers, other developers, football-literate visitors.
They arrive cold, browse matches, open one or two, and judge the depth of the
analysis and the quality of the work. Secondary: the author, using it to dig
into Premier League matches.

## Product Purpose

A Premier League (EPL only) analysis and prediction system. For any match of
2025/26 or 2026/27 it explains what happened — statistics with plain-language
meaning, key and pressure moments, managers' substitutions (timing, context
that led to them, what changed after), formations and how well they work. For
upcoming fixtures it shows the model's expected scoreline distribution and
outcome probabilities, and where both teams are projected to stand in the
table at that point of the season.

## Positioning

Every number comes from the project's own pipeline: FotMob data ingested into
SQLite, a Dixon-Coles model fitted on it and walk-forward backtested
(benchmarked walk-forward against Pinnacle's closing odds; see backtest/walk_forward.py --all), and a Monte Carlo season simulator.
Predictions are probability distributions, not single guesses.

## Operating Context

Data is refreshed by running the ingest script by hand; the site is a snapshot
regenerated after each ingest. Current season is 2026/2027 (50 of 380 matches
played at time of writing); previous season 2025/2026 complete.

## Capabilities and Constraints

- Data comes from FotMob's own public API (free); Parse.bot is a paid, credit-
  capped fallback only. The site never calls either: it works from exported JSON.
- Data depth (as of 2026-09-24), shown honestly where a match lacks something:
  - all 430 played matches: FT/HT score, xG, team stats, goals, cards,
    substitutions, formations, per-player ratings, both managers.
  - 429 of 430: minute-by-minute momentum and shot map.
- Substitution "context" uses score state, goals, cards and momentum; the
  inferred reason is labelled as inferred.
- The model also trains on 2021/22–2024/25 (history seasons, not shown on the
  site). Page statistics stay scoped to the two site seasons.

## Evidence on Hand

Real data only: `data/epl.db`, backtest numbers from `backtest/walk_forward.py`.
No testimonials, users, or accuracy claims beyond measured backtests.

## Product Principles

1. Honest depth: show exactly what the data supports; label gaps instead of inventing.
2. Explain, don't just display: every statistic carries what it means.
3. Probabilities over verdicts for anything predicted.
4. Cheap to run: zero API calls from the site; regenerate from the local db.
