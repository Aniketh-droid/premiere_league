"""Per-match analysis for the web page (architecture §5/§6 extended).

Everything here is computed from data already in epl.db (plus the cached
FotMob match-details responses for momentum/shots) — no API calls.

  - pre-match model odds, walk-forward (fit only on matches before kickoff)
  - in-game win probability from score, clock and red cards, and a
    "stakes" curve: how many expected points the next goal is worth
  - key moments (goals/red cards ranked by win-probability swing) and
    pressure spells (runs of minutes where the next goal is decisive)
  - substitution context (score, recent goals/cards, booked player, momentum)
    with an inferred reason and the measured aftermath
  - formation records (team, manager, league-wide, head-to-head shape)
  - stat meanings and league percentiles
"""
import bisect
from collections import defaultdict
from statistics import mean

import numpy as np
from scipy.stats import poisson

from ingest import sources
from ingest.constants import SEASONS

# The db also holds older seasons for training the model. Every page statistic (percentiles,
# formation and manager records, context) is scoped to the seasons the site shows.
SITE = "(" + ",".join(f"'{s}'" for s in SEASONS) + ")"
from models.poisson_baseline import DixonColes, load_finished, outcome_probs, derived_markets

MATCH_LEN = 95            # 90 + typical added time; remaining-time fraction is taken against this
RED_OWN, RED_OPP = 0.65, 1.25   # scoring-rate multipliers after a sending-off (approximate literature values)
LEAGUE_AVG = (1.55, 1.25)       # fallback home/away rates when no training data exists (2025/26 round 1)
PRIOR_MIN = 95                  # minutes of evidence the pre-match rate is worth against in-game xG (see validate_win_prob)
POS = {"Goalkeeper": "G", "Keeper": "G", "Defender": "D", "Midfielder": "M",
       "Attacker": "F", "Forward": "F"}
POS_RANK = {"G": 0, "D": 1, "M": 2, "F": 3}


# ---------------------------------------------------------------- clock helpers

def tmin(minute, added=None):
    """Event time on a single 0..95 axis: 45+2 stays at 45 (first-half stoppage), 90+4 -> 94."""
    if minute is None:
        return 0
    if minute <= 45 and added:
        return 45
    return minute + (added or 0) if minute >= 90 else minute


def label_min(minute, added=None):
    return f"{minute}+{added}'" if added else f"{minute}'"


# ---------------------------------------------------------------- pre-match model (walk-forward)

class PreMatch:
    """One Dixon-Coles fit per distinct kickoff day, trained only on earlier matches."""

    def __init__(self, conn):
        self.conn = conn
        self.cache = {}

    def model(self, date):
        """The production ensemble (club + player model) fitted on everything before that day."""
        from models.lineup import ensemble_for
        day = date[:10]
        if day not in self.cache:
            train = load_finished(self.conn, before=day)
            if len(train) >= 30:
                self.cache[day] = (ensemble_for(self.conn, day, DixonColes.fit(train, as_of=day)), len(train))
            else:
                self.cache[day] = (None, len(train))
        return self.cache[day]

    def for_match(self, date, home, away, match_id=None):
        """Pre-match forecast, using the XIs that actually started (known an hour before kick-off)."""
        model, n = self.model(date)
        if model is None:
            lam, mu = LEAGUE_AVG
            m = _matrix(lam, mu, rho=0.0)
        else:
            xh = model.xi(match_id, home) if match_id else None
            xa = model.xi(match_id, away) if match_id else None
            lam, mu = model.rates(home, away, xh, xa)
            m = model.score_matrix(home, away, xh, xa)
        return {"lam": lam, "mu": mu, "matrix": m, "trained_on": n}


def _matrix(lam, mu, rho=0.0, n=11):
    g = np.arange(n)
    m = np.outer(poisson.pmf(g, lam), poisson.pmf(g, mu))
    return m / m.sum()


# ---------------------------------------------------------------- in-game win probability

def _result_probs(h, a, lam_r, mu_r, n=11):
    """P(home win, draw, away win) given current score and remaining expected goals."""
    g = np.arange(n)
    ph, pa = poisson.pmf(g, lam_r), poisson.pmf(g, mu_r)
    diff = np.subtract.outer(g, g) + (h - a)      # final goal difference for each (i, j)
    joint = np.outer(ph, pa)
    return float(joint[diff > 0].sum()), float(joint[diff == 0].sum()), float(joint[diff < 0].sum())


def win_prob_curve(lam, mu, goals, reds, home_id, shots=None, prior=PRIOR_MIN):
    """Minute-by-minute [pH, pD, pA] plus stakes = xPts swing of the next goal (home view), from the
    pre-match rates, the score, the clock and red cards. The axis runs to 95, or further when
    stoppage-time events go past it.

    `shots` re-estimates each side's rate from the xG it has made so far (the pre-match rate worth
    `prior` minutes of evidence). It is kept only for validate_win_prob: on 2025/26-2026/27 it
    forecast the result worse than score-only at every minute and every prior tried, because the
    side that is behind makes the chances while the side ahead keeps the points. The site calls
    this without shots."""
    end = max([MATCH_LEN] + [e["t"] + 2 for e in goals + reds])
    xg_by = np.zeros((2, end + 2))                # xG made in each minute, home row 0, away row 1
    for s in shots or []:
        xg_by[0 if s["team_id"] == home_id else 1, min(s["t"], end)] += s["xg"] or 0
    xg_before = np.concatenate([np.zeros((2, 1)), np.cumsum(xg_by, axis=1)], axis=1)   # [:, t] = xG before minute t
    curve, stakes = [], []
    for t in range(end + 1):
        h = sum(1 for g in goals if g["t"] < t and g["team_id"] == home_id)
        a = sum(1 for g in goals if g["t"] < t and g["team_id"] != home_id)
        if shots is None:
            lh, la = lam, mu
        else:                                     # per-match rates, re-estimated from the chances so far
            lh = (lam * prior / end + xg_before[0, t]) / (prior + t) * end
            la = (mu * prior / end + xg_before[1, t]) / (prior + t) * end
        for r in reds:
            if r["t"] < t:
                if r["team_id"] == home_id:
                    lh, la = lh * RED_OWN, la * RED_OPP
                else:
                    lh, la = lh * RED_OPP, la * RED_OWN
        frac = max(end - t, 0.5) / end
        p = _result_probs(h, a, lh * frac, la * frac)
        up = _result_probs(h + 1, a, lh * frac, la * frac)
        down = _result_probs(h, a + 1, lh * frac, la * frac)
        curve.append([round(x, 4) for x in p])
        stakes.append(round((3 * up[0] + up[1]) - (3 * down[0] + down[1]), 3))
    return curve, stakes


