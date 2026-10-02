> **Design history.** This is the original v0 plan and its dated updates, kept as a record of how
> the system was reasoned out (source choices, model phases, backtest results per league). The
> [README](../README.md) describes the project as built.

# Premier League Analysis & Prediction System — Architecture v0

**Scope:** Premier League only (league_id 47 on FotMob). No multi-league support
until PL is working end to end — YAGNI.

**Data source:** FotMob's own public JSON API (`www.fotmob.com/api/data/...`,
free, no key) is primary. Parse.bot's FotMob scraper is the paid fallback, used
only when direct access fails. The free official Fantasy Premier League API
(`fantasy.premierleague.com/api`) covers FPL data. WhoScored / Transfermarkt /
football-data.org via Parse.bot stay optional supplements.

**Update 2026-09-24 — source switch.** The original plan pulled everything
through Parse.bot. Per-match detail turned out to be the real credit sink:
lineups (1 credit per match) plus momentum and shot maps (3 credits per match)
come to about 1,700 credits for two seasons against a 200/month free tier.
FotMob's `matchDetails` route returns all of it in one free request,
including the coach in each dugout, which removes the hand-maintained
tenures problem (§4 step 6). Parse.bot's `get_league_details` and
`get_match_details` are FotMob's JSON passed through unchanged, so one parser
handles both sources. See `ingest/sources.py` and `ingest/fotmob.py`. Risk:
the direct API is unofficial and could start refusing requests. The ingest
then switches to Parse.bot automatically, within a per-run credit cap
(default 10) and a monthly cap tracked in `data/raw/parse_ledger.jsonl`.

---

## 1. Folder layout

```
prem-league-ai/
├── docs/
│   └── architecture.md          # this file
├── data/
│   └── epl.db                   # single SQLite file — the whole datastore
├── ingest/
│   ├── constants.py              # league_id=47, current season, etc.
│   ├── fotmob.py                 # calls FotMob endpoints, upserts into epl.db
│   ├── whoscored.py               # event-level enrichment (phase 2)
│   ├── transfermarkt.py           # market values (phase 2)
│   ├── football_data.py           # coach records (phase 2)
│   └── fpl.py                     # ownership/ICT/set-piece notes (phase 2)
├── models/
│   ├── poisson_baseline.py        # attack/defense Poisson model
│   └── season_sim.py              # Monte Carlo season simulator
├── analysis/
│   └── manager_profiles.py        # formation/sub patterns per coach tenure
├── backtest/
│   └── walk_forward.py            # train-up-to-matchday-X, score X+1
└── requirements.txt                # requests, numpy, scipy — nothing else yet
```

No web framework, no ORM, no task queue, no config-file format beyond plain
Python constants. SQLite's stdlib `sqlite3` module is the entire persistence
layer — a single file, queryable directly with any SQLite browser, zero
services to run.

---

## 2. Why FotMob is the backbone

Of the Parse marketplace APIs surveyed, FotMob (22 endpoints) is the only one
that alone covers leagues, matches, teams, and players with real depth
(xG, shot maps, per-player match stats, historical results, standings,
pre-match reports) — and its bulk endpoints (`get_historical_match_results`,
`get_league_players`) are priced at 1 credit per call even though they make
dozens to hundreds of upstream requests server-side. That means a full-season
backfill costs a handful of credits, not hundreds — Parse's free tier (200
credits/mo) comfortably covers multi-season backfill. Budget is not a real
constraint here; flag me if it turns out to be once we're actually pulling.

Everything else is a supplement, pulled in later once FotMob's the working
spine:
- **WhoScored** — pass-coordinate event data, needed only if/when we want
  pass-network or possession-chain features. Heavy (1.5MB/match). Phase 2+.
- **Transfermarkt** — market values as a squad-strength prior, and contract
  data. Phase 2.
- **football-data.org** — `get_team` returns the *current* coach + contract
  dates. Only useful as a name/date sanity-check for the current tenure
  boundary — see §7 for where tenure dates actually come from.
