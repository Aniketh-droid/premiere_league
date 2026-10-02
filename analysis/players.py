"""Player profiles, playing styles, look-alikes and form.

Three things built on the same per-player numbers:

  * Profiles: per-90 output in 21 areas (shooting, creating, carrying the ball, defending,
    duels) over this season and last, from FotMob's per-match player stats. Shown as
    percentiles against players in the same position group.
  * Styles and look-alikes: players are grouped into playing styles by k-means on the
    standardised profile, and matched by cosine similarity. 'Who plays most like him'
    is answered league-wide and within his own squad (the realistic stand-in).
  * Form: each player's attacking output (xG + xA per 90) over his last five games,
    scored against the spread of his own five-game spells before that (a rolling
    z-score). Two standard deviations either way is flagged. This spots statistical
    slumps and hot streaks; it knows nothing about injuries.

    python -m analysis.players        # print styles, a few look-alikes, the form board
"""
import sqlite3
from collections import Counter, defaultdict

import numpy as np

from ingest import sources
from ingest.constants import DB_PATH, SEASONS

MIN_MINUTES = 720            # a profile needs about eight full games
FORM_WINDOW = 5              # recent spell, in appearances of 30+ minutes
FORM_BASELINE = 12           # earlier appearances needed to know what's normal for him
FORM_FLAG = 1.5              # |z| at which a spell counts as rising or fading
POS = {0: "GK", 1: "DEF", 2: "MID", 3: "FWD"}

# (key, FotMob stat name or None if from our tables, label, 'count' per 90 or 'pct')
STATS = [
    ("xg",          None,                        "xG",                         "count"),
    ("shots",       None,                        "Shots",                      "count"),
    ("box_touches", "Touches in opposition box", "Touches in the box",         "count"),
    ("xa",          None,                        "xA",                         "count"),
    ("chances",     "Chances created",           "Chances created",            "count"),
    ("crosses",     "Accurate crosses",          "Accurate crosses",           "count"),
    ("touches",     "Touches",                   "Touches",                    "count"),
    ("passes",      "Accurate passes",           "Accurate passes",            "count"),
    ("pass_pct",    "Accurate passes",           "Pass accuracy",              "pct"),
    ("final_third", "Passes into final third",   "Passes into the final third", "count"),
    ("line_breaking", "Line breaking passes",    "Line-breaking passes",       "count"),
    ("long_balls",  "Accurate long balls",       "Accurate long balls",        "count"),
    ("was_fouled",  "Was fouled",                "Fouls won",                  "count"),
    ("dispossessed", "Dispossessed",             "Times dispossessed",         "count"),
    ("tackles",     "Tackles",                   "Tackles",                    "count"),
    ("interceptions", "Interceptions",           "Interceptions",              "count"),
    ("recoveries",  "Recoveries",                "Recoveries",                 "count"),
    ("clearances",  "Clearances",                "Clearances",                 "count"),
    ("blocks",      "Blocks",                    "Blocks",                     "count"),
    ("ground_duels", "Ground duels won",         "Ground duels won",           "count"),
    ("aerials",     "Aerial duels won",          "Aerial duels won",           "count"),
]
LOWER_IS_BETTER = {"dispossessed", "errors"}

# goalkeepers are profiled on their own numbers and compared only with each other
GK_STATS = [
    ("prevented",   "Goals prevented",           "Goals prevented",            "count"),
    ("save_pct",    "Saves",                     "Save percentage",            "pct"),
    ("saves",       "Saves",                     "Saves",                      "count"),
    ("xgot",        "xGOT faced",                "xG on target faced",         "count"),
    ("diving",      "Diving save",               "Diving saves",               "count"),
    ("box_saves",   "Saves inside box",          "Saves inside the box",       "count"),
    ("claims",      "High claim",                "High claims",                "count"),
    ("punches",     "Punches",                   "Punches",                    "count"),
    ("sweeper",     "Acted as sweeper",          "Sweeper actions",            "count"),
    ("gk_long",     "Accurate long balls",       "Accurate long balls",        "count"),
    ("gk_passes",   "Accurate passes",           "Accurate passes",            "count"),
    ("gk_pass_pct", "Accurate passes",           "Pass accuracy",              "pct"),
    ("errors",      "Error led to goal",         "Errors leading to a goal",   "count"),
]
GK_SIM = ["prevented", "saves", "diving", "box_saves", "claims", "punches", "sweeper", "gk_long", "gk_passes"]
# what the similarity and styles look at: output per 90, not accuracy
SIM_KEYS = [k for k, _, _, kind in STATS if kind == "count"]