def xpts(p, home=True):
    return 3 * p[0] + p[1] if home else 3 * p[2] + p[1]


def pressure_spells(stakes, min_len=4):
    """Runs of minutes where the next goal is worth >= 75% of the match's peak stakes."""
    peak = max(stakes)
    cut = 0.75 * peak
    spells, start = [], None
    for t, s in enumerate(stakes + [0]):
        if s >= cut and start is None:
            start = t
        elif s < cut and start is not None:
            if t - start >= min_len:
                spells.append({"from": start, "to": t - 1,
                               "peak": round(max(stakes[start:t]), 2)})
            start = None
    return spells, round(peak, 2)


# ---------------------------------------------------------------- deep data (optional cache)

def deep_data(match_id):
    d = sources.match_details(match_id)
    if d is None:
        return None
    d = d["content"]
    momentum = [[p["minute"], p["value"]] for p in (d.get("momentum") or {}).get("main", {}).get("data", [])]
    shots = [{
        "t": tmin(s["min"], s.get("minAdded")), "label": label_min(s["min"], s.get("minAdded")),
        "team_id": s["teamId"], "player": s.get("playerName"), "xg": round(s.get("expectedGoals") or 0, 3),
        "outcome": s.get("eventType"), "situation": s.get("situation"),
        "x": s.get("x"), "y": s.get("y"), "on_target": s.get("isOnTarget"), "blocked": s.get("isBlocked"),
    } for s in (d.get("shotmap") or {}).get("shots", [])]
    return {"momentum": momentum, "shots": shots}


# ---------------------------------------------------------------- league context

STAT_DEFS = [
    # The FotMob numbers worth a reader's time; the rest of the feed (fouls, tackles, corners, offsides,
    # aerials, raw pass counts) is left to FotMob itself.
    # key, label, higher_is_better, meaning template: {t}=team, {v}=value,
    # {rel}="higher than 81% of league performances" / "lower than 77% of ..."
    ("possession_pct", "Possession", None,
     "{t} had the ball {v}% of the time, {rel}. Possession is control, not chances: check xG before reading it as dominance."),
    ("xg", "Expected goals (xG)", True,
     "xG adds up each shot's chance of going in. {t}'s {v} is {rel}. Over a season, xG predicts future goals better than goals do."),
    ("shots", "Shots", True,
     "{t} shot {v} times, {rel}. Volume flatters teams that shoot from distance; pair it with xG per shot."),
    ("shots_on_target", "Shots on target", True,
     "{t} forced {v} saves or goals, {rel}. Only on-target shots can go in without a deflection."),
    ("big_chances", "Big chances (FotMob)", True,
     "FotMob's big chances: its analysts' call on chances a player should reasonably score, not an xG cut-off. {t} made {v}, {rel}."),
    ("pass_accuracy_pct", "Pass accuracy", True,
     "{v}% of {t}'s passes found a teammate, {rel}. High accuracy usually means short, safe passing; low accuracy often means a direct plan."),
    ("saves", "Saves", None,
     "{t}'s keeper made {v} saves, {rel}. Many saves means the keeper kept the score down."),
]


def rel_phrase(pct):
    if pct is None:
        return "with no league baseline"
    return f"higher than {pct}% of league performances" if pct >= 50 else f"lower than {100 - pct}% of league performances"