- **FPL official API** — ownership %, ICT index, set-piece taker notes. Free,
  no Parse cost. Phase 2.

Reasoning: don't build 5 ingestion pipelines before the first model exists.
Get FotMob-only data flowing, get a baseline model backtested, *then* decide
which supplement actually moves the needle before adding it.

---

## 3. Schema (SQLite)

Canonical ID space = **FotMob's IDs**. Every other source's ID is stored as a
side column, resolved once at ingest time by name+team match — no separate
crosswalk table, no master-data-management layer. If a name match is ever
ambiguous we'll handle it by hand; not worth automating for ~20 teams.

```sql
CREATE TABLE teams (
    team_id       INTEGER PRIMARY KEY,   -- FotMob id
    name          TEXT NOT NULL,
    short_name    TEXT,
    whoscored_id  INTEGER,
    transfermarkt_id INTEGER,
    football_data_id INTEGER,
    crest_url     TEXT
);

CREATE TABLE coaches (
    coach_id      INTEGER PRIMARY KEY,   -- FotMob id where available
    name          TEXT NOT NULL,
    football_data_id INTEGER
);

CREATE TABLE coach_tenures (             -- date-scoped: who managed which
    coach_id      INTEGER REFERENCES coaches(coach_id),  -- team, when
    team_id       INTEGER REFERENCES teams(team_id),
    start_date    TEXT,
    end_date      TEXT,                  -- NULL = still in charge
    PRIMARY KEY (coach_id, team_id, start_date)
);
-- lookup: "who coached team X on match date D" = the row where
-- start_date <= D AND (end_date IS NULL OR end_date >= D)

CREATE TABLE players (
    player_id     INTEGER PRIMARY KEY,   -- FotMob id
    name          TEXT NOT NULL,
    position      TEXT,
    nationality   TEXT,
    date_of_birth TEXT,
    whoscored_id  INTEGER,
    transfermarkt_id INTEGER
);

CREATE TABLE player_team_season (        -- squad membership, season-scoped
    player_id     INTEGER REFERENCES players(player_id),
    team_id       INTEGER REFERENCES teams(team_id),
    season        TEXT,                  -- e.g. '2026/2027'
    shirt_number  INTEGER,
    PRIMARY KEY (player_id, season)
);

CREATE TABLE matches (
    match_id      INTEGER PRIMARY KEY,   -- FotMob id
    season        TEXT,
    round         INTEGER,
    date_utc      TEXT,
    home_team_id  INTEGER REFERENCES teams(team_id),
    away_team_id  INTEGER REFERENCES teams(team_id),
    home_goals_ft INTEGER,
    away_goals_ft INTEGER,
    home_goals_ht INTEGER,
    away_goals_ht INTEGER,
    status        TEXT,                  -- scheduled/started/finished
    referee       TEXT,
    venue         TEXT,
    home_xg       REAL,
    away_xg       REAL
);

CREATE TABLE match_team_stats (          -- one row per team per match
    match_id      INTEGER REFERENCES matches(match_id),
    team_id       INTEGER REFERENCES teams(team_id),
    possession_pct REAL,
    shots         INTEGER,
    shots_on_target INTEGER,
    corners       INTEGER,
    big_chances   INTEGER,
    PRIMARY KEY (match_id, team_id)
);

CREATE TABLE match_player_stats (        -- one row per player per match
    match_id      INTEGER REFERENCES matches(match_id),
    player_id     INTEGER REFERENCES players(player_id),
    team_id       INTEGER REFERENCES teams(team_id),
    minutes       INTEGER,
    rating        REAL,
    goals         INTEGER,
    assists       INTEGER,
    xg            REAL,
    xa            REAL,
    PRIMARY KEY (match_id, player_id)
);

CREATE TABLE market_values (             -- phase 2, from Transfermarkt
    player_id     INTEGER REFERENCES players(player_id),
    as_of_date    TEXT,
    value_eur     INTEGER,
    PRIMARY KEY (player_id, as_of_date)
);

CREATE TABLE match_formations (          -- from get_match_lineup, no new call
    match_id      INTEGER REFERENCES matches(match_id),
    team_id       INTEGER REFERENCES teams(team_id),
    formation     TEXT,                  -- e.g. '4-3-3'
    PRIMARY KEY (match_id, team_id)
);

CREATE TABLE substitutions (             -- from get_match_details events,
    match_id      INTEGER REFERENCES matches(match_id),  -- same call as §4.5
    team_id       INTEGER REFERENCES teams(team_id),
    minute        INTEGER,
    player_out_id INTEGER REFERENCES players(player_id),
    player_in_id  INTEGER REFERENCES players(player_id),
    score_state   TEXT                   -- 'leading'/'level'/'trailing' at
);                                        -- that minute — derived, not stored
                                          -- from the source; computed at
                                          -- insert time from goal events
```

