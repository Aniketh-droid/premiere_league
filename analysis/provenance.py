"""Provenance and calibration: where every number on the site comes from, and whether the
forecasts mean what they say.

  match_checks(conn, match)  - reconcile one match's events: goals against the score, scorers on
                               the pitch when they scored, substitutions that make sense.
  calibration(records)       - reliability of the backtest forecasts (model, market, naive):
                               predicted probability against observed frequency, Brier and RPS
                               by season and by how confident the forecast was.
  provenance(conn, ...)      - sources, fetch times, coverage per season, the event checks and the
                               scope of each headline figure, for the data desk.
"""
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

from ingest.constants import RAW_DIR, SEASONS


# ------------------------------------------------------------------ event checks

def match_checks(conn, m):
    """Plain-language problems with one finished match's event record ([] when it reconciles)."""
    mid, h, a = m["match_id"], m["home_team_id"], m["away_team_id"]
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall()) if not hasattr(match_checks, "_n") else match_checks._n
    match_checks._n = names
    out = []
    goals = conn.execute("SELECT team_id, minute, added_time, scorer_id, is_own_goal FROM goals WHERE match_id = ? ORDER BY minute, added_time", (mid,)).fetchall()
    for t, want in ((h, m["home_goals_ft"]), (a, m["away_goals_ft"])):
        got = sum(1 for g in goals if g[0] == t)
        if want is not None and got != want:
            out.append(f"{got} goal events recorded for a side that scored {want}.")
    lineups = conn.execute("SELECT team_id, player_id, starter FROM match_lineups WHERE match_id = ?", (mid,)).fetchall()
    if not lineups:
        return out + ["No line-ups recorded."]
    on = {t: {p for tt, p, s in lineups if tt == t and s} for t in (h, a)}
    subs = conn.execute("SELECT team_id, minute, player_out_id, player_in_id FROM substitutions WHERE match_id = ? ORDER BY minute", (mid,)).fetchall()
    events = [("sub", s[1], s) for s in subs] + [("goal", (g[1] or 0) + 0.5, g) for g in goals]
    off_at = {}                                           # substitutions carry no added time, so a same-minute order is unknowable
    for kind, minute, e in sorted(events, key=lambda x: x[1]):
        if kind == "sub":
            t, _, out_id, in_id = e
            if t not in on:
                continue
            if out_id and out_id not in on[t]:
                out.append(f"{names.get(out_id, 'A player')} is substituted off at {e[1]}' without being on the pitch.")
            if in_id and in_id in on[t]:
                out.append(f"{names.get(in_id, 'A player')} comes on at {e[1]}' while already on the pitch.")
            on[t].discard(out_id)
            off_at[out_id] = e[1]
            if in_id:
                on[t].add(in_id)
        else:
            t, gmin, _, scorer, own = e
            if own or not scorer:
                continue
            side = t
            if scorer not in on.get(side, set()) and off_at.get(scorer) != gmin:
                out.append(f"{names.get(scorer, 'The scorer')} is credited with a goal at {gmin}' but is not on the pitch then in the line-up record.")
    return out


# ------------------------------------------------------------------ calibration

BINS = np.linspace(0, 1, 11)


def _reliability(pairs):
    """pairs: [(predicted, happened)] -> per-bin mean prediction, observed rate, count."""
    out = []
    P = np.array([p for p, _ in pairs]); Y = np.array([y for _, y in pairs], dtype=float)
    for lo, hi in zip(BINS[:-1], BINS[1:]):
        sel = (P >= lo) & (P < hi if hi < 1 else P <= hi)
        n = int(sel.sum())
        if n:
            out.append({"lo": round(float(lo), 1), "hi": round(float(hi), 1), "pred": round(float(P[sel].mean()), 3), "obs": round(float(Y[sel].mean()), 3), "n": n})
    return out


def _brier(p, o):
    y = np.zeros(3); y[o] = 1
    return float(((np.array(p) - y) ** 2).sum())


def _rps(p, o):
    y = np.zeros(3); y[o] = 1
    return float(((np.cumsum(p) - np.cumsum(y))[:2] ** 2).sum() / 2)