class League:
    """Distributions for percentiles, formation records, manager baselines."""

    def __init__(self, conn):
        self.conn = conn
        rows = conn.execute(f"""SELECT s.*, CASE WHEN s.team_id = m.home_team_id THEN m.home_xg ELSE m.away_xg END AS xg
                                 FROM match_team_stats s JOIN matches m USING (match_id) WHERE m.season IN {SITE}""").fetchall()
        self.dist = {k: sorted(r[k] for r in rows if r[k] is not None) for k, *_ in STAT_DEFS}
        from analysis import insights
        from analysis import preview
        self.norms = insights.TeamNorms(conn)
        self.team_names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())
        self.player_names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
        self.breaks = preview.break_calendar(conn)
        self.derby_factor = preview.derby_card_factor(conn, self.team_names)
        self.coaches = insights.Coaches(conn)
        self.context = insights.Context(conn)
        from analysis import explain
        self.explainers = explain.SeasonExplainers(conn)
        from analysis import players
        self.form = players.form_index(conn)        # as of the latest data: only upcoming previews use it
        self.first_sub_avg = conn.execute(f"""
            SELECT AVG(first) FROM (SELECT MIN(s.minute) AS first FROM substitutions s JOIN matches m USING (match_id)
                                     WHERE m.season IN {SITE} GROUP BY s.match_id, s.team_id)
        """).fetchone()[0]
        self._formations()

    def pct(self, key, v):
        d = self.dist.get(key) or []
        if v is None or not d:
            return None
        mid = (bisect.bisect_left(d, v) + bisect.bisect_right(d, v)) / 2   # mid-rank: ties land in the middle
        return round(100 * mid / len(d))

    def _formations(self):
        rows = self.conn.execute(f"""
            SELECT f.match_id, f.team_id, f.formation, o.formation AS opp_formation, m.date_utc,
                   CASE WHEN f.team_id = m.home_team_id THEN m.home_goals_ft ELSE m.away_goals_ft END AS gf,
                   CASE WHEN f.team_id = m.home_team_id THEN m.away_goals_ft ELSE m.home_goals_ft END AS ga,
                   CASE WHEN f.team_id = m.home_team_id THEN m.home_xg ELSE m.away_xg END AS xgf,
                   CASE WHEN f.team_id = m.home_team_id THEN m.away_xg ELSE m.home_xg END AS xga
              FROM match_formations f
              JOIN matches m USING (match_id)
              JOIN match_formations o ON o.match_id = f.match_id AND o.team_id != f.team_id
             WHERE m.status = 'finished' AND m.season IN {SITE}""").fetchall()
        self.formation_rows = [dict(r) for r in rows]

    @staticmethod
    def record(rows):
        if not rows:
            return None
        pts = [3 if r["gf"] > r["ga"] else 1 if r["gf"] == r["ga"] else 0 for r in rows]
        xgf = [r["xgf"] for r in rows if r["xgf"] is not None]
        xga = [r["xga"] for r in rows if r["xga"] is not None]
        return {"n": len(rows), "w": pts.count(3), "d": pts.count(1), "l": pts.count(0),
                "ppg": round(mean(pts), 2),
                "gf": round(mean(r["gf"] for r in rows), 2), "ga": round(mean(r["ga"] for r in rows), 2),
                "xgf": round(mean(xgf), 2) if xgf else None, "xga": round(mean(xga), 2) if xga else None}

    def formation_table(self):
        by = defaultdict(list)
        for r in self.formation_rows:
            by[r["formation"]].append(r)
        return sorted(({"formation": f, **self.record(rs)} for f, rs in by.items()),
                      key=lambda r: (-r["n"], -r["ppg"]))

    def team_formations(self, team_id, before=None):
        rows = [r for r in self.formation_rows if r["team_id"] == team_id and (before is None or r["date_utc"] < before)]
        by = defaultdict(list)
        for r in rows:
            by[r["formation"]].append(r)
        return sorted(({"formation": f, **self.record(rs)} for f, rs in by.items()), key=lambda r: -r["n"])

    def matchup(self, formation, opp_formation):
        return self.record([r for r in self.formation_rows
                            if r["formation"] == formation and r["opp_formation"] == opp_formation])


# ---------------------------------------------------------------- per-match report

def _players(conn, ids):
    if not ids:
        return {}
    q = f"SELECT player_id, name, position FROM players WHERE player_id IN ({','.join('?' * len(ids))})"
    return {r["player_id"]: {"id": r["player_id"], "name": r["name"], "pos": POS.get(r["position"] or "", "?")}
            for r in conn.execute(q, list(ids))}


def coach_for(conn, team_id, date):
    r = conn.execute("""SELECT c.coach_id, c.name FROM coach_tenures ct JOIN coaches c USING (coach_id)
                         WHERE ct.team_id = ? AND ct.start_date <= ? AND (ct.end_date IS NULL OR ct.end_date >= ?)
                         ORDER BY ct.start_date DESC LIMIT 1""", (team_id, date[:10], date[:10])).fetchone()
    return {"id": r["coach_id"], "name": r["name"]} if r else None


def stats_block(conn, league, match, names):
    rows = {r["team_id"]: dict(r) for r in conn.execute(
        "SELECT * FROM match_team_stats WHERE match_id = ?", (match["match_id"],))}
    home, away = match["home_team_id"], match["away_team_id"]
    if home not in rows:
        return []
    rows[home]["xg"], rows[away]["xg"] = match["home_xg"], match["away_xg"]
    out = []
    for key, label, better, text in STAT_DEFS:
        hv, av = rows[home].get(key), rows[away].get(key)
        if hv is None and av is None:
            continue
        # the side with the more notable value (further from the median) carries the explanation
        hp, ap = league.pct(key, hv), league.pct(key, av)
        lead_home = abs((hp or 50) - 50) >= abs((ap or 50) - 50)
        t, v, p = (names[home], hv, hp) if lead_home else (names[away], av, ap)
        out.append({"key": key, "label": label, "home": hv, "away": av, "home_pct": hp, "away_pct": ap,
                    "better": better,
                    "meaning": text.format(t=t, v=_fmt(v), rel=rel_phrase(p))})
    # derived: shot quality and finishing
    for side, tid in (("home", home), ("away", away)):
        r = rows[tid]
        r["_xg_per_shot"] = round(r["xg"] / r["shots"], 3) if r.get("shots") and r.get("xg") is not None else None
    hq, aq = rows[home]["_xg_per_shot"], rows[away]["_xg_per_shot"]
    if hq is not None and aq is not None:
        better_side = names[home] if hq >= aq else names[away]
        out.append({"key": "xg_per_shot", "label": "xG per shot", "home": hq, "away": aq, "home_pct": None,
                    "away_pct": None, "better": True,
                    "meaning": f"Average quality of each attempt. {better_side} took the better shots on average; "
                               f"0.10 is a typical Premier League chance, above 0.15 means shots from good positions."})
    return out


def _fmt(v):
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".") if v < 10 else f"{v:.0f}"
    return v


def match_shots(conn, match_id):
    """Every shot in the match on the 0..95 clock: [{t, team_id, xg}]."""
    return [{"t": tmin(r["minute"], r["added_time"]), "team_id": r["team_id"], "xg": r["xg"] or 0}
            for r in conn.execute("SELECT team_id, minute, added_time, xg FROM shots WHERE match_id = ?", (match_id,))]


def _goal_dist(xgs, n=11):
    """Exact distribution of goals from independent shots (each scores with its xG): P(0..n-1 goals)."""
    d = np.zeros(n)
    d[0] = 1.0
    for x in xgs:
        x = min(max(x, 0.0), 1.0)
        d[1:] = d[1:] * (1 - x) + d[:-1] * x
        d[0] *= 1 - x
    return d