**Deliberately not storing a `standings` table.** The league table at any
point in time is fully derivable with one `GROUP BY` over `matches` (points,
GD, GF/GA up to a given date) — storing a duplicate snapshot table is exactly
the kind of redundancy ponytail flags. Add a materialized view only if a
specific query is measurably slow, which it won't be at ~380 rows/season.

Not building a `match_events` table yet either (WhoScored's 1000-2000
events/match pass-coordinate data) — no model in phase 1/2 needs it. Add when
a pass-network or possession-chain feature is actually on the roadmap.

---

## 4. Ingestion

**As built (2026-09-24):** `python -m ingest.fotmob`, then `python -m ingest.verify`.
The steps below are the original Parse.bot-only plan, kept for context. The
current flow is:

1. Fixtures: FotMob `leagues`, falling back to Parse.bot `get_league_details`.
   The current season is re-fetched if the cached copy is over an hour old.
2. Every finished match: FotMob `matchDetails` fills `matches` (half-time
   score, referee, venue, xG), `match_team_stats`, `goals`, `cards`,
   `substitutions`, `match_formations`, `match_player_stats`, `players` and
   `match_coaches`. It is re-fetched until a copy taken at least a day after
   kick-off is cached, then treated as final. Fallback: Parse.bot
   `get_historical_match_results` (1 credit per season) plus `get_match_lineup`
   (1 credit per match), within the run's credit cap.
3. Current squads: FotMob `teams`, falling back to Parse.bot `get_league_players`.
4. `coach_tenures` is rebuilt from `match_coaches` (runs of the same coach per
   team). `ingest/manual_tenures.py` holds overrides only.

All responses are cached under `data/raw/` (FotMob's gzipped in `data/raw/fotmob/`).
`--offline` re-parses the cache without any network access.

Plain scripts, `requests` + stdlib `sqlite3`, idempotent `INSERT OR REPLACE`
upserts keyed on the primary keys above. No orchestration framework — run
manually or from a simple cron/scheduled task once the pipeline is proven.
Rate limit is the real constraint on free tier (5 req/min), not credits —
budget ~1 request every 12s if backfilling in one sitting.

**Backfill scope, confirmed: current season (2026/2027) + last season
(2025/2026) only.** Not 5 seasons, not full history — two seasons is enough
for a first Poisson fit and one walk-forward backtest round, and it's a much
smaller pull. Extend further back only if the baseline needs more training
signal once we see backtest numbers. Same two-season scope applies to
coaches — current manager + whoever had the job last season, not full career
history, and only formation/substitution patterns within those two seasons
(see §7).

Backfill order (run for both seasons):
1. `get_leagues` → confirm league_id 47.
2. `get_league_details` (per season) → standings context + fixture list.
3. `get_historical_match_results` (per season, no team filter → whole season
   in one call) → populate `matches`.
4. `get_league_players` (per season) → populate `teams`, `players`,
   `player_team_season`, and coaches (`is_coach=true` rows). **Unverified
   assumption:** FotMob's docs confirm coaching staff on the *current*
   season's full-squad fetch; whether the historical-season stats-based
   fetch also tags coaches isn't stated. Check on first real pull — if
   last season's coach doesn't come through this endpoint, fall back to
   football-data.org's `get_team` (current coach only, so useful for
   confirming *this* season, not last) or just note the manager by hand for
   the ~handful of teams where it matters (mid-season sackings included —
   don't try to auto-detect those, just record who was in charge at
   season start and flag any known change).
