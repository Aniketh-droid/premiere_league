"""The betting market as a benchmark: Pinnacle closing odds, margin removed.

Pinnacle's closing line is the sharpest public forecast of a football match, so it is the
number a model has to be compared with, not just a naive base rate. Odds come from
football-data.co.uk (free CSVs, one per season), cached under data/raw/odds/.

    market_probs(conn, season) -> {(home_id, away_id): np.array([home, draw, away])}
"""
import csv
import datetime as dt
import difflib
import io
import unicodedata

import numpy as np
import requests

from ingest.constants import ODDS_CODE, RAW_DIR

ODDS_DIR = RAW_DIR / "odds"
URL = "https://www.football-data.co.uk/mmz4281/{code}/{league}.csv"

# football-data.co.uk club names -> FotMob names (anything else matches exactly or by prefix)
NAMES = {
    "Bournemouth": "AFC Bournemouth", "Brighton": "Brighton & Hove Albion", "Coventry": "Coventry City",
    "Hull": "Hull City", "Ipswich": "Ipswich Town", "Leeds": "Leeds United", "Leicester": "Leicester City",
    "Luton": "Luton Town", "Man City": "Manchester City", "Man United": "Manchester United",
    "Newcastle": "Newcastle United", "Norwich": "Norwich City", "Nott'm Forest": "Nottingham Forest",
    "Sheffield United": "Sheffield United", "Tottenham": "Tottenham Hotspur", "West Ham": "West Ham United",
    "Wolves": "Wolverhampton Wanderers",
    "Ath Bilbao": "Athletic Club",   # the only club name across five leagues the fuzzy match misses
}


def _code(season):
    """'2025/2026' -> '2526'."""
    return season[2:4] + season[7:9]


def _csv(season):
    path = ODDS_DIR / f"{ODDS_CODE}_{_code(season)}.csv"
    if not path.exists():
        resp = requests.get(URL.format(code=_code(season), league=ODDS_CODE), timeout=30)
        resp.raise_for_status()
        ODDS_DIR.mkdir(parents=True, exist_ok=True)
        path.write_bytes(resp.content)
    return list(csv.DictReader(io.StringIO(path.read_text(encoding="utf-8-sig"))))


def _norm(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    for junk in (" fc", "fc ", " cf", "cf ", " afc", "ac ", " ac", "as ", "ss ", "ssc ", "1. ", " 04", "vfb ", "vfl ", "tsg ", "sv ", "rc ", "ogc ", "us "):
        s = s.replace(junk, " ")
    return " ".join(s.replace("'", "").split())


def _fd_date(s):
    fmt = "%d/%m/%Y" if len(s.split("/")[-1]) == 4 else "%d/%m/%y"
    return dt.datetime.strptime(s, fmt).date()


def market_probs(conn, season):
    """Closing probabilities per (home_id, away_id). Bookmaker club names are matched to FotMob's
    by fixture: on the same date (± a day), the pairing whose two names are most alike."""
    ours = [dict(r) for r in conn.execute(
        """SELECT m.date_utc, m.home_team_id AS h, m.away_team_id AS a, th.name AS hn, ta.name AS an
             FROM matches m JOIN teams th ON th.team_id = m.home_team_id JOIN teams ta ON ta.team_id = m.away_team_id
            WHERE m.season = ?""", (season,))]
    by_day = {}
    for m in ours:
        by_day.setdefault(dt.date.fromisoformat(m["date_utc"][:10]), []).append(m)

    def sim(fd, name):
        a, b = _norm(NAMES.get(fd, fd)), _norm(name)
        return max(difflib.SequenceMatcher(None, a, b).ratio(), 0.9 if a and (a in b or b in a) else 0)

    out = {}
    for r in _csv(season):
        odds = [r.get("PSCH"), r.get("PSCD"), r.get("PSCA")]            # Pinnacle closing
        if not all(odds):
            odds = [r.get("AvgCH"), r.get("AvgCD"), r.get("AvgCA")]     # market-average closing
        if not all(odds) or not r.get("Date"):
            continue
        day = _fd_date(r["Date"])
        cands = [m for k in (-1, 0, 1) for m in by_day.get(day + dt.timedelta(days=k), [])]
        if not cands:
            continue
        best = max(cands, key=lambda m: sim(r["HomeTeam"], m["hn"]) + sim(r["AwayTeam"], m["an"]))
        if sim(r["HomeTeam"], best["hn"]) < 0.5 or sim(r["AwayTeam"], best["an"]) < 0.5:
            continue
        inv = np.array([1 / float(o) for o in odds])
        out[(best["h"], best["a"])] = inv / inv.sum()          # proportional de-vig: strip the bookmaker's margin
    return out


FIXTURES_URL = "https://football-data.co.uk/fixtures.csv"


def upcoming_market(conn, season):
    """Current pre-match prices for fixtures not yet played, margin removed (market average,
    else Bet365). football-data.co.uk posts these a few days before each round; an empty dict
    just means no prices are up yet."""
    path = ODDS_DIR / "fixtures.csv"
    try:
        resp = requests.get(FIXTURES_URL, timeout=20, headers={"User-Agent": "Mozilla/5.0"})
        resp.raise_for_status()
        ODDS_DIR.mkdir(parents=True, exist_ok=True)
        path.write_bytes(resp.content)
    except requests.RequestException:
        if not path.exists():
            return {}
    rows = [r for r in csv.DictReader(io.StringIO(path.read_text(encoding="utf-8-sig"))) if r.get("Div") == ODDS_CODE]
    ours = [dict(r) for r in conn.execute(
        """SELECT m.date_utc, m.home_team_id AS h, m.away_team_id AS a, th.name AS hn, ta.name AS an
             FROM matches m JOIN teams th ON th.team_id = m.home_team_id JOIN teams ta ON ta.team_id = m.away_team_id
            WHERE m.season = ? AND m.status != 'finished'""", (season,))]
    by_day = {}
    for m in ours:
        by_day.setdefault(dt.date.fromisoformat(m["date_utc"][:10]), []).append(m)

    def sim(fd, name):
        a, b = _norm(NAMES.get(fd, fd)), _norm(name)
        return max(difflib.SequenceMatcher(None, a, b).ratio(), 0.9 if a and (a in b or b in a) else 0)

    out = {}
    for r in rows:
        odds = [r.get("AvgH"), r.get("AvgD"), r.get("AvgA")]
        if not all(odds):
            odds = [r.get("B365H"), r.get("B365D"), r.get("B365A")]
        if not all(odds) or not r.get("Date"):
            continue
        day = _fd_date(r["Date"])
        cands = [m for k in (-1, 0, 1) for m in by_day.get(day + dt.timedelta(days=k), [])]
        if not cands:
            continue
        best = max(cands, key=lambda m: sim(r["HomeTeam"], m["hn"]) + sim(r["AwayTeam"], m["an"]))
        if sim(r["HomeTeam"], best["hn"]) < 0.5 or sim(r["AwayTeam"], best["an"]) < 0.5:
            continue
        inv = np.array([1 / float(o) for o in odds])
        out[(best["h"], best["a"])] = {"probs": [round(float(x), 3) for x in inv / inv.sum()],
                                       "odds": [float(o) for o in odds], "margin": round(float(inv.sum() - 1), 3)}
    return out
