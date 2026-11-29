"""Insight generators for the match page: what the numbers say that a stats feed doesn't.

Everything here is derived from epl.db (and cached FotMob match details for stadiums),
computed at export time. Each generator returns plain dicts with the facts and a
ready-to-read sentence; the page only lays them out.

  score_facts       how likely the exact final score was, and where it ranked
  TeamNorms         each team's season baselines, for "season high / unusual for them"
  stat_insights     finishing vs xG, shot quality vs volume, sterile possession, keepers, season extremes
  player_insights   ratings against the player's own season average, finishing, creation, bench impact
  coach_profile     a manager's record, substitution habits and how his sides respond when behind
  formation_story   the shape against the league trend and the manager's record with it
  Context           grounds, attendance, travel, home/away form, referee profile, derbies, club facts
"""
import math
from collections import defaultdict
from statistics import mean, pstdev

import numpy as np

from analysis.club_facts import CLUBS, derby
from ingest import sources
from ingest.constants import SEASONS

SITE = "(" + ",".join(f"'{s}'" for s in SEASONS) + ")"   # page statistics use the site's seasons only


def _pts(gf, ga):
    return 3 if gf > ga else 1 if gf == ga else 0


def _rec(results):
    """results: list of (gf, ga) -> W-D-L record."""
    pts = [_pts(g, a) for g, a in results]
    if not pts:
        return None
    return {"n": len(pts), "w": pts.count(3), "d": pts.count(1), "l": pts.count(0), "ppg": round(mean(pts), 2)}


def _one(x, d=1):
    return f"{x:.{d}f}"


# ---------------------------------------------------------------- the final score

def score_facts(matrix, hg, ag):
    """Probability of the exact final score and its rank among all scores (1 = likeliest)."""
    m = np.asarray(matrix)
    if hg >= m.shape[0] or ag >= m.shape[1]:
        return {"p": 0.0, "rank": None}
    p = float(m[hg, ag])
    rank = int((m > p).sum()) + 1
    return {"p": round(p, 4), "rank": rank}


# ---------------------------------------------------------------- team baselines

NORM_KEYS = {"xg": "xG", "xga": "xG conceded", "shots": "shots", "possession_pct": "possession",
             "passes": "passes", "shots_on_target": "shots on target"}


class TeamNorms:
    def __init__(self, conn):
        rows = conn.execute("""
            SELECT s.match_id, s.team_id, m.season, m.date_utc, s.shots, s.shots_on_target, s.possession_pct, s.passes,
                   CASE WHEN s.team_id = m.home_team_id THEN m.home_xg ELSE m.away_xg END AS xg,
                   CASE WHEN s.team_id = m.home_team_id THEN m.away_xg ELSE m.home_xg END AS xga
              FROM match_team_stats s JOIN matches m USING (match_id) WHERE m.status = 'finished'""").fetchall()
        self.by = defaultdict(list)
        self.match = defaultdict(dict)            # match_id -> {team_id: row}, to find what opponents did
        for r in rows:
            self.by[(r["team_id"], r["season"])].append(dict(r))
            self.match[r["match_id"]][r["team_id"]] = dict(r)
        self.season_rows = defaultdict(list)
        for (t, s), v in self.by.items():
            self.season_rows[s] += v

    def opponent_shift(self, opp, season, key, kickoff):
        """How much more (or less) of `key` sides usually get against this opponent than against the
        league, from this season's games before kick-off. 0 until the opponent has five games."""
        seen = [o[key] for r in self.by.get((opp, season), []) if r["date_utc"] < kickoff
                for t, o in self.match[r["match_id"]].items() if t != opp and o[key] is not None]
        league = [r[key] for r in self.season_rows[season] if r["date_utc"] < kickoff and r[key] is not None]
        return mean(seen) - mean(league) if len(seen) >= 5 and league else 0.0

    def extremes(self, team_id, season, match_id, kickoff, opp=None):
        """Stats where this match is a high/low for the team so far this season, or far from what they
        usually do against an opponent like this one (their average, moved by what sides usually get
        against that opponent). Only matches before kick-off count, so a page never compares against the future."""
        rows = [r for r in self.by.get((team_id, season), []) if r["date_utc"] < kickoff or r["match_id"] == match_id]
        this = next((r for r in rows if r["match_id"] == match_id), None)
        if not this or len(rows) < 7:
            return []
        out = []
        for key, label in NORM_KEYS.items():
            vals = [r[key] for r in rows if r[key] is not None]
            v = this[key]
            if v is None or len(vals) < 5:
                continue
            others = [r[key] for r in rows if r["match_id"] != match_id and r[key] is not None]
            avg, sd = mean(others), pstdev(others) or 1e-9
            shift = self.opponent_shift(opp, season, key, kickoff) if opp else 0.0
            hi = v >= max(vals) and vals.count(v) == 1
            lo = v <= min(vals) and vals.count(v) == 1
            z = (v - avg - shift) / sd
            out.append({"key": key, "label": label, "value": v, "avg": round(avg, 2), "expected": round(avg + shift, 2),
                        "n": len(vals), "extreme": "high" if hi else "low" if lo else None, "z": round(z, 2)})
        return out


