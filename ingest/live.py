"""Live matches: poll FotMob's free match feed while a game is on and write what the site shows.

The site still never calls an API. This job runs on your machine during matches, fetches each
live match about every 45 seconds from FotMob directly (never Parse.bot, so no credits), and
writes static files the pages poll:

    web/data/live.json            which matches are live, with score, minute and win chances
    web/data/live/<page>.json     everything one match page shows in its live view

Live payloads are kept out of the permanent FotMob cache, so a half-finished match is never
mistaken for a finished one by the next ingest.

What a live page gets, each refresh:
  * status: minute (with stoppage), half-time, full time, a pending VAR check
  * score and every event: goals (with assists, penalties, own goals), cards, substitutions
  * win chances now and minute by minute since kick-off, from the pre-match forecast's expected
    goals, the score, the time left and any red cards (the same in-play model as the replay)
  * what the next goal is worth to each side
  * xG and xG on target so far, every shot, FotMob's momentum minute by minute
  * team stats for the whole match and each half
  * every player: live rating, minutes, touches, xG, xA, shots, chances, passes into the final
    third, defensive actions, duels, distance and top speed
  * player impact: each player's share of his side's threat (xG + xA), ball (touches), progression
    (passes into the final third, line-breaking passes, dribbles) and defending, blended into one
    share of his side's game, and his side's momentum while he has been on the pitch
  * a few sentences on the state of the game

    python -m ingest.live                      # watch: poll every live or about-to-start match until none is left
    python -m ingest.live --once               # one refresh of whatever is live now
    python -m ingest.live --demo 542 --speed 20  # replay a finished match as if live (20 match minutes a minute)
    python -m ingest.live --clear              # remove live files
"""
import argparse
import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path

import requests

from analysis.match_report import win_prob_curve
from ingest import sources
from ingest.constants import FOTMOB_BASE_URL

WEB = Path(__file__).resolve().parents[1] / "web" / "data"
LIVE_DIR = WEB / "live"
POLL_SECONDS = 45
WINDOW_BEFORE = dt.timedelta(minutes=10)     # start watching a match this long before kick-off
WINDOW_AFTER = dt.timedelta(hours=2, minutes=30)

TEAM_STATS = [  # (FotMob title, our key, label)
    ("Ball possession", "possession", "Possession"), ("Expected goals (xG)", "xg", "xG"), ("xG on target (xGOT)", "xgot", "xG on target"),
    ("Total shots", "shots", "Shots"), ("Shots on target", "on_target", "On target"), ("Big chances", "big", "Big chances"),
    ("Touches in opposition box", "box", "Touches in the box"), ("Accurate passes", "passes", "Accurate passes"),
    ("Corners", "corners", "Corners"), ("Tackles", "tackles", "Tackles"), ("Interceptions", "interceptions", "Interceptions"),
    ("Duels won", "duels", "Duels won"), ("Fouls committed", "fouls", "Fouls"), ("Distance covered", "distance", "Distance covered"),
]
PLAYER_STATS = {  # our key: FotMob stat title
    "rating": "FotMob rating", "minutes": "Minutes played", "touches": "Touches", "xg": "Expected goals (xG)", "xa": "Expected assists (xA)",
    "shots": "Total shots", "chances": "Chances created", "final_third": "Passes into final third", "line_breaking": "Line breaking passes",
    "dribbles": "Successful dribbles", "passes": "Accurate passes", "tackles": "Tackles", "interceptions": "Interceptions",
    "recoveries": "Recoveries", "blocks": "Blocks", "clearances": "Clearances", "duels": "Duels won", "box_touches": "Touches in opposition box",
    "distance": "Distance covered", "top_speed": "Top speed", "saves": "Saves", "xgot_faced": "xGOT faced",
}
IMPACT_WEIGHTS = {"threat": 0.40, "ball": 0.25, "progression": 0.20, "defence": 0.15}


# ---------------------------------------------------------------- fetching