def calibration(records_by_season):
    """records: {season: [(model_p, outcome, market_p|None, naive_p)]}."""
    model_pairs, market_pairs = [], []
    seasons = {}
    bands = defaultdict(lambda: {"n": 0, "model": 0.0, "market": 0.0, "hit": 0})
    for season, recs in records_by_season.items():
        acc = {"n": len(recs), "model_brier": 0.0, "naive_brier": 0.0, "market_brier": 0.0, "n_market": 0}
        for p, o, mk, nv in recs:
            for k in range(3):
                model_pairs.append((p[k], o == k))
                if mk:
                    market_pairs.append((mk[k], o == k))
            acc["model_brier"] += _brier(p, o); acc["naive_brier"] += _brier(nv, o)
            if mk:
                acc["market_brier"] += _brier(mk, o); acc["n_market"] += 1
                top = max(p)
                band = "under 40%" if top < 0.4 else "40–50%" if top < 0.5 else "50–60%" if top < 0.6 else "60–70%" if top < 0.7 else "70% or more"
                b = bands[band]
                b["n"] += 1; b["model"] += _rps(p, o); b["market"] += _rps(mk, o); b["hit"] += int(int(np.argmax(p)) == o)
        n = max(1, acc["n"])
        seasons[season] = {"n": acc["n"], "model_brier": round(acc["model_brier"] / n, 4), "naive_brier": round(acc["naive_brier"] / n, 4),
                           "market_brier": round(acc["market_brier"] / max(1, acc["n_market"]), 4) if acc["n_market"] else None}
    order = ["under 40%", "40–50%", "50–60%", "60–70%", "70% or more"]
    return {
        "model": _reliability(model_pairs), "market": _reliability(market_pairs),
        "seasons": seasons,
        "bands": [{"band": k, "n": bands[k]["n"], "model_rps": round(bands[k]["model"] / bands[k]["n"], 4), "market_rps": round(bands[k]["market"] / bands[k]["n"], 4),
                   "fav_won": round(bands[k]["hit"] / bands[k]["n"], 3)} for k in order if bands[k]["n"]],
    }


# ------------------------------------------------------------------ provenance

def _newest(path, pattern="**/*"):
    files = [f for f in Path(path).glob(pattern) if f.is_file()]
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(max(f.stat().st_mtime for f in files))) if files else None


def provenance(conn, checks, coverage_extra, scopes):
    per_season = {}
    for (season,) in conn.execute("SELECT DISTINCT season FROM matches ORDER BY season"):
        q = lambda sql: conn.execute(sql, (season,)).fetchone()[0]
        per_season[season] = {
            "finished": q("SELECT COUNT(*) FROM matches WHERE season = ? AND status = 'finished'"),
            "scheduled": q("SELECT COUNT(*) FROM matches WHERE season = ? AND status != 'finished'"),
            "xg": q("SELECT COUNT(*) FROM matches WHERE season = ? AND status = 'finished' AND home_xg IS NOT NULL"),
            "shots": q("SELECT COUNT(DISTINCT s.match_id) FROM shots s JOIN matches m USING (match_id) WHERE m.season = ?"),
            "lineups": q("SELECT COUNT(DISTINCT l.match_id) FROM match_lineups l JOIN matches m USING (match_id) WHERE m.season = ?"),
            "team_stats": q("SELECT COUNT(DISTINCT t.match_id) FROM match_team_stats t JOIN matches m USING (match_id) WHERE m.season = ?"),
            "player_stats": q("SELECT COUNT(DISTINCT p.match_id) FROM match_player_stats p JOIN matches m USING (match_id) WHERE m.season = ?"),
            "shown": season in SEASONS,
        } | coverage_extra.get(season, {})
    last = conn.execute("SELECT MAX(date_utc) FROM matches WHERE status = 'finished'").fetchone()[0]
    flagged = {mid: c for mid, c in checks.items() if c}
    return {
        "built": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "data_through": last,
        "sources": [
            {"name": "FotMob", "use": "results, line-ups, events, shots with xG, team and player statistics, momentum, touch maps, team news",
             "how": "FotMob's public match and league endpoints, cached on disk; nothing is fetched by the site itself", "fetched": _newest(RAW_DIR / "fotmob")},
            {"name": "football-data.co.uk", "use": "closing odds for the backtest benchmark and pre-match prices when posted",
             "how": "season CSV files and the fixtures file", "fetched": _newest(RAW_DIR / "odds")},
            {"name": "Hand-entered", "use": "club facts (founded, nickname, ground) and kit colours", "how": "analysis/club_facts.py, labelled on the page", "fetched": None},
        ],
        "seasons": per_season,
        "checks": {"matches": len(checks), "flagged": len(flagged), "issues": sum(len(c) for c in flagged.values()), "examples": [
            {"match_id": mid, "issues": c} for mid, c in list(flagged.items())[:12]]},
        "scopes": scopes,
    }