def xg_verdict(shots, home_id, hg=None, ag=None, own=(0, 0)):
    """The deserved result: replay every shot in the match with its xG as the chance of scoring.
    Own goals aren't shots, so they are added to the side they were credited to as they happened.
    Ceiling: shots are taken as independent, so a rebound after a save counts as a fresh chance."""
    if not shots:
        return None
    dh = _goal_dist([s["xg"] for s in shots if s["team_id"] == home_id])
    da = _goal_dist([s["xg"] for s in shots if s["team_id"] != home_id])
    dh, da = np.roll(dh, own[0]), np.roll(da, own[1])    # n=11 leaves room; nothing wraps in practice
    m = np.outer(dh, da)
    ph, pd, pa = outcome_probs(m)
    out = {"home": round(ph, 3), "draw": round(pd, 3), "away": round(pa, 3),
           "xpts": [round(3 * ph + pd, 2), round(3 * pa + pd, 2)]}
    if hg is not None and hg < m.shape[0] and ag < m.shape[1]:
        out["p_score"] = round(float(m[hg, ag]), 3)
        out["top"] = [x for x in _top_scores(m, 3) if x["p"] > 0]
    return out


def goal_label(g, before_h, before_a, home_id):
    """Name what a goal did to the game at the moment it went in."""
    scorer_home = g["team_id"] == home_id
    us, them = (before_h, before_a) if scorer_home else (before_a, before_h)
    if us == them == 0:
        return "Opener"
    if us + 1 == them:
        return "Equaliser"
    if us == them:
        return "Go-ahead goal"
    return "Lead extended" if us > them else "Pulls one back"


def decisive_goal_index(goals, home_id, hg, ag):
    """The winning goal (winner's goal that took them one past the loser's final tally),
    or the last goal of a drawn game. None for 0-0."""
    if not goals:
        return None
    if hg == ag:
        return len(goals) - 1
    winner = home_id if hg > ag else None
    loser_final = min(hg, ag)
    n = 0
    for i, g in enumerate(goals):
        if (g["team_id"] == home_id) == (winner == home_id):
            n += 1
            if n == loser_final + 1:
                return i
    return None