def _stat(p, name):
    for g in p.get("stats") or []:
        s = (g.get("stats") or {}).get(name)
        if s and s.get("stat"):
            return s["stat"]
    return None


def _season_rows(conn, seasons):
    ph = ",".join("?" * len(seasons))
    return conn.execute(f"""SELECT match_id, date_utc, season FROM matches
                            WHERE status='finished' AND season IN ({ph}) ORDER BY date_utc""", seasons).fetchall()


def load_gk_profiles(conn, seasons=SEASONS, min_minutes=MIN_MINUTES):
    """Per-90 goalkeeping profiles for keepers with enough minutes who have played this season."""
    tot = defaultdict(lambda: defaultdict(float))
    team_last, last_season = {}, {}
    for mid, date, season in _season_rows(conn, list(seasons)):
        d = sources.match_details(mid)
        if not d:
            continue
        for pid_s, p in (d["content"].get("playerStats") or {}).items():
            if not p.get("isGoalkeeper"):
                continue
            mins = (_stat(p, "Minutes played") or {}).get("value") or 0
            if mins <= 0:
                continue
            pid, T = int(pid_s), tot[int(pid_s)]
            T["minutes"] += mins
            T["apps"] += 1
            conceded = (_stat(p, "Goals conceded") or {}).get("value") or 0
            saves = (_stat(p, "Saves") or {}).get("value") or 0
            T["conceded"] += conceded
            T["save_ok"] += saves
            T["save_all"] += saves + conceded
            acc = _stat(p, "Accurate passes") or {}
            T["pass_ok"] += acc.get("value") or 0
            T["pass_all"] += acc.get("total") or 0
            for key, name, _, kind in GK_STATS:
                if kind == "count":
                    T[key] += (_stat(p, name) or {}).get("value") or 0
            team_last[pid] = p.get("teamId")
            last_season[pid] = season
    current = max(seasons)
    out = {}
    for pid, T in tot.items():
        if T["minutes"] < min_minutes or last_season.get(pid) != current:
            continue
        per90 = {k: T[k] / T["minutes"] * 90 for k, _, _, kind in GK_STATS if kind == "count"}
        per90["save_pct"] = 100 * T["save_ok"] / T["save_all"] if T["save_all"] else None
        per90["gk_pass_pct"] = 100 * T["pass_ok"] / T["pass_all"] if T["pass_all"] else None
        per90["conceded"] = T["conceded"] / T["minutes"] * 90
        out[pid] = {"player_id": pid, "team_id": team_last[pid], "pos": "GK", "minutes": int(T["minutes"]), "apps": int(T["apps"]), "per90": per90}
    return out


def gk_percentiles(profiles, pid):
    me = profiles[pid]
    out = {}
    for key, _, _, _ in GK_STATS:
        v = me["per90"].get(key)
        vals = [p["per90"][key] for p in profiles.values() if p["per90"].get(key) is not None]
        if v is None or not vals:
            continue
        p = (sum(1 for x in vals if x < v) + 0.5 * sum(1 for x in vals if x == v)) / len(vals)
        out[key] = round(100 * (1 - p if key in LOWER_IS_BETTER else p))
    return out


def gk_similar(profiles, pid, n=5, exclude_team=None, team_id=None):
    ids = list(profiles)
    X = np.sqrt(np.maximum(np.array([[profiles[p]["per90"][k] for k in GK_SIM] for p in ids]), 0))
    Z = (X - X.mean(0)) / (X.std(0) + 1e-9)
    U = Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-9)
    i = ids.index(pid)
    sims = U @ U[i]
    out = []
    for j in np.argsort(-sims):
        q = ids[j]
        t = profiles[q]["team_id"]
        if q == pid or (exclude_team is not None and t == exclude_team) or (team_id is not None and t != team_id):
            continue
        out.append({"player_id": q, "sim": round(float(sims[j]), 3)})
        if len(out) >= n:
            break
    return out