# ---------------------------------------------------------------- what stood out

def _val(e):
    v = e["value"]
    if e["key"] == "possession_pct":
        return f"{round(v)}%"
    return _one(v, 2) if e["key"] in ("xg", "xga") else str(round(v))


def _avg(e):
    if e["key"] == "possession_pct":
        return f"{round(e['avg'])}%"
    return _one(e["avg"], 2) if e["key"] in ("xg", "xga") else str(round(e["avg"]))


CLAIMS = {
    ("xg", "high"): "{c} created more than they usually do", ("xg", "low"): "{c} barely created anything",
    ("xga", "high"): "{c} were opened up far more than usual", ("xga", "low"): "{c} gave almost nothing away",
    ("shots", "high"): "{c} shot far more than usual", ("shots", "low"): "{c} hardly got a shot away",
    ("shots_on_target", "high"): "{c} kept the keeper busy", ("shots_on_target", "low"): "{c} rarely hit the target",
    ("possession_pct", "high"): "{c} had far more of the ball than usual", ("possession_pct", "low"): "{c} let the opponent have the ball",
    ("passes", "high"): "{c} passed far more than usual", ("passes", "low"): "{c} completed far fewer passes than usual",
}


def stat_insights(norms, match, stats, names, codes):
    """Up to five findings, strongest first. stats: {team_id: row incl. xg} for this match."""
    home, away = match["home_team_id"], match["away_team_id"]
    if home not in stats or away not in stats:
        return []
    goals = {home: match["home_goals_ft"], away: match["away_goals_ft"]}
    found = []

    def add(weight, team_id, title, text, figure=None, key=None, other=None, direction=None):
        found.append({"w": weight, "team_id": team_id, "title": title, "text": text, "figure": figure,
                      "key": key, "other": other, "dir": direction})

    for t, o in ((home, away), (away, home)):
        s, so = stats[t], stats[o]
        n, g, xg = names[t], goals[t], s.get("xg")
        # finishing against the chances
        if xg is not None:
            d = g - xg
            if d >= 1.0:
                add(abs(d) + 0.3, t, f"{codes[t]}'s finishing beat their chances",
                    f"{n} scored {g} from {_one(xg, 2)} xG, {_one(d)} more than their chances were worth. "
                    "Finishing that sharp is rarely repeatable: over a season, goals drift back towards xG.", f"+{_one(d)}")
            elif d <= -1.0:
                miss = s.get("big_chances_missed")
                ahead = g > goals[o]
                add(abs(d) + 0.3, t, f"{codes[t]} wasted their chances",
                    f"{n} scored {g} from {_one(xg, 2)} xG, {_one(-d)} fewer than their chances were worth"
                    + (f", missing {miss} of FotMob's big chance{'s' if miss != 1 else ''}" if miss else "") + ". "
                    + ("They won anyway, but the scoreline flattered the opponent." if ahead else "The result undersold the performance."), f"−{_one(-d)}")
        # volume without quality
        if s.get("shots") and so.get("shots") and xg is not None and so.get("xg") is not None:
            if s["shots"] - so["shots"] >= 5 and xg < so["xg"]:
                add(1.2, t, f"{codes[t]} had more shots but worse chances",
                    f"{n} out-shot {names[o]} {s['shots']}–{so['shots']} but created less: {_one(xg, 2)} xG "
                    f"({_one(xg / s['shots'], 2)} a shot) against {_one(so['xg'], 2)} ({_one(so['xg'] / so['shots'], 2)} a shot). "
                    "More attempts, each one a poorer chance.", f"{s['shots']}–{so['shots']}")
        # possession without penetration
        if (s.get("possession_pct") or 0) >= 58 and xg is not None and so.get("xg") is not None and xg < so["xg"]:
            add(1.1, t, f"{codes[t]} had the ball, not the chances",
                f"{n} kept {round(s['possession_pct'])}% of the ball yet made fewer chances ({_one(xg, 2)} xG to {_one(so['xg'], 2)}). "
                f"{names[o]} did more with less of it.", f"{round(s['possession_pct'])}%")
        # the keeper's afternoon (saves are made by t's keeper against o's shots)
        saves = s.get("saves")
        if saves and saves >= 5:
            conceded = goals[o]
            xga = so.get("xg") or 0
            heroic, leaky = conceded < xga - 0.5, conceded > xga + 0.5
            add(0.9 + saves / 10, t,
                f"{codes[t]}'s keeper kept them in it" if heroic else f"A rough day for {codes[t]}'s keeper" if leaky else f"{codes[t]}'s keeper was kept busy",
                f"{n}'s keeper made {saves} saves and let in {conceded} against {_one(xga, 2)} xG: "
                + ("fewer than the chances deserved, a keeper winning points." if heroic else
                   "more than the chances were worth." if leaky else "about what the chances were worth."), str(saves))
        # unusual for this team
        for e in norms.extremes(t, match["season"], match["match_id"], match["date_utc"], o):
            direction = e["extreme"] or ("high" if e["z"] > 0 else "low")
            claim = CLAIMS[(e["key"], direction)].format(c=codes[t])
            if e["extreme"]:
                add(1.25, t, claim,
                    f"{_val(e)} {e['label']}: {codes[t]}'s {'highest' if e['extreme'] == 'high' else 'lowest'} "
                    f"in their {e['n']} {match['season']} games so far (average {_avg(e)}).", _val(e), e["key"], o, direction)
            elif abs(e["z"]) >= 1.8:
                vs = abs(e["expected"] - e["avg"]) >= (0.15 if e["key"] in ("xg", "xga") else 2)
                add(abs(e["z"]) / 2, t, claim,
                    f"{_val(e)} {e['label']}, against an average of {_avg(e)} over their other {e['n'] - 1} {match['season']} games so far"
                    + (f", and about {_avg({**e, 'avg': e['expected']})} expected against {codes[o]}, given what sides usually get against them." if vs else "."),
                    _val(e), e["key"], o, direction)
    # one team's "gave nothing away" is the other's "created nothing": keep only the stronger of a mirrored pair
    mirror = {"xg": "xga", "xga": "xg", "shots_on_target": None}
    found.sort(key=lambda f: -f["w"])
    kept_keys = set()
    deduped = []
    for f in found:
        k = f.get("key")
        if k and (f.get("other"), mirror.get(k), f.get("dir")) in kept_keys:
            continue
        if k:
            kept_keys.add((f["team_id"], k, f.get("dir")))
        deduped.append(f)
    found = deduped
    seen, out = set(), []
    for f in found:
        if f["title"] in seen:
            continue
        seen.add(f["title"])
        out.append({k: v for k, v in f.items() if k in ("team_id", "title", "text", "figure")})
    return out[:5]


