"""HTTP layer: FotMob direct (free, primary) and Parse.bot (paid, fallback).

Both cache every response under data/raw/, so re-running re-parses from disk.
  fotmob()  - www.fotmob.com/api/data/<route>, gzipped cache in data/raw/fotmob/.
              Raises SourceUnavailable on any failure; after a few consecutive failures
              it stops trying for the rest of the run so callers go straight to Parse.bot.
  parse()   - Parse.bot endpoint. Every paid call is appended to data/raw/parse_ledger.jsonl
              and checked against a per-run and a per-month credit cap before it is made.
"""
import datetime as dt
import gzip
import json
import re
import time

import requests

from ingest.constants import (
    FOTMOB_BASE_URL, FOTMOB_FAILURES_BEFORE_FALLBACK, FOTMOB_SECONDS_BETWEEN_CALLS,
    PARSE_API_KEY, PARSE_BASE_URL, PARSE_CREDITS_PER_MONTH, PARSE_CREDITS_PER_RUN, PARSE_LEDGER,
    RAW_DIR, SECONDS_BETWEEN_CALLS,
)

FOTMOB_DIR = RAW_DIR / "fotmob"
PARSE_CREDIT_COST = {"get_match_details": 3}    # everything else is 1

OFFLINE = False              # cache only: no network, no credits
FOTMOB_DISABLED = False      # --source parse
credits_budget = PARSE_CREDITS_PER_RUN
credits_spent = 0
fotmob_fetches = 0          # network requests made this run

_fotmob_failures = 0
_last_fotmob = _last_parse = 0.0


class SourceUnavailable(RuntimeError):
    pass


class CreditBudgetExceeded(SourceUnavailable):
    pass


class NotFound(SourceUnavailable):
    """FotMob answered, but has no such item (e.g. no heatmap for an old match). Not an outage."""


def _slug(params):
    slug = "_".join(f"{k}-{v}" for k, v in sorted(params.items()))
    return re.sub(r"[^A-Za-z0-9_.-]", "-", slug)


def _wait(last, gap):
    wait = gap - (time.monotonic() - last)
    if wait > 0:
        time.sleep(wait)


# ---------------------------------------------------------------- FotMob direct

def fotmob_cache_path(route, params):
    # routes can contain slashes (heatmap/match/<id>/heatmaps); URL-valued params are left out of the name
    params = {k: v for k, v in params.items() if not str(v).startswith("http")}
    return FOTMOB_DIR / f"{route.replace('/', '_')}__{_slug(params)}.json.gz"


def read_fotmob_cache(route, **params):
    path = fotmob_cache_path(route, params)
    try:
        with gzip.open(path, "rt", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, EOFError, ValueError):
        print(f"  corrupt cache {path.name} — discarded")
        path.unlink()
        return None