def gk_style(dna):
    if (dna.get("sweeping") or 0) >= 65 and (dna.get("passing") or 0) >= 55:
        return "Sweeper-keeper"
    if (dna.get("distribution") or 0) >= 70:
        return "Long-distribution keeper"
    if (dna.get("command") or 0) >= 70:
        return "Commanding keeper"
    if (dna.get("stopping") or 0) >= 65:
        return "Shot-stopper"
    return "Goalkeeper"


def load_profiles(conn, seasons=SEASONS, min_minutes=MIN_MINUTES):
    """Per-90 profiles for outfield players with enough minutes who have played this season."""
    tot = defaultdict(lambda: defaultdict(float))
    team_last, pos_votes, last_season = {}, defaultdict(Counter), {}
    xg_xa = {(r[0], r[1]): (r[2] or 0, r[3] or 0)
             for r in conn.execute("SELECT match_id, player_id, xg, xa FROM match_player_stats")}
    shots = Counter((r[0], r[1]) for r in conn.execute("SELECT match_id, player_id FROM shots"))
    for mid, date, season in _season_rows(conn, list(seasons)):
        d = sources.match_details(mid)
        if not d:
            continue
        for pid_s, p in (d["content"].get("playerStats") or {}).items():
            pid = int(pid_s)
            mins = (_stat(p, "Minutes played") or {}).get("value") or 0
            if mins <= 0:
                continue
            T = tot[pid]
            T["minutes"] += mins
            T["apps"] += 1
            xg, xa = xg_xa.get((mid, pid), (0, 0))
            T["xg"] += xg
            T["xa"] += xa
            T["shots"] += shots.get((mid, pid), 0)
            for key, name, _, kind in STATS:
                if name is None:
                    continue
                s = _stat(p, name)
                if not s:
                    continue
                if kind == "pct":
                    T["pass_ok"] += s.get("value") or 0
                    T["pass_all"] += s.get("total") or 0
                else:
                    T[key] += s.get("value") or 0
            team_last[pid] = p.get("teamId")
            pos_votes[pid][p.get("usualPosition")] += 1
            last_season[pid] = season
    current = max(seasons)
    out = {}
    for pid, T in tot.items():
        pos = POS.get(pos_votes[pid].most_common(1)[0][0], "?")
        if T["minutes"] < min_minutes or pos == "GK" or last_season.get(pid) != current:
            continue
        per90 = {k: T[k] / T["minutes"] * 90 for k in SIM_KEYS}
        per90["pass_pct"] = 100 * T["pass_ok"] / T["pass_all"] if T["pass_all"] else None
        out[pid] = {"player_id": pid, "team_id": team_last[pid], "pos": pos,
                    "minutes": int(T["minutes"]), "apps": int(T["apps"]), "per90": per90}
    return out