# ---------------------------------------------------------------- players

def player_insights(conn, match, rows, names):
    """Adds season baselines to each player row and returns (rows, insights)."""
    season, mid = match["season"], match["match_id"]
    ids = [r["player_id"] for r in rows]
    if not ids:
        return rows, []
    q = f"""SELECT s.player_id, AVG(s.rating) AS avg, COUNT(*) AS n, SUM(s.goals) AS g, SUM(s.xg) AS xg
              FROM match_player_stats s JOIN matches m USING (match_id)
             WHERE m.season = ? AND m.date_utc < ? AND s.minutes >= 30 AND s.rating IS NOT NULL
               AND s.player_id IN ({','.join('?' * len(ids))}) GROUP BY s.player_id"""
    base = {r["player_id"]: dict(r) for r in conn.execute(q, [season, match["date_utc"], *ids])}
    for r in rows:
        b = base.get(r["player_id"])
        r["avg_rating"] = round(b["avg"], 2) if b and b["n"] >= 3 else None
        r["apps"] = b["n"] if b else 0
        r["delta"] = round(r["rating"] - r["avg_rating"], 2) if r.get("rating") is not None and r["avg_rating"] is not None else None
        r["sub"] = (r.get("minutes") or 0) <= 45 and not r.get("started", False)

    subs_in = {s["player_in_id"] for s in conn.execute(
        "SELECT player_in_id FROM substitutions WHERE match_id = ?", (mid,))}
    out = []
    rated = [r for r in rows if r.get("rating") is not None]
    if rated:
        best = max(rated, key=lambda r: r["rating"])
        why = []
        if best.get("goals"):
            why.append(f"{best['goals']} goal{'s' if best['goals'] > 1 else ''}")
        if best.get("assists"):
            why.append(f"{best['assists']} assist{'s' if best['assists'] > 1 else ''}")
        if best.get("xa") and best["xa"] >= 0.3:
            why.append(f"{_one(best['xa'], 2)} xA of chances created")
        out.append({"kind": "best", "player_id": best["player_id"], "team_id": best["team_id"], "title": "Best on the pitch",
                    "text": f"{best['name']} ({best['rating']:.1f})" + (f": {', '.join(why)}." if why else ", without a goal or assist: the rating came from all-round play.")})
    ups = [r for r in rows if r["delta"] is not None and r["delta"] >= 0.8]
    if ups:
        u = max(ups, key=lambda r: r["delta"])
        out.append({"kind": "up", "player_id": u["player_id"], "team_id": u["team_id"], "title": "Far above his usual",
                    "text": f"{u['name']} rated {u['rating']:.1f}, against a {u['avg_rating']:.1f} average over his {u['apps']} earlier {season} games."})
    downs = [r for r in rows if r["delta"] is not None and r["delta"] <= -0.8]
    if downs:
        d = min(downs, key=lambda r: r["delta"])
        out.append({"kind": "down", "player_id": d["player_id"], "team_id": d["team_id"], "title": "An off day",
                    "text": f"{d['name']} rated {d['rating']:.1f}, well below his {d['avg_rating']:.1f} average from {d['apps']} earlier {season} games."})
    clin = [r for r in rows if r.get("goals") and r.get("xg") is not None and r["goals"] - r["xg"] >= 0.8]
    if clin:
        c = max(clin, key=lambda r: r["goals"] - r["xg"])
        out.append({"kind": "finish", "player_id": c["player_id"], "team_id": c["team_id"], "title": "Finishing",
                    "text": f"{c['name']} scored {c['goals']} from chances worth {_one(c['xg'], 2)} xG: goals out of half-chances."})
    wasted = [r for r in rows if not r.get("goals") and (r.get("xg") or 0) >= 0.6]
    if wasted:
        w = max(wasted, key=lambda r: r["xg"])
        out.append({"kind": "miss", "player_id": w["player_id"], "team_id": w["team_id"], "title": "Chances went begging",
                    "text": f"{w['name']} had {_one(w['xg'], 2)} xG of chances and didn't score."})
    creators = [r for r in rows if (r.get("xa") or 0) >= 0.4]
    if creators:
        c = max(creators, key=lambda r: r["xa"])
        out.append({"kind": "create", "player_id": c["player_id"], "team_id": c["team_id"], "title": "Chief creator",
                    "text": f"{c['name']} set up {_one(c['xa'], 2)} xA worth of chances" + (f" and {c['assists']} assist{'s' if c['assists'] > 1 else ''}." if c.get("assists") else ", none of them converted.")})
    bench = [r for r in rows if r["player_id"] in subs_in and (r.get("goals") or r.get("assists"))]
    for b in bench[:2]:
        did = [f"{b['goals']} goal{'s' if b['goals'] > 1 else ''}" if b.get("goals") else None,
               f"{b['assists']} assist{'s' if b['assists'] > 1 else ''}" if b.get("assists") else None]
        out.append({"kind": "bench", "player_id": b["player_id"], "team_id": b["team_id"], "title": "Off the bench",
                    "text": f"{b['name']} came on for the last {b['minutes']} minutes and added {' and '.join(x for x in did if x)}."})
    for r in rows:
        r["sub"] = r["player_id"] in subs_in
    return rows, out


