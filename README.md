# Full Time · Premier League analysis and prediction

Full Time (formerly MATCHTEXT) explains every Premier League match of 2025/26 and 2026/27 and forecasts the ones still to come.
It is built end to end in this repository: a data pipeline that ingests FotMob into SQLite, a forecasting
model tested walk-forward against the betting market, a Monte Carlo season simulator, a player model,
a set of analysis layers (what decided a match, tactics, player DNA, partnerships, the manager's desk),
and a static website that presents all of it like a broadcast analyst's desk.

Every number on the site comes from the project's own code. Predictions are probabilities, not verdicts,
and every forecast shown is made only from matches played before it.

**Live site: **https://aniketh-droid.github.io/premiere_league/** (published from `web/` by GitHub Actions on every push)

![The home page](docs/img/home.jpg)

---

## Contents

- [What it does](#what-it-does)
- [Headline results](#headline-results)
- [How it works](#how-it-works)
- [The models](#the-models)
- [The website](#the-website)
- [Live matches](#live-matches)
- [Running it](#running-it)
- [Repository layout](#repository-layout)
- [How the project was built](#how-the-project-was-built)
- [Honesty, limits and known gaps](#honesty-limits-and-known-gaps)
- [Future scope: other leagues and international football](#future-scope-other-leagues-and-international-football)
- [Credits and licences](#credits-and-licences)

---

## What it does

| Question | Where | How it is answered |
|---|---|---|
| Who wins this match? | Match page, forecast terminal | Win / draw / loss chances, expected goals, every likely scoreline, fair odds |
| Who wins the league, who goes down? | Home page, season race | 5,000 simulated seasons after every round, replayable round by round |
| Who has been lucky? | Home page table, match page | Every shot replayed with its xG: the deserved result of each match and the deserved points of each club |
| What decided a played match? | Match page | A model learned from 1,900 earlier matches turns each match's statistics into goals of margin, built up step by step |
| How did the game unfold? | Match replay | Win chances, xG, pressure, shots and line-ups minute by minute, played back like a broadcast |
| What if the manager had picked someone else? | Match autopsy | Every same-position swap of a starter for a substitute, re-priced by the forecast model |
| How does each club play? | Tactics | Nine-axis style radar, a written read, where they have the ball, the league on any two axes, the latest round's rogue tactics |
| How good is a player, and at what? | Players | FIFA-style card with a role-based rating, seven-strand DNA, best position by formation, partnerships, touch maps |
| How does each manager run a game? | Managers | Substitution timing and game state, shapes and who plays where in each, bench impact, how games move after his changes (with the noise shown), the desk in words |
| Can I trust the numbers? | Data desk | Sources, coverage, event checks, calibration against the market, a glossary |

---

## Headline results

**Forecasting** (walk-forward: every match predicted only from matches before it, compared with Pinnacle's closing odds,
lower ranked probability score is better):

| League | Matches | MATCHTEXT | Betting market | Naive baseline | Gap to market |
|---|---:|---:|---:|---:|---:|
| Premier League | 1,570 | 0.1979 | 0.1952 | 0.2315 | +1.4% |
| LaLiga | 1,589 | 0.1962 | 0.1917 | 0.2262 | +2.3% |
| Serie A | 1,571 | 0.1962 | 0.1901 | 0.2298 | +3.2% |
| Bundesliga | 1,260 | 0.2002 | 0.1955 | 0.2310 | +2.4% |
| Ligue 1 | 1,343 | 0.2072 | 0.2015 | 0.2327 | +2.8% |

The settings were tuned on the Premier League only, so the other four leagues are an out-of-sample test of the
whole configuration. The model sits within 1–3% of one of the sharpest betting markets in the world, from public
data alone, and is well calibrated (the data desk plots predicted against observed frequencies).

**Explaining matches**: a ridge regression from the gap in every match statistic to the final margin explains
55.7% of the variance in goal difference, against 34.9% for xG alone (a gradient-boosted alternative did worse
at 51.3%, so the simpler, exactly-explainable model was kept).

**Deserved points**: replaying every shot with its xG gives each club the points its chances deserved. Halfway through
a season, that table predicts second-half points a game better than the real one (mean absolute error 0.267 against
0.313, 100 club-seasons; `python -m analysis.season`).

**Two things that did not work, and stay off the site**: updating the in-game win probability with the xG made so far
forecast the result *worse* than score and clock alone at every minute tested (the side behind makes the chances, the
side ahead keeps the points; `python -m analysis.match_report`). And grading managers by how their games move after
their first change, against the norm for that score and stage, barely repeats from one half of a manager's games to
the other (split-half r = 0.11), so the desk shows each manager's 95% range and makes no claim where it crosses zero.
No current manager's does.

**Data integrity**: all 1,950 finished matches since 2021/22 reconcile (goals against the score, scorers on the
pitch when they scored, substitutions that make sense); the 15 same-minute stoppage cases are flagged as ambiguous
rather than wrong.

---

## How it works

```
 FotMob (free JSON API)          football-data.co.uk (closing odds)
        │  ingest/fotmob.py, ingest/sources.py   (cached on disk, Parse.bot only as a credit-capped fallback)
        ▼
 SQLite: data/epl.db  ── matches, line-ups, shots with xG, goals, cards, subs, team and player stats, coaches
        │
        ├─ models/        Dixon-Coles club model · lineup-aware player model (RAPM) · Monte Carlo season simulator
        ├─ backtest/      walk-forward evaluation against the market
        ├─ forecast/      pre-registered forecasts in a hash-chained log, scored after each match
        ├─ analysis/      what decided it, counterfactuals, tactics, player DNA and cards, roles and partnerships,
        │                 manager's desk, season race, award races, provenance and calibration
        ▼
 web/export.py + web/export_extras.py  →  web/data/*.json   (static snapshot, ~6–7 minutes)
        ▼
 web/  plain HTML, CSS and JavaScript (no framework, no build step)  →  any static host
```

The site never calls an API. It reads the exported JSON, so it can be hosted anywhere, including GitHub Pages.
During matches an optional local job writes small live files that the pages poll (see [Live matches](#live-matches)).

---

## The models

**Club model: Dixon-Coles with xG.** Each club gets an attacking and a defensive strength fitted by maximum
likelihood on goals blended with expected goals, with a home advantage, the Dixon-Coles low-score correction,
time decay that favours recent form, and ridge shrinkage. It produces a full scoreline matrix for any fixture.
(`models/poisson_baseline.py`)

**Player model: regularised plus-minus on xG.** Every match is cut into stints between substitutions and red
cards; a Poisson regression over all stints rates each player by the xG his side creates and allows while he is
on the pitch, adjusted for team-mates and opponents. Given two starting XIs it predicts each side's expected goals.
(`models/lineup.py`)

**The forecast: an ensemble.** 70% club model, 30% player model from the XIs. The blend beats the club model alone
by 0.0014 ± 0.0010 RPS and closes a third of the gap to the market. Forecasts are logged before kick-off in a
hash-chained file, so they cannot be edited after the fact (`forecast/live.py`, `python -m forecast.live verify`).

**Season simulator.** Simulates every remaining fixture 5,000 times (20,000 for the Golden Boot and assist races)
for title, top-four and relegation chances and projected points. The season race re-fits the model after every
round using only matches played by then, so it shows what the model believed at the time. (`models/season_sim.py`,
`analysis/race.py`)

**In-play win probability.** From the pre-match expected goals, the score, the time left and red cards, minute by
minute. Drives the replay and the live view. (`analysis/match_report.py`)

**What decided it.** A ridge regression from the gaps in eleven match statistics (open-play and set-piece xG, big
chances, finishing, box touches, final-third entries, possession, recoveries, duels, tackles, red cards) to the
final margin, learned only from seasons before the match. Its exact linear attribution becomes the waterfall on
each match page. (`analysis/explain.py`)

**Counterfactual.** Swaps one starter for a same-position substitute and re-prices the match with the ensemble.
(`analysis/counterfactual.py`)

**Players.** Twenty-one per-90 numbers (thirteen for goalkeepers) become percentiles within each position group,
grouped into seven DNA strands. Card ratings come from the role a player fits best (striker, creator, playmaker,
deep midfielder, ball-winner, centre-back, full-back, shot-stopper, sweeper-keeper). Playing styles come from k-means
on the standardised profile; look-alikes from cosine similarity; form from a rolling z-score of xG + xA against the
player's own history. (`analysis/players.py`)

**Roles, control and partnerships.** Each starter's role in each match is read from the formation and the slot
FotMob draws him in, so the same player can be a holding midfielder in a 4-2-3-1 and a centre-back in a back three.
For each role the site shows how much of the chances his side took against what the opponent's strength predicted.
Touch maps give each player's share of his side's touches, zone by zone. Partnerships use the interaction term on
xG difference and momentum (both on, minus each alone, plus neither), shrunk until a pair has played plenty
together. (`analysis/lineup_roles.py`, `analysis/heat.py`)

**Tactics and the manager's desk.** A nine-axis profile per club (possession, directness, width, box presence,
chance creation, shot quality, set pieces, ball-winning, solidity) as percentiles within the season, with
league-average and top-four baselines; a weekly report of common practice, rogue tactics and unusual decisions; and
each manager's substitution timing, game state, bench impact, shapes and reports in words. (`analysis/tactics.py`,
`analysis/desk.py`)

---

## The website

A single-page static site in `web/`: `index.html`, `style.css` and ES modules (`app.js` shell, router and home;
`match.js`; `screens.js` for forecasts, race, tactics, players, managers and the data desk; `charts.js`; `core.js`;
`motion.js`; `live.js`). Self-hosted fonts (Barlow, Barlow Condensed, JetBrains Mono); GSAP and Lenis vendored for
motion. The design system is documented in [DESIGN.md](DESIGN.md) and the product brief in [PRODUCT.md](PRODUCT.md).

| Sector | What is on it |
|---|---|
| 01 Matchday | Kick-off headline with the title race, a live desk of channels (table, round, results, stars, title race, tactics), the round's forecasts, a sortable table with title / top-four / drop chances, the title race teaser, storylines |
| Match page | Score header with event checks; what decided it (waterfall); the story; a broadcast-style replay (shots landing on the pitch, captions, goal stings, win chances, xG, pressure, line-ups); the numbers; ratings on the pitch; managers; shapes; the autopsy (goals, what changed after any minute, the counterfactual, tactical radar, touch maps). Upcoming matches show the forecast, team news, likely scorers, trends, form and projections |
| 02 Forecasts | A trading-terminal view of every fixture, fair odds, season prices and their movers, the track record and the pre-registered log |
| 03 Season race | Title, top-four and relegation chances after every round, compare up to three clubs, biggest movers and why |
| 04 Tactics | The round in tactics, a club dossier with a written read, nine axes against the league, territory maps, the league on any two axes, who is best at what |
| 05 Players | FIFA-style cards that turn over to show DNA, scouting reports, best position by role, partnerships, touch maps and zone control, award races, hot and cold |
| 06 Managers | The desk in words, KPIs and ranks, inside each formation (slots and actual touch positions), substitution timing, last ten |
| 07 Data | As-of, sources, coverage by season, event checks, calibration against the market, CSV downloads, glossary |

### A tour of the site

<table>
<tr>
<td width="50%"><img src="docs/img/table.jpg" alt="The league table with title, top-four and relegation chances"><br><b>The table, predicted.</b> Form, points, and each club's chance of the title, the top four and the drop from 5,000 simulated seasons.</td>
<td width="50%"><img src="docs/img/forecasts.jpg" alt="The forecast terminal"><br><b>Forecast terminal.</b> Every fixture priced: win, draw and away chances, fair odds, expected goals, likeliest score, over 2.5 and both teams to score, plus the week's biggest movers.</td>
</tr>
<tr>
<td><img src="docs/img/match-forecast.jpg" alt="An upcoming match forecast with every scoreline"><br><b>A match forecast.</b> Chances, fair odds, expected goals, goal markets and the probability of every scoreline.</td>
<td><img src="docs/img/race.jpg" alt="The season race chart"><br><b>Season race.</b> Title, top-four and relegation chances after every round, each re-simulated from only what was known then.</td>
</tr>
<tr>
<td><img src="docs/img/decided.jpg" alt="What decided the match, as a waterfall"><br><b>What decided the match.</b> The margin built up step by step in goals, from a model learned on 1,900 earlier matches, ending in what the stats say and what they can't explain.</td>
<td><img src="docs/img/replay.jpg" alt="The broadcast-style match replay"><br><b>Match replay.</b> Shots land on the pitch as they happen, events hold as captions, goals stop the clock; win chances, xG and pressure move with it.</td>
</tr>
<tr>
<td><img src="docs/img/ratings.jpg" alt="Player ratings drawn on the pitch"><br><b>Ratings on the pitch.</b> Both XIs in their real positions with match ratings, how each compares with his usual, goals and assists.</td>
<td><img src="docs/img/players.jpg" alt="FIFA-style player cards"><br><b>Player cards.</b> Role-based ratings on FIFA-style cards; tap one to turn it over for the player's DNA.</td>
</tr>
<tr>
<td><img src="docs/img/player.jpg" alt="A player's scouting report"><br><b>Scouting report.</b> A verdict and report in words, and exactly why the rating is what it is.</td>
<td><img src="docs/img/tactics.jpg" alt="The tactics club dossier"><br><b>Tactics dossier.</b> A style label, a written read, strengths and weak spots, nine axes against the league, one compare control.</td>
</tr>
<tr>
<td><img src="docs/img/managers.jpg" alt="The manager's desk"><br><b>The manager's desk.</b> Each manager's record, habits and decisions, written out in plain words, then the numbers behind them.</td>
<td><img src="docs/img/calibration.jpg" alt="Calibration against the betting market"><br><b>Calibration.</b> Forecasts grouped by probability against how often they came true, beside Pinnacle's closing odds, season by season.</td>
</tr>
</table>

---

## Live matches

`python -m ingest.live` runs on your machine during a match day. About every 45 seconds it fetches each live match
from FotMob's free feed (never the paid fallback) and writes `web/data/live.json` and `web/data/live/<page>.json`.
The match page then switches to a live view: minute, score, pending VAR, in-play win chances against the
pre-match forecast, momentum, xG, shots, team stats by half, live ratings, physical data, an event feed, and
"who's driving it" (each player's share of his side's threat, ball, progression and defending). The home desk
gains a "Live now" channel. `python -m ingest.live --demo 542` replays a finished match as if live.

---

## Running it

```bash
git clone <this repo> && cd prem_league
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Just look at the site: the exported data and player photos are in the repo
python -m http.server -d web 8000          # open http://localhost:8000

# Rebuild from scratch (free FotMob API, cached under data/raw/, a few hours the first time)
python -m ingest.fotmob                    # fixtures, every finished match, squads, coaches
python -m ingest.verify                    # coverage and consistency checks
python -m ingest.photos                    # player photos for the cards (new players only; existing ones are skipped)
python -m web.export                       # models, analysis and the site's JSON (~6–7 min)

# Models and analysis on their own
python -m backtest.walk_forward --all --lineups   # the backtest table above
python -m models.season_sim --sims 50000          # title / top-four / relegation
python -m analysis.explain                        # the "what decided it" model, validated by season
python queries/run.py                             # 18 SQL analyses in queries/

# Other leagues (one database each; nothing mixes leagues)
MATCHTEXT_LEAGUE=laliga python -m ingest.fotmob
MATCHTEXT_LEAGUE=laliga python -m backtest.walk_forward --all --lineups

# Forecast log: run hourly to log forecasts before kick-off and score them after
python -m forecast.live run
#   macOS: copy ops/com.matchtext.forecast.plist to ~/Library/LaunchAgents, replace __PYTHON__ and __REPO__
```

**Publishing.** `.github/workflows/pages.yml` copies the static site (`index.html`, CSS, JavaScript, fonts, vendor
libraries, images and `web/data/`) to GitHub Pages on every push to `main`; no build step, no Python on the server.
Turn it on once under *Settings → Pages → Source: GitHub Actions*. To refresh the live site, re-run the export
locally and push the updated `web/data/`.

`ingest/secrets.example.py` shows the optional Parse.bot key; FotMob direct needs no key. Unattended runs should use
`--max-credits 0` so they can never spend paid credits.

---

## Repository layout

```
analysis/      what decided it, counterfactual, tactics, players, roles and partnerships, desk, race, season, provenance
backtest/      walk-forward evaluation and market odds
data/          SQLite databases and the raw cache (gitignored), forecasts/ (the pre-registered log, kept)
docs/          architecture.md: the original design and its dated updates; img/: screenshots
.github/       the GitHub Pages deploy workflow
forecast/      pre-registered, hash-chained live forecasts
ingest/        FotMob ingest and parsing, verification, live poller, player photos
models/        Dixon-Coles club model, lineup-aware player model, season simulator
ops/           launchd job template for the hourly forecast log
queries/       18 standalone SQL analyses and a runner
web/           the static site (img/players holds the card photos); export.py and export_extras.py write web/data/
DESIGN.md      the visual design system        PRODUCT.md   the product brief
```

---

## How the project was built

1. **Plan and data source.** Started as a Premier League-only plan with Parse.bot as the source. Per-match detail
   would have cost ~1,700 credits against a 200/month free tier, so ingestion switched to FotMob's own free JSON API,
   with Parse.bot kept as a credit-capped fallback and every paid call ledgered.
2. **Datastore.** One SQLite file per league, six seasons (2021/22–2026/27): results, line-ups, shots with xG,
   events, team and player stats, coaches and tenures, verified by `ingest.verify`.
3. **Forecasting.** A Poisson baseline, then Dixon-Coles with xG blending, time decay and ridge; walk-forward
   backtests against Pinnacle with paired confidence intervals; then the lineup-aware player model and the
   ensemble; then the same code run unchanged on LaLiga, Serie A, the Bundesliga and Ligue 1.
4. **Season simulation and pre-registration.** Monte Carlo title races, then a hash-chained log of forecasts made
   before kick-off, scored automatically by an hourly job.
5. **Analysis layers.** Match reports, pressure spells and turning points, managers' substitution patterns,
   the learned "what decided it" model, counterfactual line-ups, tactical radars with league and top-four
   baselines, player profiles, styles, look-alikes and form, award races, calibration and provenance.
6. **The site.** A first version as a pixel "sticker album", then a full redesign as a broadcast analyst's desk
   (score bugs, lower thirds, numbered wayfinding signs, a black-and-amber forecast terminal), followed by rounds of
   UX audits: correctness fixes, readability, provenance and calibration, heatmaps, motion (GSAP, Lenis, a WebGL
   haze), a live desk, FIFA-style player cards with photos, a club dossier for tactics, ratings on the pitch, a
   broadcast replay and a waterfall for what decided each match.
7. **The line-up layer.** Goalkeepers, roles read from formations, best position adjusted for opponents, zone
   control from touch maps, partnerships, managers' shapes slot by slot, the weekly tactics report.
8. **Live.** A local poller and a live view that reuses the same in-play model.

---

## Honesty, limits and known gaps

- FotMob publishes no pass-by-pass data, so partnerships cannot count passes between two players, and backward and
  sideways passes cannot be separated. The site says so where it matters.
- Touch maps exist for most 2026/27 matches but only 142 of 2025/26.
- Roles are read from FotMob's line-up graphic, not tracking data; "best position" needs two roles with three starts.
- Partnership chemistry is noisy; pairs who were rarely apart are flagged as thin evidence.
- The site is a snapshot: it is only as fresh as the last export. The status line says when that was.
- No market prices for upcoming fixtures are shown until football-data.co.uk posts them.
- The site runs from a static export; live mode needs the local poller running.

---

## Future scope: other leagues and international football

The modelling is league-agnostic by construction, and the evidence is already in: the same code, tuned only on the
Premier League, forecasts LaLiga, Serie A, the Bundesliga and Ligue 1 within 2–3% of the betting market
(see [Headline results](#headline-results)). Databases for all four leagues, 2021/22 to now, are built by
`MATCHTEXT_LEAGUE=<league> python -m ingest.fotmob`.

**Bringing the other big leagues onto the site.** Everything that predicts the league winner, the relegation
places, the Golden Boot, the best defender or keeper (card ratings by role), team tactics, partnerships, managers'
habits and the "what decided it" model already runs per league. What remains is presentation and configuration:
a league switcher and per-league export folders (`web/data/<league>/`), club colours and facts per league,
league-specific rules (Bundesliga and Ligue 1 have 18 clubs and a relegation play-off, which the season simulator
needs to model), and per-league coverage checks, since xG and touch-map coverage vary by competition.

**Comparing across leagues.** The player model rates players within a league. A cross-league strength adjustment,
fitted on European competition results and on players who moved between leagues, would let the scouting tools work
across borders: "who in the Bundesliga plays most like this Premier League full-back, and how would he rate here?"
Look-alikes, DNA strands and role ratings would then become a recruitment tool, not just a description.

**European competitions.** The Champions League, Europa League and Conference League need a different simulator
(the league phase, then two-legged knockout ties with away goals rules as they apply, extra time and penalties),
fed by club ratings that are comparable across leagues. The match analysis, replay and live view work unchanged.

**International football.** National teams play rarely, change line-ups constantly and meet opponents of very
different strength, which is where a club-level model struggles and the player model shines: a national team's
strength can be built from its called-up players' club-based ratings, then calibrated with an Elo-style rating
of international results. That supports forecasts for qualifiers and friendlies, tournament simulations for the
World Cup, the Euros, the Copa América and AFCON (group stages, third-place rules, knockout brackets), and the
same match pages, replay and live view for international matches.

**More besides.** Women's leagues (FotMob covers the WSL, Liga F, NWSL and others; the pipeline is the same);
scheduled exports through a CI job, with live mode run from a small always-on machine; event-level and tracking
data where available, which would unlock genuine pass networks and pressing maps; a public, verifiable track record
per league from the pre-registered log.

---

## Credits and licences

- Match data from [FotMob](https://www.fotmob.com); closing odds from [football-data.co.uk](https://www.football-data.co.uk).
  This project is not affiliated with FotMob, the Premier League or any club. Player photos are FotMob's images,
  saved by `python -m ingest.photos` and used here for a non-commercial portfolio; they remain the property of their
  owners and will be removed on request. Cards fall back to a silhouette if a photo is missing.
- Fonts: Barlow, Barlow Condensed and JetBrains Mono (SIL Open Font License), self-hosted.
- Motion: [GSAP](https://gsap.com) (with ScrollTrigger, Flip and SplitText, under GSAP's standard no-charge licence)
  and [Lenis](https://lenis.darkroom.engineering) (MIT), vendored in `web/vendor/`.
- Everything else in this repository was written for the project.