class Scout:
    """Standardised profiles, playing styles and look-alikes."""

    def __init__(self, profiles, k=8, seed=0):
        self.profiles = profiles
        self.ids = list(profiles)
        X = np.array([[profiles[p]["per90"][k] for k in SIM_KEYS] for p in self.ids])
        # sqrt tames the long right tail of count stats before scaling
        X = np.sqrt(np.maximum(X, 0))
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-9
        self.Z = (X - self.mu) / self.sd
        norms = np.linalg.norm(self.Z, axis=1, keepdims=True) + 1e-9
        self.U = self.Z / norms
        self.k = k
        self.labels, self.centroids = self._kmeans(k, seed)
        self.style_names = [self._name(c, [p for p, l in zip(self.ids, self.labels) if l == i])
                            for i, c in enumerate(self.centroids)]

    def _kmeans(self, k, seed):
        from sklearn.cluster import KMeans
        km = KMeans(n_clusters=k, n_init=20, random_state=seed).fit(self.Z)
        return km.labels_, km.cluster_centers_

    def _name(self, c, members):
        """A style name from the cluster centre and its position mix, by rule, so names survive re-fits."""
        z = dict(zip(SIM_KEYS, c))
        mix = Counter(self.profiles[p]["pos"] for p in members)
        pos = mix.most_common(1)[0][0]
        attack = z["xg"] + z["shots"] + z["box_touches"]
        create = z["xa"] + z["chances"] + z["crosses"]
        win = z["tackles"] + z["interceptions"] + z["recoveries"]
        build = z["passes"] + z["long_balls"] + z["line_breaking"]
        aerial = z["clearances"] + z["aerials"] + z["blocks"]
        carry = z["dispossessed"] + z["ground_duels"]      # takes players on, loses it sometimes
        if pos == "DEF":
            if aerial > 2:
                return "Ball-playing centre-back" if build > 3 else "Stopper centre-back"
            if win > 1:
                return "Defensive full-back"
            return "Attacking full-back" if create > 1 else "Full-back"
        if pos == "FWD":
            if attack > 3 and create < attack / 2:
                return "Penalty-box striker"
            return "Dribbling creator" if carry > 1.5 else "Wide forward"
        if attack > 2 and create > 1:
            return "Attacking midfielder"
        if create > 1.5:
            return "Creative midfielder"
        if win > 1.5 and build > 1:
            return "Deep-lying midfielder"
        if win > 1.2:
            return "Ball-winning midfielder"
        return "Box-to-box midfielder"

    def style_of(self, pid):
        return self.style_names[self.labels[self.ids.index(pid)]]

    def similar(self, pid, n=5, team_id=None, exclude_team=None, same_pos=True):
        """The n most similar profiles by cosine similarity, optionally within one squad."""
        i = self.ids.index(pid)
        sims = self.U @ self.U[i]
        order = np.argsort(-sims)
        out = []
        for j in order:
            q = self.ids[j]
            if q == pid:
                continue
            t = self.profiles[q]["team_id"]
            if team_id is not None and t != team_id:
                continue
            if exclude_team is not None and t == exclude_team:
                continue
            if same_pos and self.profiles[q]["pos"] != self.profiles[pid]["pos"]:
                continue                                  # recruitment view: a like-for-like position
            out.append({"player_id": q, "sim": round(float(sims[j]), 3)})
            if len(out) >= n:
                break
        return out

    def why_similar(self, a, b, n=3):
        """Shared strengths: areas where both players are well above average (a shared absence isn't a likeness worth naming)."""
        za, zb = self.Z[self.ids.index(a)], self.Z[self.ids.index(b)]
        score = np.minimum(za, zb)
        top = np.argsort(-score)[:n]
        label = {k: l for k, _, l, _ in STATS}
        return [label[SIM_KEYS[i]] for i in top if score[i] > 0.5]

    def percentiles(self, pid):
        """Each stat as a percentile among players in the same position group."""
        me = self.profiles[pid]
        peers = [p for p in self.profiles.values() if p["pos"] == me["pos"]]
        out = {}
        for key, _, _, _ in STATS:
            v = me["per90"].get(key)
            vals = sorted(p["per90"][key] for p in peers if p["per90"].get(key) is not None)
            if v is None or not vals:
                continue
            below = sum(1 for x in vals if x < v) + 0.5 * sum(1 for x in vals if x == v)
            p = below / len(vals)
            out[key] = round(100 * (1 - p if key in LOWER_IS_BETTER else p))
        return out


# ------------------------------------------------------------------ DNA

# each strand is the mean of its stats' percentiles (within the player's position group)
DNA = [
    ("finishing",   "Finishing",    ["xg", "shots", "box_touches"]),
    ("creativity",  "Creativity",   ["xa", "chances", "crosses"]),
    ("progression", "Progression",  ["final_third", "line_breaking", "long_balls"]),
    ("security",    "Ball security", ["pass_pct", "dispossessed"]),
    ("involvement", "Involvement",  ["touches", "passes", "was_fouled"]),
    ("defending",   "Defending",    ["tackles", "interceptions", "recoveries"]),
    ("aerial",      "Aerial & box defence", ["aerials", "clearances", "blocks"]),
]


GK_DNA = [
    ("stopping",     "Shot-stopping",      ["prevented", "save_pct"]),
    ("reflexes",     "Reflex saves",       ["diving", "box_saves"]),
    ("command",      "Command of the box", ["claims", "punches"]),
    ("sweeping",     "Sweeping",           ["sweeper"]),
    ("distribution", "Long distribution",  ["gk_long"]),
    ("passing",      "Build-up passing",   ["gk_pass_pct", "gk_passes"]),
    ("reliability",  "Error-free",         ["errors"]),
]