def played_report(conn, league, pre, match, names):
    mid, home, away = match["match_id"], match["home_team_id"], match["away_team_id"]
    date = match["date_utc"]
    pm = pre.for_match(date, home, away, mid)
    ph, pd, pa = outcome_probs(pm["matrix"])
    hg, ag = match["home_goals_ft"], match["away_goals_ft"]
    actual = 0 if hg > ag else 1 if hg == ag else 2
    p_actual = (ph, pd, pa)[actual]

    goals = [dict(r) for r in conn.execute(
        "SELECT * FROM goals WHERE match_id = ? ORDER BY minute, added_time", (mid,))]
    cards = [dict(r) for r in conn.execute("SELECT * FROM cards WHERE match_id = ? ORDER BY minute", (mid,))]
    subs = [dict(r) for r in conn.execute(
        "SELECT * FROM substitutions WHERE match_id = ? ORDER BY minute", (mid,))]
    for g in goals:
        g["t"] = tmin(g["minute"], g["added_time"])
    for c in cards:
        c["t"] = tmin(c["minute"])
    for s in subs:
        s["t"] = tmin(s["minute"])
    goals.sort(key=lambda g: (g["t"], g["minute"], g["added_time"] or 0))
    reds = [c for c in cards if c["card_type"] in ("red", "yellow_red")]
    pids = {g["scorer_id"] for g in goals} | {g["assist_id"] for g in goals} | {c["player_id"] for c in cards} | \
           {s["player_in_id"] for s in subs} | {s["player_out_id"] for s in subs}
    players = _players(conn, {p for p in pids if p})

    curve, stakes = win_prob_curve(pm["lam"], pm["mu"], goals, reds, home)
    spells, peak = pressure_spells(stakes)

    # ---- key moments: every goal and red card, with its swing in home win-probability
    moments, h, a = [], 0, 0
    winning = decisive_goal_index(goals, home, hg, ag)
    for i, g in enumerate(goals):
        t = g["t"]
        before = curve[min(t, len(curve) - 1)]
        kind = goal_label(g, h, a, home)
        decisive = i == winning
        if decisive and t >= 80:
            kind = "Late equaliser" if hg == ag else "Late winner"
        elif decisive:
            kind = f"{kind} (proved decisive)" if hg != ag else kind
        if g["team_id"] == home:
            h += 1
        else:
            a += 1
        after = curve[min(t + 1, len(curve) - 1)]
        side_home = g["team_id"] == home
        swing = xpts(after, side_home) - xpts(before, side_home)
        moments.append({
            "type": "goal", "kind": kind, "decisive": decisive, "t": t,
            "label": label_min(g["minute"], g["added_time"]), "team_id": g["team_id"],
            "player": players.get(g["scorer_id"], {}).get("name"),
            "assist": players.get(g["assist_id"], {}).get("name"),
            "penalty": bool(g["is_penalty"]), "own_goal": bool(g["is_own_goal"]),
            "score": f"{h}-{a}", "swing": round(swing, 2),
            "wp_before": before, "wp_after": after,
        })
    for c in reds:
        t = c["t"]
        before, after = curve[min(t, len(curve) - 1)], curve[min(t + 1, len(curve) - 1)]
        side_home = c["team_id"] == home
        moments.append({
            "type": "red", "kind": "Second yellow" if c["card_type"] == "yellow_red" else "Straight red",
            "t": t, "label": label_min(c["minute"]), "team_id": c["team_id"],
            "player": players.get(c["player_id"], {}).get("name"),
            "swing": round(xpts(after, side_home) - xpts(before, side_home), 2),
            "wp_before": before, "wp_after": after,
        })
    moments.sort(key=lambda m: m["t"])
    if moments:
        biggest = max(moments, key=lambda m: abs(m["swing"]))
        biggest["defining"] = True

    for sp in spells:
        inside = [m for m in moments if sp["from"] <= m["t"] <= sp["to"]]
        sp["events"] = [f"{m['label']} {m['kind']}" for m in inside]
        score_h = sum(1 for g in goals if g["t"] < sp["from"] and g["team_id"] == home)
        score_a = sum(1 for g in goals if g["t"] < sp["from"] and g["team_id"] != home)
        sp["score"] = f"{score_h}-{score_a}"

    deep = deep_data(mid)
    managers = {tid: manager_block(conn, league, match, tid, subs, goals, cards, curve, players, deep, names)
                for tid in (home, away)}

    formations = {r["team_id"]: r["formation"] for r in conn.execute(
        "SELECT team_id, formation FROM match_formations WHERE match_id = ?", (mid,))}
    formation_block = None
    if formations:
        formation_block = {
            str(tid): {
                "formation": formations.get(tid),
                "team_record": league.team_formations(tid),
                "vs_opponent_shape": league.matchup(formations.get(tid), formations.get(other))
                if formations.get(tid) and formations.get(other) else None,
            } for tid, other in ((home, away), (away, home))
        }

    from analysis import insights
    stat_rows = {r["team_id"]: dict(r) for r in conn.execute(
        "SELECT * FROM match_team_stats WHERE match_id = ?", (mid,))}
    if home in stat_rows and away in stat_rows:
        stat_rows[home]["xg"], stat_rows[away]["xg"] = match["home_xg"], match["away_xg"]
    for tid in (home, away):
        if formation_block and managers[tid]["coach"]:
            formation_block[str(tid)]["story"] = insights.formation_story(
                league, league.coaches, match, tid, formations.get(tid), managers[tid]["coach"])

    player_rows = [dict(r) for r in conn.execute("""
        SELECT s.player_id, p.name, p.position, s.team_id, s.minutes, s.rating, s.goals, s.assists, s.xg, s.xa
          FROM match_player_stats s JOIN players p USING (player_id)
         WHERE s.match_id = ? ORDER BY s.rating DESC""", (mid,))]
    for r in player_rows:
        r["pos"] = POS.get(r.pop("position") or "", "?")

    player_rows, player_notes = insights.player_insights(conn, match, player_rows, names)

    # why it went this way: goal build-ups, turning points, deciding factors, touch maps
    from analysis import why
    raw = sources.match_details(mid)
    why_block = None
    if raw:
        for g in goals:
            g["label"] = label_min(g["minute"], g["added_time"])
        for c in cards:
            c["label"] = label_min(c["minute"])
        for sb in subs:
            sb["label"] = label_min(sb["minute"])
        why_block = {
            "goals": why.goal_stories(raw, match, subs, league.player_names),
            "turning": why.turning_points(raw, match, goals, cards, subs, league.player_names, names),
            "factors": why.deciding_factors(raw, match, names),
            "touch": why.touch_maps(mid, match, player_rows, None, None),
        }
        from analysis import explain
        why_block["learned"] = explain.explain_match(league.explainers, conn, match, names, raw)
    from analysis.counterfactual import counterfactual
    cf = counterfactual(conn, pre.model(date)[0], match, league.player_names)
    table = [dict(r) for r in _standings(conn, match["season"], date)]

    return {
        "kind": "played",
        "counterfactual": cf,
        "pre_match": {"home": round(ph, 3), "draw": round(pd, 3), "away": round(pa, 3),
                      "xg_home": round(pm["lam"], 2), "xg_away": round(pm["mu"], 2),
                      "trained_on": pm["trained_on"], "p_actual": round(p_actual, 3),
                      "likeliest": _top_scores(pm["matrix"], 1)[0],
                      "score": insights.score_facts(pm["matrix"], hg, ag)},
        "xg_verdict": xg_verdict(match_shots(conn, mid), home, hg, ag,
                                 own=tuple(sum(1 for g in goals if g["is_own_goal"] and (g["team_id"] == home) == side) for side in (True, False))),
        "stats": stats_block(conn, league, match, names),
        "insights": insights.stat_insights(league.norms, match, stat_rows, names, names),
        "timeline": {
            "goals": [{"t": g["t"], "label": label_min(g["minute"], g["added_time"]), "team_id": g["team_id"],
                       "player": players.get(g["scorer_id"], {}).get("name"),
                       "assist": players.get(g["assist_id"], {}).get("name"),
                       "penalty": bool(g["is_penalty"]), "own_goal": bool(g["is_own_goal"])} for g in goals],
            "cards": [{"t": c["t"], "label": label_min(c["minute"]), "team_id": c["team_id"], "type": c["card_type"],
                       "player": players.get(c["player_id"], {}).get("name")} for c in cards],
            "subs": [{"t": s["t"], "label": label_min(s["minute"]), "team_id": s["team_id"],
                      "in": players.get(s["player_in_id"], {}).get("name"),
                      "out": players.get(s["player_out_id"], {}).get("name")} for s in subs],
        },
        "win_prob": curve,
        "stakes": stakes,
        "stakes_peak": peak,
        "pressure_spells": spells,
        "moments": moments,
        "managers": {str(k): v for k, v in managers.items()},
        "formations": formation_block,
        "players": player_rows,
        "player_notes": player_notes,
        "why": why_block,
        "context": league.context.for_match(match, names, table),
        "deep": deep,
    }