def _write_atomic(path, text, compress=False):
    """Write via a temp file + rename, so an interrupted run never leaves a half-written cache."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(gzip.compress(text.encode()) if compress else text.encode())
    tmp.replace(path)


def fotmob_available():
    return not (OFFLINE or FOTMOB_DISABLED or _fotmob_failures >= FOTMOB_FAILURES_BEFORE_FALLBACK)


def fotmob(route, *, expect, fresh_after=None, refresh=False, **params):
    """GET /api/data/<route>. `expect` = top-level keys a valid payload must have.
    `fresh_after`: a cache written before this (UTC datetime) is stale and re-fetched."""
    global _fotmob_failures, _last_fotmob, fotmob_fetches
    path = fotmob_cache_path(route, params)
    if path.exists() and not refresh:
        written = dt.datetime.fromtimestamp(path.stat().st_mtime, dt.timezone.utc)
        if fresh_after is None or written >= fresh_after or not fotmob_available():
            cached = read_fotmob_cache(route, **params)
            if cached is not None:
                return cached
    if not fotmob_available():
        raise SourceUnavailable(f"fotmob {route} {params}: direct source off for this run")

    for attempt in range(3):
        _wait(_last_fotmob, FOTMOB_SECONDS_BETWEEN_CALLS * (1 + 4 * attempt))
        try:
            resp = requests.get(f"{FOTMOB_BASE_URL}/{route}", params=params, timeout=30,
                                headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0"})
            _last_fotmob = time.monotonic()
            if resp.status_code == 429 or resp.status_code >= 500:
                problem = f"HTTP {resp.status_code}"
                continue                                    # transient: back off and retry
            if resp.status_code == 404:
                raise NotFound(f"fotmob {route}: not found")  # the source is fine; the item doesn't exist
            if resp.status_code != 200:
                problem = f"HTTP {resp.status_code}"
                break                                       # 403: retrying won't help
            payload = resp.json()
            missing = [k for k in expect if not isinstance(payload, dict) or k not in payload]
            if missing:
                problem = f"response missing {missing} (FotMob changed shape or blocked us)"
                break
        except (requests.RequestException, ValueError) as e:
            _last_fotmob = time.monotonic()
            problem = f"{type(e).__name__}: {e}"
            continue
        _fotmob_failures = 0
        fotmob_fetches += 1
        _write_atomic(path, json.dumps(payload), compress=True)
        return payload

    _fotmob_failures += 1
    if _fotmob_failures == FOTMOB_FAILURES_BEFORE_FALLBACK:
        print(f"  FotMob direct failed {_fotmob_failures}x in a row — using Parse.bot for the rest of this run")
    raise SourceUnavailable(f"fotmob {route} {params}: {problem}")


# ---------------------------------------------------------------- Parse.bot fallback

def parse_cache_path(endpoint, params):
    return RAW_DIR / f"{endpoint}__{_slug(params)}.json"


def read_parse_cache(endpoint, **params):
    path = parse_cache_path(endpoint, params)
    try:
        return json.loads(path.read_text())["data"]
    except FileNotFoundError:
        return None
    except (ValueError, KeyError):
        print(f"  corrupt cache {path.name} — discarded")
        path.unlink()
        return None


def credits_this_month():
    if not PARSE_LEDGER.exists():
        return 0
    month = dt.date.today().strftime("%Y-%m")
    return sum(e["credits"] for e in map(json.loads, PARSE_LEDGER.read_text().splitlines())
               if e["at"].startswith(month))


def parse(endpoint, refresh=False, retries=2, **params):
    """GET a Parse.bot FotMob endpoint's `data`, cached on disk, rate-limited, credit-capped."""
    global _last_parse, credits_spent
    if not refresh:
        cached = read_parse_cache(endpoint, **params)
        if cached is not None:
            return cached
    if OFFLINE:
        raise SourceUnavailable(f"parse {endpoint} {params}: offline and not cached")
    if not PARSE_API_KEY:
        raise SourceUnavailable(f"parse {endpoint} {params}: PARSE_API_KEY is not set")
    cost = PARSE_CREDIT_COST.get(endpoint, 1)
    if credits_spent + cost > credits_budget:
        raise CreditBudgetExceeded(f"parse {endpoint} {params}: would exceed this run's "
                                   f"{credits_budget}-credit cap (raise with --max-credits)")
    month = credits_this_month()
    if month + cost > PARSE_CREDITS_PER_MONTH:
        raise CreditBudgetExceeded(f"parse {endpoint} {params}: ledger shows {month} credits "
                                   f"used this month (cap {PARSE_CREDITS_PER_MONTH})")

    for attempt in range(retries + 1):
        _wait(_last_parse, SECONDS_BETWEEN_CALLS)
        try:
            resp = requests.get(f"{PARSE_BASE_URL}/{endpoint}", params=params,
                                headers={"X-API-Key": PARSE_API_KEY}, timeout=600)
        except requests.RequestException as e:
            _last_parse = time.monotonic()
            if attempt == retries:
                raise SourceUnavailable(f"parse {endpoint} {params}: {e}") from e
            continue
        _last_parse = time.monotonic()
        if resp.status_code < 500 or attempt == retries:
            break
        print(f"  parse {endpoint} {params}: HTTP {resp.status_code}, retrying")

    # A request that reached Parse.bot may have been billed even if it failed — record it.
    credits_spent += cost
    PARSE_LEDGER.parent.mkdir(parents=True, exist_ok=True)
    with PARSE_LEDGER.open("a") as f:
        f.write(json.dumps({"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                            "endpoint": endpoint, "params": params, "credits": cost,
                            "status": resp.status_code}) + "\n")
    if resp.status_code != 200:
        raise SourceUnavailable(f"parse {endpoint} {params}: HTTP {resp.status_code}")
    body = resp.json()
    if body.get("status") != "success":
        raise SourceUnavailable(f"parse {endpoint} {params}: {str(body)[:200]}")
    _write_atomic(parse_cache_path(endpoint, params), json.dumps(body))
    print(f"  parse.bot: fetched {endpoint} {params} ({cost} credit{'s' * (cost > 1)})")
    return body["data"]


def heatmap(match_id):
    """Cached per-player touch maps for a match ({player_id: [(x, y), ...]} in metres on 105x68), else None."""
    d = read_fotmob_cache(f"heatmap/match/{match_id}/heatmaps")
    if not d:
        return None
    # FotMob keys heatmaps by the player's Opta id, not its own player id: translate through the
    # match details, which carry both. Without that, ids only collide by accident.
    det = match_details(match_id)
    opta = {}
    for fid, p in ((det or {}).get("content", {}).get("playerStats") or {}).items():
        if p.get("optaId"):
            opta[int(p["optaId"])] = int(fid)
    out = {}
    for key, svg in (d.get("players") or {}).items():
        pid = opta.get(int(key.lstrip("p")))
        if pid is None:
            continue
        pts = re.findall(r'cx="([\d.]+)" cy="([\d.]+)"', svg)
        out[pid] = [(float(x), float(y)) for x, y in pts]
    return out


def match_details(match_id):
    """Cached FotMob match-details payload from either source (identical shape), else None."""
    d = read_fotmob_cache("matchDetails", matchId=match_id)
    return d if d is not None else read_parse_cache("get_match_details", match_id=match_id)