def fetch(match_id):
    """A fresh match-details payload straight from FotMob (free). Not written to the permanent cache."""
    r = requests.get(f"{FOTMOB_BASE_URL}/matchDetails", params={"matchId": match_id}, timeout=30,
                     headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0"})
    r.raise_for_status()
    d = r.json()
    if "content" not in d or "header" not in d:
        raise sources.SourceUnavailable("FotMob live payload missing content/header")
    return d


# ---------------------------------------------------------------- reading a payload

def _num(v):
    """A number from FotMob's mixed values: 12, "61%", "412 (85%)", "10.4 km"."""
    if isinstance(v, (int, float)):
        return v
    import re
    m = re.match(r"\s*(-?[\d.]+)", str(v or ""))
    return float(m.group(1)) if m else None


def _pstat(p, title):
    for g in p.get("stats") or []:
        s = (g.get("stats") or {}).get(title)
        if s and s.get("stat"):
            return s["stat"].get("value")
    return None


def _minute(d, demo_t=None):
    """(minute for the model, label like 67' or 45+2', phase)."""
    st = d["header"]["status"]
    if demo_t is not None:
        if demo_t >= 95:
            return 95, "FT", "finished"
        return demo_t, ("HT" if demo_t == 45 else f"{demo_t}'"), "live"
    if st.get("finished"):
        return 95, "FT", "finished"
    if not st.get("started"):
        return 0, "Not started", "pre"
    # FotMob wraps the minute in invisible direction marks ("23\u200e’\u200e"): keep only digits and "+"
    raw = (st.get("liveTime") or {}).get("short") or ""
    short = "".join(c for c in raw if c.isdigit() or c == "+") or raw.strip()
    if short.upper() in ("HT", "HALF-TIME", "PAUSE"):
        return 45, "HT", "halftime"
    try:
        base, _, extra = short.partition("+")
        t = int(base) + (int(extra) if extra else 0)
        return t, f"{short}'", "live"
    except ValueError:
        pass
    evs = [e.get("time") or 0 for e in d["content"]["matchFacts"]["events"]["events"]]
    t = max(evs, default=0)
    return t, f"{t}'", "live"


def build(d, page_meta, pre, demo_t=None):
    """The live payload for one match. `demo_t` slices a finished match to that minute."""
    g, c = d["general"], d["content"]
    home, away = int(g["homeTeam"]["id"]), int(g["awayTeam"]["id"])
    t, label, phase = _minute(d, demo_t)
    cut = (lambda m: m is not None and m <= demo_t) if demo_t is not None else (lambda m: True)
    frac = 1.0 if demo_t is None else min(1.0, demo_t / 95)

    # events
    events, goals, reds = [], [], []
    for e in c["matchFacts"]["events"]["events"]:
        tt = e.get("time")
        if not cut(tt):
            continue
        side = home if e.get("isHome") else away
        kind = e.get("type")
        added = e.get("overloadTime") or 0
        lab = f"{tt}+{added}'" if added else f"{tt}'"
        if kind == "Goal":
            scorer = (e.get("player") or {}).get("name")
            goals.append({"t": tt, "team_id": side})
            run = [sum(1 for x in goals if x["team_id"] == home), sum(1 for x in goals if x["team_id"] != home)]
            ev = {"kind": "goal", "t": tt, "label": lab, "team_id": side, "player": scorer, "player_id": (e.get("player") or {}).get("id"),
                  "assist": e.get("assistInput") or (e.get("assistStr") or "").replace("assist by ", "") or None, "own_goal": bool(e.get("ownGoal")),
                  "penalty": e.get("goalDescriptionKey") == "penalty" or bool(e.get("penalty")), "score": f"{run[0]}–{run[1]}"}
            events.append(ev)
        elif kind == "Card":
            col = (e.get("card") or "").lower()
            events.append({"kind": "red" if "red" in col else "yellow", "t": tt, "label": lab, "team_id": side, "player": (e.get("player") or {}).get("name"),
                           "reason": (e.get("cardReason") or {}).get("defaultText")})
            if "red" in col:
                reds.append({"t": tt, "team_id": side})
        elif kind == "Substitution":
            sw = e.get("swap") or [{}, {}]
            events.append({"kind": "sub", "t": tt, "label": lab, "team_id": side, "in": (sw[0] or {}).get("name"), "out": (sw[1] or {}).get("name"),
                           "in_id": _num((sw[0] or {}).get("id")), "out_id": _num((sw[1] or {}).get("id")), "injury": bool(e.get("injuredPlayerOut"))})
        elif kind == "AddedTime":
            events.append({"kind": "added", "t": tt, "label": lab, "minutes": e.get("minutesAddedInput")})
        elif kind == "Half":
            events.append({"kind": "half", "t": tt, "label": e.get("halfStrShort") or lab})
        elif kind == "VAR" or e.get("VAR"):
            v = e.get("VAR") or {}
            events.append({"kind": "var", "t": tt, "label": lab, "team_id": side, "decision": v.get("decision") or v.get("type")})
    hs = sum(1 for x in goals if x["team_id"] == home)
    as_ = len(goals) - hs
    if demo_t is None:
        hs, as_ = d["header"]["teams"][0].get("score", hs), d["header"]["teams"][1].get("score", as_)

    # in-play win chances, from the pre-match forecast's expected goals
    lam, mu = pre.get("xg") or (1.4, 1.15)
    curve, stakes = win_prob_curve(lam, mu, goals, reds, home)
    upto = min(t, len(curve) - 1)
    wp = curve[: upto + 1]
    now = curve[upto]

    # shots and momentum
    shots = []
    for s in (c.get("shotmap") or {}).get("shots") or []:
        if not cut(s.get("min")):
            continue
        shots.append({"t": s.get("min"), "label": f"{s.get('min')}'", "team_id": s.get("teamId"), "player": s.get("playerName"), "player_id": s.get("playerId"),
                      "xg": round(s.get("expectedGoals") or 0, 3), "xgot": round(s.get("expectedGoalsOnTarget") or 0, 3),
                      "outcome": "Goal" if s.get("eventType") == "Goal" else s.get("eventType"), "situation": s.get("situation"),
                      "x": s.get("x"), "y": s.get("y"), "on_target": bool(s.get("isOnTarget")), "blocked": bool(s.get("isBlocked"))})
    xg = [round(sum(s["xg"] for s in shots if s["team_id"] == tid), 2) for tid in (home, away)]
    xgot = [round(sum(s["xgot"] for s in shots if s["team_id"] == tid), 2) for tid in (home, away)]
    mo_raw = ((c.get("momentum") or {}).get("main") or {}).get("data") or []
    momentum = [[x["minute"], x["value"]] for x in mo_raw if x.get("value") is not None and cut(x.get("minute"))]

    # team stats by period (a demo scales whole-match counts to the minute; possession is a share and stays)
    stats = {}
    for period, P in ((c.get("stats") or {}).get("Periods") or {}).items():
        if demo_t is not None and period != "All":
            continue
        rows = []
        flat = {s["title"]: s for grp in (P or {}).get("stats") or [] for s in grp.get("stats") or [] if s.get("stats")}
        for title, key, lab in TEAM_STATS:
            s = flat.get(title)
            if not s:
                continue
            hv, av = (_num(x) for x in s["stats"][:2])
            if demo_t is not None and key not in ("possession",):
                hv, av = (None if v is None else (round(v * frac, 2) if key in ("xg", "xgot") else int(round(v * frac))) for v in (hv, av))
            if key == "distance":                 # FotMob sends metres
                hv, av = (None if v is None else round(v / 1000 if v > 300 else v, 1) for v in (hv, av))
            if key == "xg":
                hv, av = xg
            if key == "xgot":
                hv, av = xgot
            rows.append({"key": key, "label": lab, "h": hv, "a": av})
        stats[period] = rows

    # players, and how much of his side's game each is driving
    subs = [e for e in events if e["kind"] == "sub"]
    lineup = c.get("lineup") or {}
    pos_of, starters = {}, set()
    for side in ("homeTeam", "awayTeam"):
        for p in (lineup.get(side) or {}).get("starters") or []:
            starters.add(int(p["id"]))
            pos_of[int(p["id"])] = p.get("positionId")
    players = []
    for pid_s, p in (c.get("playerStats") or {}).items():
        pid, tid = int(pid_s), int(p.get("teamId"))
        row = {"id": pid, "name": p.get("name"), "team_id": tid, "gk": bool(p.get("isGoalkeeper"))}
        for k, title in PLAYER_STATS.items():
            v = _num(_pstat(p, title))
            if demo_t is not None and v is not None and k not in ("rating", "top_speed"):
                v = round(v * frac, 2)
            row[k] = v
        if row.get("distance") and row["distance"] > 300:
            row["distance"] = round(row["distance"] / 1000, 2)   # metres to km
        came_on = next((s for s in subs if s.get("in_id") == pid), None)
        went_off = next((s for s in subs if s.get("out_id") == pid), None)
        if pid not in starters and not came_on:
            continue
        on_from = came_on["t"] if came_on else 0
        on_to = went_off["t"] if went_off else t
        row.update({"starter": pid in starters, "on": not went_off, "on_from": on_from, "on_to": on_to})
        if demo_t is not None:
            row["minutes"] = max(0, on_to - on_from)
        sign = 1 if tid == home else -1
        seg = [v for m_, v in momentum if on_from <= m_ < on_to]
        row["momentum_on"] = round(sign * sum(seg) / len(seg), 1) if seg else None
        players.append(row)
    for tid in (home, away):
        mine = [p for p in players if p["team_id"] == tid]
        tot = {k: sum((p.get(f) or 0) for p in mine for f in fs) for k, fs in
               (("threat", ("xg", "xa")), ("ball", ("touches",)), ("progression", ("final_third", "line_breaking", "dribbles")),
                ("defence", ("tackles", "interceptions", "recoveries", "blocks", "clearances")))}
        for p in mine:
            share = {}
            for k, fs in (("threat", ("xg", "xa")), ("ball", ("touches",)), ("progression", ("final_third", "line_breaking", "dribbles")),
                          ("defence", ("tackles", "interceptions", "recoveries", "blocks", "clearances"))):
                share[k] = round(sum((p.get(f) or 0) for f in fs) / tot[k], 3) if tot[k] else 0
            p["impact"] = {**share, "total": round(sum(IMPACT_WEIGHTS[k] * share[k] for k in share), 3)}
    players.sort(key=lambda p: -p["impact"]["total"])

    payload = {"page": page_meta["page"], "id": page_meta["id"], "home": home, "away": away, "mode": "demo" if demo_t is not None else "live",
               "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
               "status": {"minute": t, "label": label, "phase": phase, "var": bool(d.get("hasPendingVAR")) and demo_t is None,
                          "red_cards": [sum(1 for r in reds if r["team_id"] == home), sum(1 for r in reds if r["team_id"] == away)]},
               "score": [hs, as_], "pre": {"probs": pre.get("probs"), "xg": [lam, mu]},
               "wp": wp, "now": now, "stakes": stakes[upto] if upto < len(stakes) else None,
               "events": sorted(events, key=lambda e: (e["t"] or 0)), "shots": shots, "xg": xg, "xgot": xgot, "momentum": momentum,
               "stats": stats, "players": players}
    payload["story"] = story(payload)
    return payload


_NAMES = {}


def _name(tid):
    if not _NAMES:
        try:
            _NAMES.update({int(t["id"]): t["short"] for t in json.loads((WEB / "index.json").read_text())["teams"].values()})
        except (FileNotFoundError, KeyError, AttributeError):
            pass
    return _NAMES.get(int(tid), "the side")


def story(L):
    """A few plain sentences on the state of the game."""
    h, a = L["home"], L["away"]
    out = []
    pre, now = L["pre"]["probs"], L["now"]
    if pre and L["status"]["minute"] > 0:
        k = max(range(3), key=lambda i: abs(now[i] - pre[i]))
        word = [f"{_name(h)} winning", "a draw", f"{_name(a)} winning"][k]
        if round(pre[k] * 100) != round(now[k] * 100):     # say nothing until something has actually moved
            out.append(f"The chance of {word} has moved from {round(pre[k] * 100)}% before kick-off to {round(now[k] * 100)}% now.")
    xs = L["xg"]
    if sum(xs) > 0.2:
        share = xs[0] / sum(xs)
        if abs(share - 0.5) < 0.05:
            out.append(f"Level on chances: {xs[0]:.2f} xG each way, near enough.")
        else:
            lead = h if share > 0.5 else a
            out.append(f"{_name(lead)} have had the better chances: {xs[0]:.2f} xG to {xs[1]:.2f}, {round(max(share, 1 - share) * 100)}% of the total.")
    for tid in (h, a):
        top = next((p for p in L["players"] if p["team_id"] == tid and p["minutes"]), None)
        if top and top["impact"]["total"] >= 0.14:
            lead = max(("threat", "ball", "progression", "defence"), key=lambda k: top["impact"][k])
            what = {"threat": "of their threat", "ball": "of their touches", "progression": "of their forward passing and dribbling", "defence": "of their defending"}[lead]
            out.append(f"{top['name']} is driving {round(top['impact']['total'] * 100)}% of {_name(tid)}'s game, including {round(top['impact'][lead] * 100)}% {what}.")
    subs = [p for p in L["players"] if not p["starter"] and p["momentum_on"] is not None and p["minutes"] and p["minutes"] >= 8]
    if subs:
        best = max(subs, key=lambda p: p["momentum_on"])
        if best["momentum_on"] > 10:
            out.append(f"Since {best['name']} came on at {best['on_from']}', his side's momentum has averaged {best['momentum_on']:+.0f}.")
    if L["stakes"] is not None and L["status"]["phase"] == "live":
        out.append(f"The next goal is worth {abs(L['stakes']):.2f} expected points of swing between the sides.")
    return out


# ---------------------------------------------------------------- the job

def _index():
    return json.loads((WEB / "index.json").read_text())


def _pre(page):
    try:
        p = json.loads((WEB / "matches" / f"{page}.json").read_text()).get("prediction") or {}
        return {"probs": [p.get("home"), p.get("draw"), p.get("away")], "xg": [p.get("xg_home"), p.get("xg_away")]} if p.get("xg_home") else {}
    except FileNotFoundError:
        return {}


def _write(payloads):
    LIVE_DIR.mkdir(parents=True, exist_ok=True)
    for L in payloads:
        tmp = LIVE_DIR / f"{L['page']}.json.tmp"
        tmp.write_text(json.dumps(L, separators=(",", ":")))
        tmp.replace(LIVE_DIR / f"{L['page']}.json")
    summary = {"updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
               "matches": [{"page": L["page"], "id": L["id"], "home": L["home"], "away": L["away"], "score": L["score"], "label": L["status"]["label"],
                            "phase": L["status"]["phase"], "now": L["now"], "mode": L["mode"], "var": L["status"]["var"]} for L in payloads]}
    tmp = WEB / "live.json.tmp"
    tmp.write_text(json.dumps(summary, separators=(",", ":")))
    tmp.replace(WEB / "live.json")


def due(index, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    out = []
    for m in index["matches"]:
        if m["status"] == "finished":
            continue
        ko = dt.datetime.fromisoformat(m["date"].replace("Z", "+00:00"))
        if ko - WINDOW_BEFORE <= now <= ko + WINDOW_AFTER:
            out.append(m)
    return out


def refresh(index):
    payloads = []
    for m in due(index):
        try:
            d = fetch(m["id"])
        except (requests.RequestException, sources.SourceUnavailable) as e:
            print(f"  {m['page']}: {e}")
            last = LIVE_DIR / f"{m['page']}.json"      # a dropped connection keeps the last picture up
            if last.exists():
                payloads.append(json.loads(last.read_text()))
            continue
        if not d["header"]["status"].get("started"):
            continue
        payloads.append(build(d, m, _pre(m["page"])))
        time.sleep(1.0)                              # be polite to FotMob
    _write(payloads)
    return payloads


def watch():
    index = _index()
    done = set()
    while True:
        payloads = refresh(index)
        live = [L for L in payloads if L["status"]["phase"] != "finished"]
        ended = {L["page"] for L in payloads if L["status"]["phase"] == "finished"} - done
        if ended:                                    # full time: pull the result into the site's data
            done |= ended
            print(f"full time in {sorted(ended)}: running the feed and export")
            # ponytail: blocking, so polling pauses ~8 min; run the export in its own process if that ever matters
            ok = all(subprocess.run([sys.executable, "-m", mod]).returncode == 0 for mod in ("ingest.fotmob", "web.export"))
            index = _index() if ok else index
        print(f"{dt.datetime.now():%H:%M:%S} {len(live)} live: " + ", ".join(f"{L['page']} {L['score'][0]}-{L['score'][1]} {L['status']['label']}" for L in payloads))
        if not due(index):
            soon = [m for m in index["matches"] if m["status"] != "finished"
                    and dt.timedelta(0) < dt.datetime.fromisoformat(m["date"].replace("Z", "+00:00")) - dt.datetime.now(dt.timezone.utc) < dt.timedelta(hours=3)]
            if not soon:
                print("nothing live and nothing kicking off in the next three hours: stopping")
                return
        time.sleep(POLL_SECONDS)


def demo(page, speed):
    """Replay a finished, cached match as if it were live: `speed` match minutes per real minute."""
    index = _index()
    m = next(x for x in index["matches"] if x["page"] == page)
    d = sources.match_details(m["id"])
    if not d:
        raise SystemExit(f"match {page} isn't in the cache")
    pre = _pre(page)
    if not pre:                                      # a played match's page keeps its pre-match forecast elsewhere
        rep = json.loads((WEB / "matches" / f"{page}.json").read_text())
        pm = rep.get("pre_match") or {}
        pre = {"probs": [pm.get("home"), pm.get("draw"), pm.get("away")], "xg": [pm.get("xg_home") or 1.4, pm.get("xg_away") or 1.15]}
    step = max(1.0, 60 / speed)
    for t in range(0, 96):
        L = build(d, m, pre, demo_t=t)
        _write([L])
        print(f"demo {page}: {L['status']['label']} {L['score'][0]}-{L['score'][1]}  {[round(x * 100) for x in L['now']]}", end="\r")
        if t < 95:
            time.sleep(step)
    print()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--demo", type=int, metavar="PAGE")
    ap.add_argument("--speed", type=float, default=20)
    ap.add_argument("--clear", action="store_true")
    a = ap.parse_args()
    if a.clear:
        for f in list(LIVE_DIR.glob("*.json")) + [WEB / "live.json"]:
            f.unlink(missing_ok=True)
        print("live files removed")
    elif a.demo:
        demo(a.demo, a.speed)
    elif a.once:
        refresh(_index())
    else:
        watch()