def dna(pct, strands=None):
    out = {}
    for key, _, stats in strands or DNA:
        vals = [pct[k] for k in stats if pct.get(k) is not None]
        out[key] = round(sum(vals) / len(vals)) if vals else None
    return out


# ------------------------------------------------------------------ cards and scouting reports

# how much each strand counts towards a card rating, by role; a player is rated in the best role for his position
ROLES = {
    "FWD": {"striker": {"finishing": 0.55, "aerial": 0.15, "creativity": 0.10, "defending": 0.10, "involvement": 0.05, "security": 0.05},
            "creator": {"creativity": 0.35, "finishing": 0.25, "involvement": 0.15, "security": 0.10, "progression": 0.10, "defending": 0.05}},
    "MID": {"playmaker": {"creativity": 0.30, "progression": 0.25, "security": 0.15, "involvement": 0.15, "finishing": 0.10, "defending": 0.05},
            "deep midfielder": {"progression": 0.30, "security": 0.25, "involvement": 0.20, "defending": 0.20, "creativity": 0.05},
            "ball-winner": {"defending": 0.40, "security": 0.15, "involvement": 0.15, "progression": 0.15, "aerial": 0.10, "creativity": 0.05}},
    "DEF": {"centre-back": {"aerial": 0.35, "defending": 0.20, "security": 0.20, "progression": 0.20, "involvement": 0.05},
            "full-back": {"creativity": 0.25, "progression": 0.25, "defending": 0.20, "involvement": 0.15, "security": 0.15}},
}
ROLES["GK"] = {"shot-stopper": {"stopping": 0.45, "reflexes": 0.20, "command": 0.15, "reliability": 0.10, "passing": 0.05, "sweeping": 0.05},
               "sweeper-keeper": {"stopping": 0.30, "sweeping": 0.20, "passing": 0.20, "distribution": 0.10, "reliability": 0.10, "command": 0.10}}
CARD_ATTRS_GK = [("STP", "stopping"), ("REF", "reflexes"), ("CMD", "command"), ("SWP", "sweeping"), ("DIS", "distribution"), ("PAS", "passing")]
CARD_ATTRS = [("FIN", "finishing"), ("CRE", "creativity"), ("PRO", "progression"), ("SEC", "security"), ("DEF", "defending"), ("AER", "aerial")]
CARD_LOW, CARD_HIGH = 58, 91           # the card scale: bottom and top of each position group
POS_WORD = {"FWD": "forwards", "MID": "midfielders", "DEF": "defenders", "GK": "goalkeepers"}
STRAND_PHRASE = {
    "finishing": "getting shots away from good positions", "creativity": "creating chances for others",
    "progression": "moving the ball forward", "security": "keeping the ball", "involvement": "being on the ball",
    "defending": "winning the ball back", "aerial": "winning headers and defending the box",
    "stopping": "keeping out shots he should be beaten by", "reflexes": "close-range and diving saves", "command": "claiming crosses and commanding his box",
    "sweeping": "coming off his line to sweep behind the defence", "distribution": "long distribution", "passing": "building play with his feet",
    "reliability": "avoiding costly errors",
}
STRAND_EVIDENCE = {   # which per-90 number to quote for each strand
    "finishing": ("xg", "{:.2f} xG per 90"), "creativity": ("xa", "{:.2f} expected assists per 90"),
    "progression": ("final_third", "{:.1f} passes into the final third per 90"), "security": ("pass_pct", "{:.0f}% pass accuracy"),
    "involvement": ("touches", "{:.0f} touches per 90"), "defending": ("recoveries", "{:.1f} recoveries per 90"),
    "aerial": ("aerials", "{:.1f} aerial duels won per 90"),
    "stopping": ("prevented", "{:+.2f} goals prevented per 90"), "reflexes": ("diving", "{:.1f} diving saves per 90"), "command": ("claims", "{:.1f} high claims per 90"),
    "sweeping": ("sweeper", "{:.1f} sweeper actions per 90"), "distribution": ("gk_long", "{:.1f} accurate long balls per 90"),
    "passing": ("gk_pass_pct", "{:.0f}% pass accuracy"), "reliability": ("errors", "{:.2f} errors leading to goals per 90"),
}