# ---------------------------------------------------------------- managers

def _goals_by_match(conn):
    g = defaultdict(list)
    for r in conn.execute("SELECT match_id, team_id, minute, added_time, scorer_id, assist_id FROM goals"):
        g[r["match_id"]].append(dict(r))
    return g


class Coaches:
    def __init__(self, conn):
        self.conn = conn
        self.goals = _goals_by_match(conn)
        self.rows = [dict(r) for r in conn.execute(f"""
            SELECT mc.match_id, mc.team_id, mc.coach_id, m.date_utc, m.season, m.home_team_id,
                   m.home_goals_ft, m.away_goals_ft
              FROM match_coaches mc JOIN matches m USING (match_id) WHERE m.status = 'finished' AND m.season IN {SITE}
             ORDER BY m.date_utc""")]
        self.subs_in = defaultdict(set)
        self.first_sub = {}
        for r in conn.execute("SELECT match_id, team_id, minute, player_in_id FROM substitutions ORDER BY minute"):
            self.subs_in[(r["match_id"], r["team_id"])].add(r["player_in_id"])
            self.first_sub.setdefault((r["match_id"], r["team_id"]), r["minute"])

    def _score_at(self, match_id, team_id, minute):
        us = sum(1 for g in self.goals[match_id] if g["team_id"] == team_id and g["minute"] < minute)
        them = sum(1 for g in self.goals[match_id] if g["team_id"] != team_id and g["minute"] < minute)
        return us, them

    def profile(self, coach_id, team_id, before):
        """Everything up to (not including) kick-off at `before`, so a page never uses the future."""
        mine = [r for r in self.rows if r["coach_id"] == coach_id and r["date_utc"] < before]
        if not mine:
            return None
        res = []
        for r in mine:
            home = r["team_id"] == r["home_team_id"]
            res.append((r["home_goals_ft"], r["away_goals_ft"]) if home else (r["away_goals_ft"], r["home_goals_ft"]))
        here = [x for r, x in zip(mine, res) if r["team_id"] == team_id]
        # substitutes' goal involvements per match
        inv = 0
        for r in mine:
            ins = self.subs_in[(r["match_id"], r["team_id"])]
            inv += sum(1 for g in self.goals[r["match_id"]] if g["team_id"] == r["team_id"] and (g["scorer_id"] in ins or g["assist_id"] in ins))
        # when behind at the hour
        behind, behind_pts, ahead, ahead_pts = 0, 0, 0, 0
        first_when = defaultdict(list)
        for r, (gf, ga) in zip(mine, res):
            us, them = self._score_at(r["match_id"], r["team_id"], 60)
            if us < them:
                behind += 1
                behind_pts += _pts(gf, ga)
            elif us > them:
                ahead += 1
                ahead_pts += _pts(gf, ga)
            fs = self.first_sub.get((r["match_id"], r["team_id"]))
            if fs is not None:
                u, t = self._score_at(r["match_id"], r["team_id"], fs)
                first_when["trailing" if u < t else "leading" if u > t else "level"].append(fs)
        return {
            "record": _rec(res), "record_here": _rec(here),
            "sub_involvements": inv, "sub_involvements_per_match": round(inv / len(mine), 2),
            "behind_at_60": behind, "behind_at_60_pts": behind_pts,
            "ahead_at_60": ahead, "ahead_at_60_pts": ahead_pts,
            "first_sub_by_state": {k: round(mean(v)) for k, v in first_when.items() if len(v) >= 3},
        }

    def formation_record(self, coach_id, formation_rows, before):
        """The coach's record per formation, from his matches in the data before `before`."""
        mine = {(r["match_id"], r["team_id"]) for r in self.rows if r["coach_id"] == coach_id and r["date_utc"] < before}
        by = defaultdict(list)
        for f in formation_rows:
            if (f["match_id"], f["team_id"]) in mine:
                by[f["formation"]].append((f["gf"], f["ga"]))
        return sorted(({"formation": k, **_rec(v)} for k, v in by.items()), key=lambda r: -r["n"])