def manager_block(conn, league, match, team_id, subs, goals, cards, curve, players, deep, names):
    home = match["home_team_id"]
    is_home = team_id == home
    coach = coach_for(conn, team_id, match["date_utc"])
    mine = [s for s in subs if s["team_id"] == team_id]
    final_us = match["home_goals_ft"] if is_home else match["away_goals_ft"]
    final_them = match["away_goals_ft"] if is_home else match["home_goals_ft"]
    final_pts = 3 if final_us > final_them else 1 if final_us == final_them else 0
    stats = {r["player_id"]: dict(r) for r in conn.execute(
        "SELECT * FROM match_player_stats WHERE match_id = ?", (match["match_id"],))}

    # group simultaneous changes (same minute) into one decision
    groups = []
    for s in mine:
        if groups and groups[-1]["t"] == s["t"]:
            groups[-1]["swaps"].append(s)
        else:
            groups.append({"t": s["t"], "minute": s["minute"], "swaps": [s]})

    changes = []
    for grp in groups:
        t = grp["t"]
        gf = [g for g in goals if t - 15 <= g["t"] < t and g["team_id"] == team_id]
        ga = [g for g in goals if t - 15 <= g["t"] < t and g["team_id"] != team_id]
        us = sum(1 for g in goals if g["t"] < t and g["team_id"] == team_id)
        them = sum(1 for g in goals if g["t"] < t and g["team_id"] != team_id)
        our_cards = [c for c in cards if c["t"] <= t and c["team_id"] == team_id]
        recent_cards = [c for c in our_cards if c["t"] >= t - 15]
        opp_reds = [c for c in cards if c["t"] < t and c["team_id"] != team_id and c["card_type"] != "yellow"]
        our_reds = [c for c in our_cards if c["card_type"] != "yellow" and c["t"] < t]
        p_at = curve[min(t, len(curve) - 1)]
        xp_at = xpts(p_at, is_home)

        swaps, booked_out, direction = [], [], 0
        for s in grp["swaps"]:
            pin, pout = players.get(s["player_in_id"], {}), players.get(s["player_out_id"], {})
            if any(c["player_id"] == s["player_out_id"] for c in our_cards if c["card_type"] == "yellow"):
                booked_out.append(pout.get("name"))
            ri, ro = POS_RANK.get(pin.get("pos")), POS_RANK.get(pout.get("pos"))
            if ri is not None and ro is not None:
                direction += ri - ro
            contrib_goals = [g for g in goals if g["t"] >= t and g["scorer_id"] == s["player_in_id"]]
            contrib_assists = [g for g in goals if g["t"] >= t and g["assist_id"] == s["player_in_id"]]
            st = stats.get(s["player_in_id"]) or {}
            swaps.append({
                "in": pin.get("name"), "in_pos": pin.get("pos"), "out": pout.get("name"), "out_pos": pout.get("pos"),
                "out_booked": pout.get("name") in booked_out,
                "in_goals": len(contrib_goals), "in_assists": len(contrib_assists),
                "in_rating": st.get("rating"), "in_minutes": st.get("minutes"),
                "out_rating": (stats.get(s["player_out_id"]) or {}).get("rating"),
            })

        momentum = None
        if deep and deep["momentum"]:
            vals = [v for m, v in deep["momentum"] if t - 10 <= m < t]
            if vals:
                momentum = round(mean(vals) * (1 if is_home else -1))   # + = this team on top

        reasons = infer_reasons(t, us, them, gf, ga, booked_out, recent_cards, our_reds, opp_reds, direction, momentum,
                                len(grp["swaps"]))
        after_gf = [g for g in goals if g["t"] >= t and g["team_id"] == team_id]
        after_ga = [g for g in goals if g["t"] >= t and g["team_id"] != team_id]
        changes.append({
            "t": t, "label": label_min(grp["minute"]), "swaps": swaps,
            "score": f"{us}-{them}", "state": "leading" if us > them else "trailing" if us < them else "level",
            "context": {
                "scored_last15": [label_min(g["minute"], g["added_time"]) for g in gf],
                "conceded_last15": [label_min(g["minute"], g["added_time"]) for g in ga],
                "cards_last15": [{"label": label_min(c["minute"]), "type": c["card_type"],
                                  "player": players.get(c["player_id"], {}).get("name")} for c in recent_cards],
                "booked_players_off": booked_out,
                "down_to_10": bool(our_reds), "opponent_down_to_10": bool(opp_reds),
                "momentum_last10": momentum,
                "win_prob": p_at if is_home else [p_at[2], p_at[1], p_at[0]],
                "xpts": round(xp_at, 2),
            },
            "direction": "attacking" if direction > 0 else "defensive" if direction < 0 else "like-for-like",
            "reasons": reasons,
            "after": {"scored": [label_min(g["minute"], g["added_time"]) for g in after_gf],
                      "conceded": [label_min(g["minute"], g["added_time"]) for g in after_ga],
                      "points_vs_expected": round(final_pts - xp_at, 2)},
        })

    first = changes[0]["t"] if changes else None
    season_first = None
    if coach:
        r = conn.execute(f"""
            SELECT AVG(first) FROM (
              SELECT MIN(s.minute) AS first FROM substitutions s JOIN matches m USING (match_id)
                JOIN coach_tenures ct ON ct.team_id = s.team_id AND ct.coach_id = ?
                 AND ct.start_date <= substr(m.date_utc,1,10) AND (ct.end_date IS NULL OR ct.end_date >= substr(m.date_utc,1,10))
               WHERE s.team_id = ? AND m.season IN {SITE} GROUP BY s.match_id)""", (coach["id"], team_id)).fetchone()
        season_first = round(r[0]) if r and r[0] else None
    return {
        "profile": league.coaches.profile(coach["id"], team_id, match["date_utc"]) if coach else None,
        "coach": coach, "changes": changes, "first_change": first,
        "coach_avg_first_change": season_first, "league_avg_first_change": round(league.first_sub_avg),
        "subs_used": len(mine),
    }