def _level(p):
    return "elite" if p >= 90 else "excellent" if p >= 80 else "strong" if p >= 65 else "above average" if p >= 55 else "average" if p >= 40 else "limited" if p >= 20 else "rarely involved"


def cards(players):
    """Card rating, attribute scores and rank within position group for every profiled player."""
    by_pos = defaultdict(list)
    for pl in players:
        by_pos[pl["pos"]].append(pl)
    # a player's standing is his percentile in the role that suits him best, within his position group
    for pos, group in by_pos.items():
        roles = ROLES.get(pos, ROLES["MID"])
        for role, ws in roles.items():
            comp = {id(pl): sum(w * (pl["dna"].get(k) or 0) for k, w in ws.items()) for pl in group}
            order = sorted(group, key=lambda pl: comp[id(pl)])
            for i, pl in enumerate(order):
                r = i / max(1, len(order) - 1)
                if r > pl.get("_comp", -1) or (r == pl.get("_comp") and comp[id(pl)] > pl.get("_raw", -1)):
                    pl["_comp"], pl["_role"], pl["_raw"] = r, role, comp[id(pl)]
    for pos, group in by_pos.items():
        group.sort(key=lambda x: (-x["_comp"], -x["_raw"]))
        n = len(group)
        for i, pl in enumerate(group):
            r = 1 - i / max(1, n - 1)                       # 1 = best in position
            overall = round(CARD_LOW + (CARD_HIGH - CARD_LOW) * r ** 1.4)
            role = pl.pop("_role")
            pl["card"] = {"overall": overall, "rank": i + 1, "of": n, "role": role, "weights": ROLES.get(pos, ROLES["MID"])[role],
                          "role_pct": round(100 * pl["_comp"]),
                          "tier": "gold" if overall >= 80 else "silver" if overall >= 68 else "bronze",
                          "attrs": [{"key": ab, "strand": k, "value": round(35 + 0.62 * (pl["dna"].get(k) or 0))} for ab, k in (CARD_ATTRS_GK if pos == "GK" else CARD_ATTRS)]}
            del pl["_comp"], pl["_raw"]


def report(pl, P):
    """A few plain sentences on how good he is and at what, from the same numbers the card uses."""
    card, dna, pct = pl["card"], pl["dna"], pl["pct"]
    pos = POS_WORD.get(pl["pos"], "players")
    top_share = card["rank"] / card["of"]
    standing = ("one of the very best in the league" if top_share <= 0.05 else "among the league's best" if top_share <= 0.15 else
                "a strong first-choice level" if top_share <= 0.4 else "solid squad level" if top_share <= 0.7 else "below the league's regulars on these numbers")
    nth = lambda k: f"{k}{'th' if 10 <= k % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(k % 10, 'th')}"
    out = [f"{pl['name']} is a {pl['style'].lower()}, rated as a {card['role']}: {nth(card['rank'])} of {card['of']} {pos} by card rating, {standing}."]
    ranked = sorted(((k, v) for k, v in dna.items() if v is not None), key=lambda kv: -kv[1])
    best = [(k, v) for k, v in ranked[:2] if v >= 60]
    if best:
        parts = []
        for k, v in best:
            key, fmt = STRAND_EVIDENCE[k]
            val = pl["per90"].get(key)
            ev = f" ({fmt.format(val)}, better than {pct.get(key, v)}% of {pos})" if val is not None and pct.get(key) is not None else ""
            parts.append(f"{_level(v)} at {STRAND_PHRASE[k]}{ev}")
        out.append("He is " + " and ".join(parts) + ".")
    worst = ranked[-1] if ranked else None
    if worst and worst[1] <= 25:
        out.append(f"The gap in his game: {STRAND_PHRASE[worst[0]]}, where he sits in the bottom {max(1, worst[1])}% of {pos}.")
    f = pl.get("form")
    if f and f["status"] != "steady":
        out.append(f"{'In a hot spell' if f['status'] == 'rising' else 'In a quiet spell'}: {f['recent']:.2f} xG + xA per 90 over his last five games, "
                   f"against {f['base']:.2f} normally.")
    if pl["like"]:
        out.append(f"Closest style match elsewhere: {pl['like'][0]['name']} ({round(pl['like'][0]['sim'] * 100)}% alike).")
    verdict = ("World-class " if card["overall"] >= 88 else "Elite " if card["overall"] >= 84 else "Top-drawer " if card["overall"] >= 80 else
               "Reliable " if card["overall"] >= 72 else "Useful " if card["overall"] >= 65 else "Developing ") + pl["style"].lower()
    return {"verdict": verdict, "text": out}