def formation_story(league, coaches, match, team_id, formation, coach):
    if not formation:
        return None
    rows = [r for r in league.formation_rows if r["date_utc"] < match["date_utc"]]
    season = match["season"]
    by_season = defaultdict(list)
    for r in rows:
        s = "2025/2026" if r["date_utc"] < "2026-07-01" else "2026/2027"
        by_season[s].append(r)
    prev = "2025/2026" if season == "2026/2027" else None

    def usage(s):
        rs = by_season.get(s, [])
        mine = [r for r in rs if r["formation"] == formation]
        return {"share": round(len(mine) / len(rs), 3) if len(rs) >= 20 else None, "n": len(mine), "of": len(rs),
                "record": _rec([(r["gf"], r["ga"]) for r in mine])}
    story = {"formation": formation, "league_now": usage(season), "league_prev": usage(prev) if prev else None}
    if coach:
        recs = coaches.formation_record(coach["id"], rows, match["date_utc"])
        story["coach_record"] = next((r for r in recs if r["formation"] == formation), None)
        story["coach_shapes"] = recs[:4]
        total = sum(r["n"] for r in recs)
        story["coach_share"] = round(story["coach_record"]["n"] / total, 2) if story["coach_record"] and total else 0
    return story


# ---------------------------------------------------------------- context: grounds, travel, referee, rivalries