def infer_reasons(t, us, them, gf, ga, booked_out, recent_cards, our_reds, opp_reds, direction, momentum, n):
    """Rule-based reading of why the change was made. Always labelled as inferred on the page."""
    r = []
    if t < 40:
        r.append("Before half-time with no card involved: most likely an injury or a plan that was not working.")
    if 44 <= t <= 46:
        r.append("Made at the interval: a half-time reset after seeing 45 minutes.")
    if booked_out:
        r.append(f"Took off a booked player ({', '.join(booked_out)}): protecting against a second yellow.")
    if our_reds:
        r.append("Already down to ten men: reshaping to cover the gap.")
    if opp_reds:
        r.append("Opponent down to ten: adding legs to exploit the extra man.")
    # only a "reaction" if they haven't scored since the goal they conceded
    if ga and (not gf or max(g["t"] for g in ga) > max(g["t"] for g in gf)):
        mins = ", ".join(f"{g['minute']}'" for g in ga)
        r.append(f"Conceded at {mins} and hadn't hit back yet: a reaction to the goal{'s' if len(ga) > 1 else ''}.")
    if us < them and direction > 0:
        r.append("Trailing and the change pushed more attackers on: chasing the game.")
    elif us < them:
        r.append("Trailing at the time: looking for a way back.")
    elif us > them and t >= 70:
        r.append("Leading late on" + (" and went more defensive" if direction < 0 else "") + ": managing the game out.")
    elif us == them and t >= 70:
        r.append("Level late on and added attackers: going for a winner." if direction > 0 else
                 "Level late on and swapped like for like: the plan stayed the same." if direction == 0 else
                 "Level late on and added a defender: settling for the point.")
    if momentum is not None and momentum <= -20:
        r.append(f"The opponent had been on top for ten minutes (momentum {momentum}).")
    if len(recent_cards) >= 2 and not booked_out:
        r.append(f"{len(recent_cards)} cards in the previous 15 minutes: the game was getting scrappy.")
    if n >= 2 and direction != 0:
        r.append(f"A {'double' if n == 2 else 'triple'} change that altered the balance of the side, not just tired legs.")
    if not r:
        r.append("No trigger in the score, cards or clock: most likely fresh legs or a planned rotation.")
    return r


def _top_scores(m, k):
    idx = np.dstack(np.unravel_index(np.argsort(-m.ravel()), m.shape))[0][:k]
    return [{"h": int(i), "a": int(j), "p": round(float(m[i, j]), 3)} for i, j in idx]


def _standings(conn, season, before):
    from ingest.db import standings
    return standings(conn, season, before)


# ---------------------------------------------------------------- upcoming fixtures

def upcoming_report(conn, league, model, snapshots, match, names, team_index, ens=None):
    """`model` is the club Dixon-Coles fit (ratings, ranks); `ens` the production ensemble that
    makes the forecast, with each club's most recent XI standing in until lineups are announced."""
    home, away = match["home_team_id"], match["away_team_id"]
    m = (ens or model).score_matrix(home, away)
    lam, mu = (ens or model).rates(home, away)
    ph, pd, pa = outcome_probs(m)
    grid = np.zeros((7, 7))
    grid[:6, :6] = m[:6, :6]
    grid[6, :6] = m[6:, :6].sum(axis=0)
    grid[:6, 6] = m[:6, 6:].sum(axis=1)
    grid[6, 6] = m[6:, 6:].sum()
    markets = derived_markets(m)

    snap = snapshots.get(match["round"])
    proj = None
    if snap:
        proj = {"round": match["round"], "table": snap["table"],
                "home_pos_dist": snap["pos_dist"].get(home), "away_pos_dist": snap["pos_dist"].get(away)}

    def form(tid):
        rows = conn.execute("""
            SELECT date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft FROM matches
             WHERE status = 'finished' AND (home_team_id = ? OR away_team_id = ?) AND date_utc < ?
             ORDER BY date_utc DESC LIMIT 5""", (tid, tid, match["date_utc"])).fetchall()
        out = []
        for r in rows:
            us, them = (r["home_goals_ft"], r["away_goals_ft"]) if r["home_team_id"] == tid else (r["away_goals_ft"], r["home_goals_ft"])
            opp = r["away_team_id"] if r["home_team_id"] == tid else r["home_team_id"]
            out.append({"res": "W" if us > them else "D" if us == them else "L", "score": f"{us}-{them}",
                        "opp": opp, "venue": "H" if r["home_team_id"] == tid else "A", "date": r["date_utc"][:10]})
        return out

    h2h = [dict(r) for r in conn.execute("""
        SELECT season, date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft FROM matches
         WHERE status = 'finished' AND ((home_team_id = ? AND away_team_id = ?) OR (home_team_id = ? AND away_team_id = ?))
         ORDER BY date_utc DESC""", (home, away, away, home))]

    ranks = {t: i + 1 for i, t in enumerate(sorted(model.teams, key=lambda t: -(model.attack[model.teams.index(t)] + model.defence[model.teams.index(t)])))}

    def team_side(tid):
        coach = coach_for(conn, tid, match["date_utc"])
        att, dfn = model._params(tid)
        return {"coach": coach, "profile": league.coaches.profile(coach["id"], tid, match["date_utc"]) if coach else None,
                "form": form(tid), "formations": league.team_formations(tid),
                "attack": round(float(att), 3), "defence": round(float(dfn), 3), "strength_rank": ranks.get(tid),
                "promoted_prior": tid not in model.teams}

    from analysis import preview
    news = preview.team_news(conn, match, ens, names)
    out_ids = {r[0] for r in conn.execute("SELECT player_id FROM match_unavailable WHERE match_id = ?", (match["match_id"],))}
    preview_block = {
        "news": news,
        "scorers": preview.scorers(conn, match, ens, league.player_names, out_ids, league.form) if ens else None,
        "cards": preview.cards(conn, match, names, league.player_names, out_ids, league.derby_factor),
        "trends": preview.trends(conn, match, names, league.breaks),
    }

    usual = {}
    for tid in (home, away):
        tf = league.team_formations(tid)
        usual[tid] = tf[0]["formation"] if tf else None
    matchup = league.matchup(usual[home], usual[away]) if usual[home] and usual[away] else None

    return {
        "kind": "upcoming",
        "prediction": {"home": round(ph, 3), "draw": round(pd, 3), "away": round(pa, 3),
                       "xg_home": round(lam, 2), "xg_away": round(mu, 2),
                       "grid": [[round(float(x), 4) for x in row] for row in grid],
                       "top_scores": _top_scores(m, 6),
                       "markets": {k: round(v, 3) for k, v in markets.items()}},
        "projection": proj,
        "sides": {str(home): team_side(home), str(away): team_side(away)},
        "usual_matchup": {"home": usual[home], "away": usual[away], "record": matchup},
        "h2h": h2h,
        "preview": preview_block,
        "context": league.context.for_match(match, names, [dict(r) for r in _standings(conn, match["season"], match["date_utc"])]),
        "shape_stories": {str(t): _shape_story(league, match, t, usual[t], coach_for(conn, t, match["date_utc"])) for t in (home, away)},
    }


