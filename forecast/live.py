"""Live, pre-registered forecasts: predictions logged before kick-off, scored after.

A backtest can always be suspected of hindsight tuning; forecasts written down before
the match cannot. Every prediction is appended to data/forecasts/forecasts.jsonl with a
UTC timestamp, the model version, and a hash that chains it to the previous entry, so any
edit to past forecasts breaks the chain and `verify` reports it.

Two stages per match:
  early   up to FORECAST_DAYS before kick-off, with each club's usual starting XI
  lineup  once FotMob publishes the XIs (about an hour before kick-off): the same
          information the closing odds have, so this is the fair comparison with the market

    python -m forecast.live run      # refresh results, log due forecasts, score finished ones (the scheduled job)
    python -m forecast.live predict  # log forecasts only
    python -m forecast.live score    # score logged forecasts against results and the market
    python -m forecast.live verify   # check the hash chain and that every forecast predates kick-off
"""
import argparse
import datetime as dt
import hashlib
import json
import subprocess
import sys

import numpy as np

from backtest.market import ODDS_DIR, market_probs
from backtest.walk_forward import outcome_idx, rps
from ingest import db, sources
from ingest.constants import CURRENT_SEASON, ROOT
from models import lineup as L
from models import poisson_baseline as PB

DIR = ROOT / "data" / "forecasts"
LOG = DIR / "forecasts.jsonl"
RECORD = DIR / "track_record.json"
FORECAST_DAYS = 21             # log the early forecast once a match is this close (covers international breaks)
LINEUP_WINDOW_H = 2            # look for published XIs this many hours before kick-off
GENESIS = "0" * 64


def now():
    return dt.datetime.now(dt.timezone.utc)