# ------------------------------------------------------------------ form

def form_index(conn, before=None, min_base=0.25):
    """Rolling z-score of each current player's last-five attacking output against his own earlier spells.

    Returns {player_id: {recent, base, z, status, spark}} for players with enough history.
    """
    cond, args = "", []
    if before:
        cond, args = "AND m.date_utc < ?", [before]
    rows = conn.execute(f"""SELECT p.player_id, p.team_id, m.date_utc, p.minutes, COALESCE(p.xg,0) + COALESCE(p.xa,0) AS xgxa, p.rating
                            FROM match_player_stats p JOIN matches m USING (match_id)
                            WHERE m.status='finished' AND p.minutes >= 30 {cond}
                            ORDER BY m.date_utc""", args).fetchall()
    latest = max((r[2] for r in rows), default=None)
    by = defaultdict(list)
    for pid, team, date, mins, v, rating in rows:
        by[pid].append((date, team, mins, v, rating))
    out = {}
    for pid, apps in by.items():
        if len(apps) < FORM_WINDOW + FORM_BASELINE:
            continue
        # only players still playing: an appearance in the last 45 days of data
        if latest and _days(apps[-1][0], latest) > 45:
            continue
        rate = lambda xs: 90 * sum(a[3] for a in xs) / sum(a[2] for a in xs)
        recent, hist = apps[-FORM_WINDOW:], apps[:-FORM_WINDOW][-60:]
        spells = [rate(hist[i:i + FORM_WINDOW]) for i in range(len(hist) - FORM_WINDOW + 1)]
        base, sd = float(np.mean(spells)), float(np.std(spells))
        if base < min_base or sd < 1e-6:
            continue                       # defenders and holding players: xG + xA is the wrong yardstick
        r = rate(recent)
        z = (r - base) / sd
        status = "rising" if z >= FORM_FLAG else "fading" if z <= -FORM_FLAG else "steady"
        out[pid] = {"player_id": pid, "team_id": apps[-1][1], "recent": round(r, 2), "base": round(base, 2),
                    "z": round(z, 2), "status": status, "flag": abs(z) >= 2,
                    "spark": [round(90 * a[3] / a[2], 2) for a in apps[-10:]],
                    "rating_recent": _mean([a[4] for a in recent]), "rating_base": _mean([a[4] for a in hist])}
    return out


def _mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def _days(a, b):
    from datetime import datetime
    f = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")[:19])
    return (f(b) - f(a)).days


def form_note(f):
    """One clause for a preview: only when the spell is out of the ordinary."""
    if not f or f["status"] == "steady":
        return None
    word = "hot spell" if f["status"] == "rising" else "quiet spell"
    return f"{word}: {f['recent']:.2f} xG + xA per 90 over his last {FORM_WINDOW} against {f['base']:.2f} normally"


# ------------------------------------------------------------------ for the site