5. For richer per-match detail: `get_match_lineup` / `get_match_analytics`
   per match_id already in `matches` → populate `match_team_stats`,
   `match_player_stats`, **and `match_formations`/`substitutions` (§7) —
   same calls, just extracting more fields, not extra requests.** Two
   seasons × ~380 matches = ~760 calls, the expensive part — still cheap on
   credits (1 credit/call) but the real constraint is the 5 req/min
   free-tier rate limit (~2+ hours if run flat out). Fine to let it run in
   the background.
6. `coach_tenures`: the one thing no surveyed API gives cleanly as a
   date-ranged record. Seed it from `get_league_players`'s `is_coach=true`
   rows (current season, gives start = roughly this season's start unless
   we spot a mid-season change) and football-data.org's `get_team` (current
   coach, cross-check). For last season's coach where it differs from this
   season's, resolve by hand for the handful of teams with a managerial
   change — not worth automating for ~20 teams across 2 seasons.

---

## 5. Manager tactical-pattern analysis

What you actually asked for isn't coach bios — it's: does a manager's
*playstyle* (formation choice, substitution timing/pattern, personnel
changes) form a pattern against results, and how did that pattern differ
between his current-season and previous-season tenure. This is a derived
analysis over data already being pulled in §4 step 5, not a new data source.

**Build order — descriptive stats first, nothing fancier until that's
exhausted:**

1. **Per coach-tenure profile** (`analysis/manager_profiles.py`, a `pandas`
   groupby script, not a model): for each `(coach_id, team_id, season)` —
   formation distribution (`match_formations`), avg substitutions per match
   and avg minute of first sub (`substitutions`), and how those two shift by
   `score_state` (does he sub earlier/more when trailing vs leading —
   directly computable from the `score_state` column).
2. **Outcome correlation**, same script: win/draw/loss rate broken out by
   formation used, and by "early first sub" vs "late first sub" (split at
   the tenure's own median minute, not an arbitrary cutoff). Plain
   group-by-and-compare — this is where most of the actual signal will
   show up, and it's cheap to compute and re-run.
3. **Season-over-season diff**: same profile computed separately for
   2025/2026 and 2026/2027 for any coach present in both, diffed side by
   side — did the formation mix change, did substitution timing shift,
   after a poor run of results.
4. **Only if 1-3 don't surface anything a human can read off the table**:
   reach for something like a decision tree over
   (formation, sub_count, sub_timing, score_state) → result, purely to find
   which factor actually splits wins from losses — still not a prediction
   model, just a pattern finder. Not worth building until the plain
   aggregates are actually tried and found wanting.

Feeds into the Phase 3 gradient-boosted model in §6 as engineered features
(`formation`, `subs_before_min_60`, etc.) if/when that phase happens —
doesn't feed Phase 1/2 (Poisson doesn't take tactical inputs).