def _shape_story(league, match, team_id, formation, coach):
    from analysis import insights
    return insights.formation_story(league, league.coaches, match, team_id, formation, coach)


def season_snapshots(model, conn, season, n_sims=5000, seed=7):
    """Simulate the rest of the season; before each round, record expected table and position spreads."""
    rng = np.random.default_rng(seed)
    all_m = [dict(r) for r in conn.execute(
        "SELECT * FROM matches WHERE season = ? ORDER BY date_utc", (season,))]
    teams = sorted({m["home_team_id"] for m in all_m} | {m["away_team_id"] for m in all_m})
    idx = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    pts, gf, ga = np.zeros((n_sims, n)), np.zeros((n_sims, n)), np.zeros((n_sims, n))

    round_start = {}
    for m in all_m:
        if m["status"] != "finished" and m["round"] is not None:
            round_start[m["round"]] = min(round_start.get(m["round"], m["date_utc"]), m["date_utc"])

    def add(i, j, hg, ag):
        gf[:, i] += hg; ga[:, i] += ag; gf[:, j] += ag; ga[:, j] += hg
        pts[:, i] += np.where(hg > ag, 3, np.where(hg == ag, 1, 0))
        pts[:, j] += np.where(ag > hg, 3, np.where(hg == ag, 1, 0))

    def snapshot():
        key = pts * 1e6 + (gf - ga + 500) * 1e3 + gf + rng.random((n_sims, n))
        order = np.argsort(-key, axis=1)
        pos = np.empty_like(order)
        np.put_along_axis(pos, order, np.arange(1, n + 1)[None, :].repeat(n_sims, 0), axis=1)
        table = sorted(({"team_id": t, "xpts": round(float(pts[:, k].mean()), 1),
                         "xpos": round(float(pos[:, k].mean()), 1),
                         "played": None} for k, t in enumerate(teams)), key=lambda r: r["xpos"])
        dist = {t: [round(float((pos[:, k] == p).mean()), 3) for p in range(1, n + 1)] for k, t in enumerate(teams)}
        return {"table": table, "pos_dist": dist}

    snaps = {}
    pending = sorted(round_start.items(), key=lambda kv: kv[1])
    k = 0
    for m in all_m:
        while k < len(pending) and m["date_utc"] >= pending[k][1]:
            snaps[pending[k][0]] = snapshot()
            k += 1
        i, j = idx[m["home_team_id"]], idx[m["away_team_id"]]
        if m["status"] == "finished":
            add(i, j, np.full(n_sims, m["home_goals_ft"]), np.full(n_sims, m["away_goals_ft"]))
        else:
            mat = model.score_matrix(m["home_team_id"], m["away_team_id"])
            flat = rng.choice(mat.size, size=n_sims, p=mat.ravel())
            hg, ag = np.divmod(flat, mat.shape[1])
            add(i, j, hg, ag)
    while k < len(pending):
        snaps[pending[k][0]] = snapshot()
        k += 1
    final = snapshot()
    return snaps, final


# ---------------------------------------------------------------- check: does the shot-aware curve forecast better?

def validate_win_prob(conn, seasons=SEASONS, minutes=(15, 30, 45, 60, 75, 85), priors=(None, 47, 95, 190)):
    """Log loss of the in-game chances against the final result at fixed minutes, for the score-only
    curve (None) and the shot-aware curve at several prior weights. Pre-match rates come from one
    Dixon-Coles fit on everything before each season, so the comparison is fair and cheap."""
    from collections import defaultdict
    loss = defaultdict(list)
    for season in seasons:
        ms = [dict(r) for r in conn.execute("SELECT * FROM matches WHERE season = ? AND status = 'finished'", (season,))]
        start = min(m["date_utc"] for m in ms)
        dc = DixonColes.fit(load_finished(conn, before=start), as_of=start[:10])
        for m in ms:
            if m["home_team_id"] not in dc.teams or m["away_team_id"] not in dc.teams:
                continue                       # promoted sides with no history: skip rather than guess
            lam, mu = dc.rates(m["home_team_id"], m["away_team_id"])
            goals = [{"t": tmin(r["minute"], r["added_time"]), "team_id": r["team_id"]}
                     for r in conn.execute("SELECT minute, added_time, team_id FROM goals WHERE match_id = ?", (m["match_id"],))]
            reds = [{"t": tmin(r["minute"]), "team_id": r["team_id"]} for r in conn.execute(
                "SELECT minute, team_id FROM cards WHERE match_id = ? AND card_type IN ('red', 'yellow_red')", (m["match_id"],))]
            shots = match_shots(conn, m["match_id"])
            res = 0 if m["home_goals_ft"] > m["away_goals_ft"] else 1 if m["home_goals_ft"] == m["away_goals_ft"] else 2
            for pr in priors:
                curve, _ = win_prob_curve(lam, mu, goals, reds, m["home_team_id"], None if pr is None else shots, pr or PRIOR_MIN)
                for t in minutes:
                    loss[(pr, t)].append(-np.log(max(curve[t][res], 1e-9)))
    return {(pr, t): float(np.mean(v)) for (pr, t), v in loss.items()}, len(loss[(None, minutes[0])])


if __name__ == "__main__":
    from ingest import db
    res, n = validate_win_prob(db.connect())
    mins = sorted({t for _, t in res})
    print(f"log loss of in-game chances against the result, {n} matches (lower is better)")
    print("prior    " + "".join(f"{t:>8}'" for t in mins))
    for pr in sorted({p for p, _ in res}, key=lambda p: -1 if p is None else p):
        print(f"{'score' if pr is None else pr:<9}" + "".join(f"{res[(pr, t)]:9.4f}" for t in mins))
    # the finding the site relies on: score-only is the better forecaster. If in-game xG ever wins, use it.
    assert all(res[(None, t)] <= res[(PRIOR_MIN, t)] + 1e-4 for t in mins), "shot-aware curve now beats score-only: switch the site to it"