def utc(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def model_version():
    """Hash of the model code and its settings: a forecast says exactly which model made it."""
    h = hashlib.sha256()
    for f in ("models/poisson_baseline.py", "models/lineup.py"):
        h.update((ROOT / f).read_bytes())
    return h.hexdigest()[:12]


def read_log():
    if not LOG.exists():
        return []
    return [json.loads(line) for line in LOG.read_text().splitlines() if line.strip()]


def _digest(rec):
    body = {k: v for k, v in rec.items() if k != "hash"}
    return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def append(rec):
    """Append one forecast, chained to the previous entry's hash."""
    log = read_log()
    rec["prev"] = log[-1]["hash"] if log else GENESIS
    rec["hash"] = _digest(rec)
    DIR.mkdir(parents=True, exist_ok=True)
    with LOG.open("a") as f:
        f.write(json.dumps(rec, separators=(",", ":")) + "\n")


def verify():
    problems, prev = [], GENESIS
    for i, rec in enumerate(read_log()):
        if rec.get("prev") != prev:
            problems.append(f"entry {i}: chain broken (prev hash mismatch)")
        if _digest(rec) != rec.get("hash"):
            problems.append(f"entry {i}: contents changed after logging")
        if utc(rec["made_at"]) >= utc(rec["kickoff"]):
            problems.append(f"entry {i}: made at {rec['made_at']}, not before kick-off {rec['kickoff']}")
        prev = rec.get("hash")
    return problems


# ---------------------------------------------------------------- predicting

def published_xis(match_id, home, away):
    """Starting XIs if FotMob has published them, else None. Never cached as final."""
    try:
        d = sources.fotmob("matchDetails", expect=("content",), refresh=True, matchId=match_id)
    except sources.SourceUnavailable:
        return None
    lu = d["content"].get("lineup") or {}
    xis = []
    for key in ("homeTeam", "awayTeam"):
        st = (lu.get(key) or {}).get("starters") or []
        xis.append([int(p["id"]) for p in st if p.get("id")])
    return xis if all(len(x) == 11 for x in xis) else None


def last_xi(conn, team_id):
    r = conn.execute("""SELECT l.match_id FROM match_lineups l JOIN matches m USING (match_id)
                         WHERE l.team_id = ? AND l.starter = 1 ORDER BY m.date_utc DESC LIMIT 1""", (team_id,)).fetchone()
    return [x[0] for x in conn.execute("SELECT player_id FROM match_lineups WHERE match_id = ? AND team_id = ? AND starter = 1",
                                       (r[0], team_id))] if r else []


def predict(conn):
    t = now()
    upcoming = [dict(r) for r in conn.execute(
        """SELECT match_id, season, round, date_utc, home_team_id, away_team_id FROM matches
            WHERE status = 'scheduled' AND season = ? ORDER BY date_utc""", (CURRENT_SEASON,))]
    due = [m for m in upcoming if t < utc(m["date_utc"]) <= t + dt.timedelta(days=FORECAST_DAYS)]
    logged = {(r["match_id"], r["stage"]) for r in read_log()}
    if not due:
        print("no fixtures in the next", FORECAST_DAYS, "days")
        return 0
    cutoff = t.strftime("%Y-%m-%dT%H:%M:%S")
    adj = L.ensemble_for(conn, cutoff)
    version, n = model_version(), 0
    for m in due:
        h, a, mid = m["home_team_id"], m["away_team_id"], m["match_id"]
        stages = []
        if (mid, "early") not in logged:
            stages.append(("early", last_xi(conn, h), last_xi(conn, a)))
        if (mid, "lineup") not in logged and utc(m["date_utc"]) - t <= dt.timedelta(hours=LINEUP_WINDOW_H):
            xis = published_xis(mid, h, a)
            if xis:
                stages.append(("lineup", xis[0], xis[1]))
        for stage, xh, xa in stages:
            mat = adj.score_matrix(h, a, xh, xa)
            ph, pd, pa = PB.outcome_probs(mat)
            lam, mu = adj.rates(h, a, xh, xa)
            append({"match_id": mid, "season": m["season"], "round": m["round"], "kickoff": m["date_utc"],
                    "home": h, "away": a, "stage": stage, "made_at": now().isoformat(timespec="seconds"),
                    "model": version, "probs": [round(ph, 4), round(pd, 4), round(pa, 4)],
                    "xg": [round(lam, 3), round(mu, 3)], "xi": [xh, xa] if stage == "lineup" else None})
            n += 1
    print(f"logged {n} forecasts ({len(due)} fixtures in the next {FORECAST_DAYS} days)")
    return n


# ---------------------------------------------------------------- scoring

def score(conn):
    log = read_log()
    if not log:
        print("no forecasts logged yet")
        return None
    results = {r["match_id"]: (r["home_goals_ft"], r["away_goals_ft"]) for r in conn.execute(
        "SELECT match_id, home_goals_ft, away_goals_ft FROM matches WHERE status = 'finished'")}
    seasons = sorted({r["season"] for r in log})
    odds = {}
    for s in seasons:                      # refresh the current season's closing odds once a day
        path = ODDS_DIR / f"E0_{s[2:4]}{s[7:9]}.csv"
        if path.exists() and dt.datetime.fromtimestamp(path.stat().st_mtime) < dt.datetime.now() - dt.timedelta(days=1):
            path.unlink()
        try:
            odds.update(market_probs(conn, s))
        except Exception as e:
            print(f"  no market odds for {s}: {e}")
    base = conn.execute("""SELECT AVG(home_goals_ft > away_goals_ft), AVG(home_goals_ft = away_goals_ft),
                                  AVG(home_goals_ft < away_goals_ft) FROM matches WHERE status = 'finished'""").fetchone()
    naive = np.array(base)

    out = {"since": min(r["made_at"] for r in log), "entries": len(log), "chain_ok": not verify(),
           "model": log[-1]["model"], "stages": {}, "recent": []}
    for stage in ("early", "lineup"):
        rows = [r for r in log if r["stage"] == stage and r["match_id"] in results]
        m_rps, n_rps, k_rps = [], [], []
        for r in rows:
            o = outcome_idx(*results[r["match_id"]])
            m_rps.append(rps(np.array(r["probs"]), o))
            n_rps.append(rps(naive, o))
            mk = odds.get((r["home"], r["away"]))
            k_rps.append(rps(mk, o) if mk is not None else None)
        paired = [(a, b) for a, b in zip(m_rps, k_rps) if b is not None]
        d = np.array([a - b for a, b in paired])
        out["stages"][stage] = {
            "logged": sum(1 for r in log if r["stage"] == stage), "scored": len(rows),
            "model_rps": round(float(np.mean(m_rps)), 4) if m_rps else None,
            "naive_rps": round(float(np.mean(n_rps)), 4) if n_rps else None,
            "market_rps": round(float(np.mean([b for _, b in paired])), 4) if paired else None,
            "vs_market": round(float(d.mean()), 4) if len(d) else None,
            "vs_market_ci": round(float(1.96 * d.std(ddof=1) / np.sqrt(len(d))), 4) if len(d) > 1 else None,
        }
    for r in sorted(log, key=lambda r: r["kickoff"], reverse=True):
        if r["stage"] == "early" or not any(x["match_id"] == r["match_id"] and x["stage"] == "lineup" for x in log):
            res = results.get(r["match_id"])
            out["recent"].append({"match_id": r["match_id"], "kickoff": r["kickoff"], "home": r["home"], "away": r["away"],
                                  "probs": r["probs"], "made_at": r["made_at"], "hash": r["hash"][:10],
                                  "result": list(res) if res else None})
        if len(out["recent"]) >= 12:
            break
    DIR.mkdir(parents=True, exist_ok=True)
    RECORD.write_text(json.dumps(out, indent=1))
    for stage, s in out["stages"].items():
        print(f"{stage:>7}: {s['scored']} scored of {s['logged']} logged | model RPS {s['model_rps']} "
              f"market {s['market_rps']} naive {s['naive_rps']}")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=("run", "predict", "score", "verify"))
    args = ap.parse_args()
    conn = db.connect()
    if args.command == "verify":
        problems = verify()
        print("\n".join(problems) if problems else f"ok: {len(read_log())} forecasts, chain intact, all made before kick-off")
        sys.exit(1 if problems else 0)
    if args.command == "run":
        # results and fixtures first (free FotMob calls; never spends Parse.bot credits unattended)
        subprocess.run([sys.executable, "-m", "ingest.fotmob", "--max-credits", "0"], cwd=ROOT, check=False)
        conn = db.connect()
    if args.command in ("run", "predict"):
        predict(conn)
    if args.command in ("run", "score"):
        score(conn)


if __name__ == "__main__":
    main()