Two-season, current-plus-previous scope means this only really speaks to
coaches who've been at their club across both seasons, or who changed clubs
between them (both cases are informative — same-club continuity shows
adaptation, cross-club shows what's manager-specific vs squad-specific).
Coaches new to the league entirely this season have no "previous season"
row to compare — that's expected, not a bug.

---

## 6. Prediction models — build in this order, don't skip ahead

**Phase 1 — Dixon-Coles / Poisson baseline.** Fit team-level attack and
defense strength parameters from historical goals data (numpy/scipy — no ML
framework needed for this). Output: a full scoreline probability matrix
(P(home=i, away=j) for i,j in 0..6+) per fixture. This alone answers "predict
the scorecard" with a real probability distribution, not a point guess.

**As built (2026-09-24):** the Phase 1 fit blends goals and xG (70% xG) in the
likelihood and trains on every season in the db, including four history seasons
(2021/22–2024/25, `HISTORY_SEASONS`) that exist only for training and backtesting.
The walk-forward backtest scores the model against Pinnacle's closing odds
(`backtest/market.py`, football-data.co.uk) with a paired 95% CI:
`python -m backtest.walk_forward --all`. Pooled over 1,570 matches (2022/23–2026/27):
model RPS 0.1992, market 0.1952, naive 0.2315, so the model is 2.1% behind the market
(+0.0041 ± 0.0025); the old goals-only settings were +0.0076. The remaining gap is
information the model never sees (team news, lineups, injuries).

**Phase 3 as built (2026-09-25): club + player ensemble, five leagues.** `models/lineup.py`
rates players by regularised plus-minus on xG over every stint between substitutions and
red cards; forecasts are 70% club model, 30% player model from the starting XIs. Live
forecasts are pre-registered in a hash-chained log (`forecast/live.py`, hourly launchd job
in `ops/`). The same code runs on other leagues via `MATCHTEXT_LEAGUE` (separate db per
league); settings were tuned on the Premier League only, so the other four are an
out-of-sample test of the whole configuration. Walk-forward vs Pinnacle closing odds:

| League | Matches | Model RPS | Market | Naive | Gap to market |
|---|---|---|---|---|---|
| Premier League | 1,570 | 0.1979 | 0.1952 | 0.2315 | +1.4% (tuned here) |
| LaLiga | 1,589 | 0.1962 | 0.1917 | 0.2262 | +2.3% |
| Serie A | 1,571 | 0.1962 | 0.1901 | 0.2298 | +3.2% |
| Bundesliga | 1,260 | 0.2002 | 0.1955 | 0.2310 | +2.4% |
| Ligue 1 | 1,343 | 0.2072 | 0.2015 | 0.2327 | +2.8% |

Known source anomalies (other leagues only, left as-is): a handful of abandoned or
awarded matches without full stats (e.g. Bundesliga 3624583, 4534664) and one Serie A
2022/23 fixture listed twice.

**Phase 2 — Monte Carlo season simulator.** Simulate the remaining fixture
list thousands of times, sampling scorelines from the Phase 1 model, tally
final standings each run. Output: title / top-4 / relegation probabilities
per team. This directly answers "predict the league winner" — as a
probability, not a single guess, which is the honest way to answer it.

**Phase 3 — only after backtesting Phase 1/2 and finding a real gap.** A
gradient-boosted model (xgboost/lightgbm) on richer features (recent form,
home advantage split, squad market value, missing-player impact, rest days)
if the Poisson baseline's calibration error is actually large enough to
justify it. Don't reach for this until the baseline has a measured number to
beat — matches the "one model at a time, compare against the accepted
baseline" pattern from your other ML projects.

**Backtesting.** Walk-forward: train on seasons up to matchday X, predict
X+1, compare predicted scoreline distribution and simulated standings against
what actually happened, roll forward. Same discipline as your BoxingVI
per-video split — never let future-season data leak into a training window.

"Other relevant info" beyond scoreline + table position — once Phase 1/2 are
working, the same Poisson attack/defense parameters cheaply extend to: top
scorer race (from individual player goal rates layered on top of team
attack strength), clean sheet counts, over/under and BTTS markets. All of
these are derivable from the same model, not separate builds — worth noting
now so we don't accidentally duplicate work later.

---

## 6b. Analysis models (as built, 2026-09-26)

**Learned match explanations** (`analysis/explain.py`).
- Ridge regression from home-minus-away gaps in 12 match statistics to the final goal difference. The statistics: open-play xG, big chances, set-piece xG, shot placement (xGOT − xG), box touches, passes into the final third, possession, recoveries, duels won, tackles and red cards.
- Goals are never an input.
- One model per season, fitted only on earlier seasons.
- Per-match attributions are exact linear SHAP values, summed into eight factors and shown in goals of margin.
- Season-by-season test over 1,570 matches:
  - R² 0.557 vs 0.349 for xG difference alone;
  - result matches 62.8% of the time vs 55.0%;
  - gradient boosting on the same splits: 0.513 and 60.8%, so the linear model stays.
- Distance, sprints and line-breaking passes exist only from 2025/26, so they stay out of this model and remain in the hand-written factors in `why.py`.
- Caveat shown on the site: these are associations, not causes. Possession and passes into the final third go slightly with losing once chances are counted (game state: the side that is behind has the ball).

**Player profiles, styles, look-alikes** (`analysis/players.py` → `web/data/players.json`).
- Per-90 profiles from FotMob's per-match player stats, 2025/26 on, for outfield players with 720+ minutes who have played this season.
- Percentiles are within each position group.
- Styles: k-means (k=8) on square-rooted, standardised per-90 counts. Names come by rule from each cluster centre and its position mix, so they survive re-fits.
- Look-alikes: cosine similarity, league-wide and within the player's own squad. The "because" list names only shared strengths (both players above average).

**Form index** (same module).
- Each attacking player's xG + xA per 90 over his last 5 appearances of 30+ minutes, as a z-score against his own earlier five-game spells since 2021.
- Rising or fading at |z| ≥ 1.5, flagged at 2. Players whose normal output is below 0.25 per 90 are excluded.
- Used on the home page ("Hot and cold") and in the scorer previews.

**Counterfactual** (`analysis/counterfactual.py`, in each played match's JSON).
- Every same-position one-for-one swap of a starter for a named substitute, priced by the pre-kick-off ensemble.
- It is fast (about 10 ms a match). The player model carries 30% of the forecast, so single swaps move win chances by a few points.

**Season race** (`analysis/race.py` → `web/data/race.json`).
- Title, top-four and relegation odds after every completed round: the club model is refitted on matches before that round's last kick-off, and 3,000 seasons are simulated from there.
- 2025/26 runs 39 snapshots in about 40 s. It uses the club model only, so it can differ by a point or two from the home page's ensemble projection.

**Tactical radar** (`analysis/tactics.py` → `web/data/tactics.json`).
- Nine per-game axes: possession, directness, width, box presence, chance creation, shot quality, set pieces, ball-winning and solidity.
- Each is ranked against the other clubs that season. Single matches are ranked against every team-game of the season, so no data from after the match leaks in.

**Manager's desk** (`analysis/desk.py` → `web/data/desk.json`).
- Per current manager: record, shapes and their points per game, substitution timing and game state, goals from the bench, and recovery from falling behind.
- Ranks and "signature" lines only appear for managers with 15+ games.

**Forecast terminal** (`web/data/forecast.json`).
- Every upcoming fixture with the model's probabilities, fair odds, xG, likeliest score and markets.
- Market prices come from football-data.co.uk's fixtures file (average odds, margin removed) when they are posted, fetched at export time.
- Season prices show the change since the previous round.

**SQL questions** (`queries/`): 18 analytical queries against `epl.db`, with a runner (`python queries/run.py`).

---

## 7. Open questions

- **Backfill depth:** resolved — current (2026/2027) + last season
  (2025/2026) only (§4).
- **Extra outputs:** resolved — scoreline, league winner odds, top scorer
  race, clean sheets/BTTS/over-under, all eventually, all off the same
  Poisson attack/defense parameters (§6) — no separate build per market.
- **Manager playstyle:** resolved — descriptive formation/substitution
  pattern analysis over data already pulled in §4, scoped to the same two
  seasons (§5), not a bio lookup.
- **Still open:** where this repo actually lives on your machine (placeholder
  name `prem-league-ai` used throughout this doc) — tell me the real path
  whenever, and future docs/logs will match the pattern from
  boxing-ai/poker-ai.