def site_data(conn, names, team_names):
    """players.json: every profiled player with percentiles, style, look-alikes and form; plus the form board."""
    profiles = load_profiles(conn)
    scout = Scout(profiles)
    form = form_index(conn)
    dob = dict(conn.execute("SELECT player_id, date_of_birth FROM players WHERE date_of_birth IS NOT NULL").fetchall())
    from datetime import date
    today = date.today()
    def age(pid):
        d = dob.get(pid)
        if not d:
            return None
        y, m_, dd = map(int, d[:10].split("-"))
        return today.year - y - ((today.month, today.day) < (m_, dd))
    players = []
    for pid, p in profiles.items():
        league = scout.similar(pid, 5, exclude_team=p["team_id"])
        squad = scout.similar(pid, 2, team_id=p["team_id"])
        for s in league + squad:
            s["name"] = names.get(s["player_id"], "?")
            s["team_id"] = profiles[s["player_id"]]["team_id"]
            s["style"] = scout.style_of(s["player_id"])
            s["because"] = scout.why_similar(pid, s["player_id"])
        players.append({
            "player_id": pid, "name": names.get(pid, "?"), "team_id": p["team_id"], "pos": p["pos"],
            "minutes": p["minutes"], "apps": p["apps"], "style": scout.style_of(pid), "age": age(pid),
            "per90": {k: (round(v, 2) if v is not None else None) for k, v in p["per90"].items()},
            "pct": (pc := scout.percentiles(pid)), "dna": dna(pc), "like": league, "squad_like": squad,
            "form": form.get(pid),
        })
    gks = load_gk_profiles(conn)
    for pid, p in gks.items():
        pc = gk_percentiles(gks, pid)
        d = dna(pc, GK_DNA)
        like = gk_similar(gks, pid, 5, exclude_team=p["team_id"])
        squad = gk_similar(gks, pid, 2, team_id=p["team_id"])
        for x in like + squad:
            x["name"] = names.get(x["player_id"], "?")
            x["team_id"] = gks[x["player_id"]]["team_id"]
            x["because"] = []
        players.append({"player_id": pid, "name": names.get(pid, "?"), "team_id": p["team_id"], "pos": "GK", "minutes": p["minutes"], "apps": p["apps"],
                        "style": gk_style(d), "age": age(pid), "per90": {k: (round(v, 2) if v is not None else None) for k, v in p["per90"].items()},
                        "pct": pc, "dna": d, "like": like, "squad_like": squad, "form": None})
    for pl in players:
        for x in pl["like"] + pl["squad_like"]:
            x.setdefault("style", next((q["style"] for q in players if q["player_id"] == x["player_id"]), ""))
    cards(players)
    for pl in players:
        pl["report"] = report(pl, players)
    players.sort(key=lambda x: -x["minutes"])
    styles = Counter(scout.style_names[l] for l in scout.labels)
    board = [f | {"name": names.get(f["player_id"], "?")} for f in form.values() if f["status"] != "steady"]
    rising = sorted([f for f in board if f["status"] == "rising"], key=lambda f: -f["z"])[:6]
    fading = sorted([f for f in board if f["status"] == "fading"], key=lambda f: f["z"])[:6]
    return {"stats": [{"key": k, "label": l, "kind": kind} for k, _, l, kind in STATS],
            "dna": [{"key": k, "label": l, "stats": st} for k, l, st in DNA],
            "gk": {"stats": [{"key": k, "label": l, "kind": kind} for k, _, l, kind in GK_STATS],
                   "dna": [{"key": k, "label": l, "stats": st} for k, l, st in GK_DNA],
                   "card_attrs": [{"key": a, "strand": k} for a, k in CARD_ATTRS_GK], "count": len(gks)},
            "card_scale": [CARD_LOW, CARD_HIGH], "card_attrs": [{"key": a, "strand": k} for a, k in CARD_ATTRS],
            "styles": dict(styles.most_common()), "players": players,
            "form": {"rising": rising, "fading": fading, "window": FORM_WINDOW, "checked": len(form)},
            "seasons": list(SEASONS), "min_minutes": MIN_MINUTES}


if __name__ == "__main__":
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    profiles = load_profiles(conn)
    scout = Scout(profiles)
    print(len(profiles), "profiles")
    for c, nm in enumerate(scout.style_names):
        members = [names.get(p, "?") for p, l in zip(scout.ids, scout.labels) if l == c]
        top = sorted(zip(SIM_KEYS, scout.centroids[c]), key=lambda kv: -kv[1])[:4]
        print(f"\n{nm} ({len(members)}): top {[(k, round(v, 1)) for k, v in top]}\n  {', '.join(members[:12])}")
    by_name = {v: k for k, v in names.items()}
    for who in ("Bukayo Saka", "Rodri", "Declan Rice", "Virgil van Dijk", "Erling Haaland"):
        pid = by_name.get(who)
        if pid in profiles:
            print(f"\n{who} [{scout.style_of(pid)}]:",
                  [(names[s['player_id']], s['sim'], scout.why_similar(pid, s['player_id'])) for s in scout.similar(pid, 4)])
    f = form_index(conn)
    print("\nform: checked", len(f))
    for s in ("rising", "fading"):
        print(s, [(names[x["player_id"]], x["recent"], x["base"], x["z"]) for x in sorted(f.values(), key=lambda x: -x["z"] if s == "rising" else x["z"]) if x["status"] == s][:6])