def _km(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a["lat"], a["long"], b["lat"], b["long"]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


class Context:
    def __init__(self, conn):
        self.conn = conn
        self.grounds = {}
        for r in conn.execute(f"""SELECT home_team_id, match_id FROM matches WHERE status = 'finished'
                                  AND season IN {SITE} ORDER BY date_utc DESC"""):
            if r["home_team_id"] in self.grounds:
                continue
            d = sources.match_details(r["match_id"])
            st = ((d or {}).get("content", {}).get("matchFacts", {}).get("infoBox") or {}).get("Stadium")
            if st and st.get("lat") is not None:
                self.grounds[r["home_team_id"]] = {k: st.get(k) for k in ("name", "city", "lat", "long", "capacity")}
        self.results = [dict(r) for r in conn.execute(f"""
            SELECT match_id, season, date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft, referee
              FROM matches WHERE status = 'finished' AND season IN {SITE} ORDER BY date_utc""")]
        self.cards = defaultdict(lambda: [0, 0])
        for r in conn.execute("SELECT match_id, card_type FROM cards"):
            self.cards[r["match_id"]][0 if r["card_type"] == "yellow" else 1] += 1

    def for_match(self, match, names, table_before=None):
        home, away, season, date = match["home_team_id"], match["away_team_id"], match["season"], match["date_utc"]
        before = [r for r in self.results if r["date_utc"] < date]
        out = {"derby": derby(names[home], names[away]),
               "clubs": {str(t): {**CLUBS.get(names[t], {}), "ground": self.grounds.get(t)} for t in (home, away)}}
        gh, ga = self.grounds.get(home), self.grounds.get(away)
        if gh and ga:
            out["distance_km"] = round(_km(gh, ga))
        d = sources.match_details(match["match_id"]) if match.get("status") == "finished" else None
        ib = ((d or {}).get("content", {}).get("matchFacts", {}).get("infoBox") or {})
        att = ib.get("Attendance")
        cap = (ib.get("Stadium") or {}).get("capacity") or (gh or {}).get("capacity")
        if att and cap:
            out["attendance"] = {"n": att, "capacity": cap, "full": round(att / cap, 3)}
        st_now = ib.get("Stadium") or {}
        if st_now.get("name"):
            g = dict(out["clubs"][str(home)].get("ground") or {})
            g.update({k: st_now.get(k) for k in ("name", "city", "capacity") if st_now.get(k)})
            out["clubs"][str(home)]["ground"] = g

        def venue_rec(team, at_home):
            rs = [r for r in before if r["season"] == season and (r["home_team_id"] if at_home else r["away_team_id"]) == team]
            return _rec([(r["home_goals_ft"], r["away_goals_ft"]) if at_home else (r["away_goals_ft"], r["home_goals_ft"]) for r in rs])
        out["home_at_home"] = venue_rec(home, True)
        out["home_away"] = venue_rec(home, False)
        out["away_on_road"] = venue_rec(away, False)
        out["away_at_home"] = venue_rec(away, True)
        lg = [r for r in before if r["season"] == season]
        if len(lg) >= 10:
            out["league_home_win"] = round(sum(r["home_goals_ft"] > r["away_goals_ft"] for r in lg) / len(lg), 3)

        ref = match.get("referee")
        if ref:
            games = [r for r in before if r["referee"] == ref]
            if len(games) >= 3:
                y = mean(self.cards[r["match_id"]][0] for r in games)
                reds = sum(self.cards[r["match_id"]][1] for r in games)
                league_y = mean(self.cards[r["match_id"]][0] for r in before) if before else None
                hw = sum(r["home_goals_ft"] > r["away_goals_ft"] for r in games)
                out["referee"] = {"name": ref, "games": len(games), "yellows": round(y, 1), "reds": reds,
                                  "league_yellows": round(league_y, 1) if league_y else None,
                                  "home_wins": hw}
        h2h = [r for r in before if {r["home_team_id"], r["away_team_id"]} == {home, away}]
        out["h2h"] = [{"match_id": r["match_id"], "season": r["season"], "date": r["date_utc"], "home": r["home_team_id"],
                       "away": r["away_team_id"], "hg": r["home_goals_ft"], "ag": r["away_goals_ft"]} for r in reversed(h2h)]
        if table_before:
            pos = {r["team_id"]: i + 1 for i, r in enumerate(table_before)}
            if table_before and table_before[0].get("played"):
                out["positions"] = {str(home): pos.get(home), str(away): pos.get(away)}
        return out
