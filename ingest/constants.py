"""Plain-Python config. No config files, no env parsing beyond the API key."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Which league this process works on. The site is Premier League only; the other leagues
# exist to test that the model generalises. Each league gets its own database file, so no
# query anywhere can mix leagues:  MATCHTEXT_LEAGUE=laliga python -m backtest.walk_forward --all
LEAGUES = {
    "epl": {"fotmob_id": 47, "name": "Premier League", "odds_code": "E0", "db": "epl.db"},
    "laliga": {"fotmob_id": 87, "name": "LaLiga", "odds_code": "SP1", "db": "laliga.db"},
    "seriea": {"fotmob_id": 55, "name": "Serie A", "odds_code": "I1", "db": "seriea.db"},
    "bundesliga": {"fotmob_id": 54, "name": "Bundesliga", "odds_code": "D1", "db": "bundesliga.db"},
    "ligue1": {"fotmob_id": 53, "name": "Ligue 1", "odds_code": "F1", "db": "ligue1.db"},
}
LEAGUE = os.environ.get("MATCHTEXT_LEAGUE", "epl")
if LEAGUE not in LEAGUES:
    raise SystemExit(f"MATCHTEXT_LEAGUE={LEAGUE!r}: choose one of {', '.join(LEAGUES)}")
DB_PATH = ROOT / "data" / LEAGUES[LEAGUE]["db"]
RAW_DIR = ROOT / "data" / "raw"          # cached raw API responses (re-parse without re-paying credits)

LEAGUE_ID = LEAGUES[LEAGUE]["fotmob_id"]       # FotMob league id (47 = Premier League)
ODDS_CODE = LEAGUES[LEAGUE]["odds_code"]        # football-data.co.uk file code (E0 = Premier League)
CURRENT_SEASON = "2026/2027"
PREVIOUS_SEASON = "2025/2026"
SEASONS = [PREVIOUS_SEASON, CURRENT_SEASON]          # the seasons the site shows and analyses
# Older seasons pulled only to train and backtest the model: with two seasons alone the model
# starts 2025/26 knowing ~50 matches, and that was most of its gap to the betting market.
HISTORY_SEASONS = ["2021/2022", "2022/2023", "2023/2024", "2024/2025"]
ALL_SEASONS = HISTORY_SEASONS + SEASONS

# Primary source: FotMob's own public JSON API — free, no key. Unofficial, so it can change or
# start refusing requests without notice; Parse.bot is the paid fallback when it does.
FOTMOB_BASE_URL = "https://www.fotmob.com/api/data"
FOTMOB_SECONDS_BETWEEN_CALLS = 1.0       # be polite; no published limit
FOTMOB_FAILURES_BEFORE_FALLBACK = 3      # consecutive failures before a run switches to Parse.bot

# Fallback source: Parse.bot marketplace scraper (paid in credits).
PARSE_BASE_URL = "https://api.parse.bot/scraper/645b8e03-271d-4c85-97e7-35d5733a2d78"
PARSE_CREDITS_PER_RUN = 10               # default cap per ingest run; raise with --max-credits
PARSE_CREDITS_PER_MONTH = 200            # free tier; the ledger refuses calls past this
PARSE_LEDGER = RAW_DIR / "parse_ledger.jsonl"   # one line per paid call
try:
    from ingest.secrets import PARSE_API_KEY          # gitignored; env var wins if set
except ImportError:
    PARSE_API_KEY = None
PARSE_API_KEY = os.environ.get("PARSE_API_KEY", PARSE_API_KEY)

# Parse.bot free tier: 5 req/min -> one call every 12s. Raise if on a paid tier.
SECONDS_BETWEEN_CALLS = 12.5

FPL_BASE_URL = "https://fantasy.premierleague.com/api"
