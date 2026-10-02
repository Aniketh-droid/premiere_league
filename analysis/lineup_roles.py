"""What the line-ups and touch maps say beyond the box score.

  * Roles. Every starter's role in every match (centre-back, holding midfielder, winger...),
    read from the formation and the slot FotMob draws him in. The same player can be a
    holding midfielder in a 4-2-3-1 and a centre-back in a back three.
  * Role report. For each player and role: how much of the game his side controlled when he
    started there (share of the xG and of the ball), set against what the opponent's strength
    predicted. Opponent strength is each club's season xG for and against per game, so
    controlling 55% of the chances against Arsenal counts for more than against a side that
    concedes plenty. The best role is the one with the most control over expectation.
  * Zone control. From the touch maps: the share of his side's touches a player takes, overall
    and zone by zone, and match by match.
  * Partnerships. For every pair of team-mates: the side's xG difference and momentum per 90
    while both were on the pitch, against all other minutes, shrunk towards zero until the pair
    has played a good while together; plus goals one made for the other. FotMob publishes no
    pass-by-pass data, so passes between the two are not counted.
  * Shapes. For each manager and formation: who played in each slot, where the slot is drawn,
    and where its players actually had the ball.

    python -m analysis.lineup_roles        # print a few players' roles and the best partnerships
"""
import sqlite3
from collections import Counter, defaultdict
from itertools import combinations

import numpy as np

from ingest import sources
from ingest.constants import DB_PATH, SEASONS

ROLE_NAMES = {"GK": "Goalkeeper", "CB": "Centre-back", "FB": "Full-back", "WB": "Wing-back", "DM": "Holding midfield",
              "CM": "Central midfield", "AM": "Attacking midfield", "W": "Wide forward", "WM": "Wide midfield", "ST": "Striker"}
MIN_ROLE_STARTS = 3
PAIR_MIN = 450               # minutes together before a partnership is scored
PAIR_SHRINK = 900            # minutes at which the estimate counts half


# ------------------------------------------------------------------ roles from formation and slot

def _line_roles(i, n, k, lines, members):
    """Role for each member (sorted left to right) of line i of n, size k."""
    ends = lambda inner, outer: [outer if j in (0, k - 1) else inner for j in range(k)]
    if i == 0:
        return ["CB"] * k if k <= 3 else ends("CB", "FB" if k == 4 else "WB")
    if i == n - 1:
        return ["ST"] * k if k <= 2 else ends("ST", "W")
    back3 = lines[0] == 3
    if n == 3:                                      # a single midfield line
        if k <= 2:
            return ["DM"] * k
        if k == 3:
            ys = [m[1] for m in members]
            deep = min(range(3), key=lambda j: ys[j])
            return ["DM" if j == deep and sorted(ys)[1] - ys[j] > 0.03 else "CM" for j in range(3)]
        return ends("CM", "WB" if back3 else "WM")
    if i == 1:                                      # the deeper of two or more midfield lines
        if k <= 2:
            return ["DM"] * k
        if k == 3:
            return ["CM"] * 3
        return ends("CM", "WB" if back3 else "WM")
    if k <= 2:
        return ["AM"] * k
    return ends("AM" if k == 3 else "CM", "W")


def match_roles(d):
    """{team_id: {"formation", "slots": {player_id: {"role", "slot", "x", "y"}}}} for one match's starters."""
    out = {}
    lu = (d or {}).get("content", {}).get("lineup") or {}
    for side in ("homeTeam", "awayTeam"):
        T = lu.get(side)
        if not T or not T.get("starters"):
            continue
        st = T["starters"]
        lay = lambda p: (p.get("horizontalLayout") or {})
        slots = {}
        gk = min(st, key=lambda p: lay(p).get("x", 1))
        slots[gk["id"]] = {"role": "GK", "slot": gk.get("positionId"), "x": lay(gk).get("x"), "y": lay(gk).get("y")}
        outfield = sorted([p for p in st if p is not gk], key=lambda p: (lay(p).get("x", 0), lay(p).get("y", 0)))
        try:
            lines = [int(x) for x in (T.get("formation") or "").split("-")]
        except ValueError:
            lines = []
        if sum(lines) != len(outfield):             # no usable formation: cut lines where the depth jumps
            xs = [lay(p).get("x", 0) for p in outfield]
            lines, run = [], 1
            for a, b in zip(xs, xs[1:]):
                if b - a > 0.05:
                    lines.append(run); run = 1
                else:
                    run += 1
            lines.append(run)
        pos = 0
        for i, k in enumerate(lines):
            members = sorted(outfield[pos:pos + k], key=lambda p: lay(p).get("y", 0))
            roles = _line_roles(i, len(lines), k, lines, [(lay(p).get("y", 0), lay(p).get("x", 0)) for p in members])
            for p, r in zip(members, roles):
                slots[p["id"]] = {"role": r, "slot": p.get("positionId"), "x": lay(p).get("x"), "y": lay(p).get("y")}
            pos += k
        out[T["id"]] = {"formation": T.get("formation"), "slots": slots}
    return out


# ------------------------------------------------------------------ the per-match table everything else reads

def _matches(conn, seasons):
    ph = ",".join("?" * len(seasons))
    cur = conn.execute(f"""SELECT match_id, season, date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft,
                           home_xg, away_xg FROM matches WHERE status='finished' AND season IN ({ph}) ORDER BY date_utc""", seasons)
    cols = [c[0] for c in cur.description]
    return [dict(zip(cols, r)) for r in cur]


def _strength(ms):
    """Season xG for and against per game for every club, and the home edge, for opponent adjustment."""
    acc = defaultdict(lambda: [0.0, 0.0, 0])
    home, away = [], []
    for m in ms:
        if m["home_xg"] is None:
            continue
        for t, f, a in ((m["home_team_id"], m["home_xg"], m["away_xg"]), (m["away_team_id"], m["away_xg"], m["home_xg"])):
            A = acc[(m["season"], t)]
            A[0] += f; A[1] += a; A[2] += 1
        home.append(m["home_xg"]); away.append(m["away_xg"])
    edge = (np.mean(home) / np.mean(away)) ** 0.5 if home else 1.0
    return {k: (v[0] / v[2], v[1] / v[2]) for k, v in acc.items() if v[2]}, edge


def expected_share(S, edge, season, team, opp, home):
    """The share of the xG a side would expect against this opponent, from both clubs' season rates."""
    a, b = S.get((season, team)), S.get((season, opp))
    if not a or not b:
        return 0.5
    mine = a[0] * b[1] * (edge if home else 1 / edge)
    theirs = b[0] * a[1] * (1 / edge if home else edge)
    return mine / (mine + theirs)


def build(conn, seasons=SEASONS):
    """One pass over the shown seasons' matches: roles, control, touches, stints."""
    ms = _matches(conn, list(seasons))
    S, edge = _strength(ms)
    poss = {(r[0], r[1]): r[2] for r in conn.execute("SELECT match_id, team_id, possession_pct FROM match_team_stats")}
    shots = defaultdict(list)
    for mid, t, minute, xg in conn.execute("SELECT match_id, team_id, minute, xg FROM shots WHERE xg IS NOT NULL"):
        shots[mid].append((min(minute or 0, 95), t, xg))
    subs = defaultdict(list)
    for mid, t, minute, o, i in conn.execute("SELECT match_id, team_id, minute, player_out_id, player_in_id FROM substitutions"):
        subs[mid].append((minute or 0, t, o, i))
    reds = defaultdict(list)
    for mid, t, minute, pid in conn.execute("SELECT match_id, team_id, minute, player_id FROM cards WHERE lower(card_type) LIKE '%red%'"):
        reds[mid].append((minute or 0, t, pid))
    starters = defaultdict(lambda: defaultdict(set))
    for mid, t, pid, s in conn.execute("SELECT match_id, team_id, player_id, starter FROM match_lineups"):
        if s:
            starters[mid][t].add(pid)

    rows, stints, shapes = [], [], []
    for m in ms:
        mid, h, a = m["match_id"], m["home_team_id"], m["away_team_id"]
        d = sources.match_details(mid)
        if not d:
            continue
        R = match_roles(d)
        hm = sources.heatmap(mid) or {}
        mom = [x.get("value") or 0 for x in ((d["content"].get("momentum") or {}).get("main") or {}).get("data") or []]
        team_touch = defaultdict(int)
        for pid, pts in hm.items():
            for t, Rt in R.items():
                if pid in Rt["slots"] or pid in starters[mid].get(t, ()):
                    team_touch[t] += len(pts)
        for t, opp, home, gf, ga in ((h, a, True, m["home_goals_ft"], m["away_goals_ft"]), (a, h, False, m["away_goals_ft"], m["home_goals_ft"])):
            xf, xa = (m["home_xg"], m["away_xg"]) if home else (m["away_xg"], m["home_xg"])
            share = xf / (xf + xa) if xf is not None and (xf + xa) > 0 else None
            exp = expected_share(S, edge, m["season"], t, opp, home)
            Rt = R.get(t)
            if not Rt:
                continue
            shapes.append({"match_id": mid, "team_id": t, "formation": Rt["formation"], "slots": Rt["slots"],
                           "touch": {pid: (float(np.mean([p[0] for p in hm[pid]])) / 105, float(np.mean([p[1] for p in hm[pid]])) / 68)
                                     for pid in Rt["slots"] if hm.get(pid)}})
            for pid, s in Rt["slots"].items():
                rows.append({"match_id": mid, "season": m["season"], "date": m["date_utc"], "team_id": t, "opp": opp, "home": home,
                             "player_id": pid, "role": s["role"], "formation": Rt["formation"], "xg_share": share, "exp": exp,
                             "poss": poss.get((mid, t)), "pts": 3 if gf > ga else 1 if gf == ga else 0,
                             "touch_share": len(hm[pid]) / team_touch[t] if hm.get(pid) and team_touch.get(t) else None})
        # stints: stretches with the same players on, for partnerships
        on = {t: set(starters[mid].get(t, ())) for t in (h, a)}
        end = max(90, max((x[0] for x in shots[mid]), default=90) + 1)
        events = sorted([(mi, 0, t, o, i) for mi, t, o, i in subs[mid]] + [(mi, 1, t, p, None) for mi, t, p in reds[mid]], key=lambda e: e[:2])
        prev = 0
        for mi, kind, t, o, i in events + [(end, 2, None, None, None)]:
            mi = min(mi, end)
            if mi > prev:
                seg_mom = mom[prev:mi] if mom else []
                for tt, oo, sign in ((h, a, 1), (a, h, -1)):
                    stints.append({"match_id": mid, "season": m["season"], "team_id": tt, "on": frozenset(on[tt]), "minutes": mi - prev,
                                   "xgf": sum(x for sm, st, x in shots[mid] if st == tt and prev <= sm < mi),
                                   "xga": sum(x for sm, st, x in shots[mid] if st == oo and prev <= sm < mi),
                                   "mom": sign * sum(seg_mom), "mom_n": len(seg_mom)})
                prev = mi
            if t in on:
                on[t].discard(o)
                if kind == 0 and i:
                    on[t].add(i)
    return {"rows": rows, "stints": stints, "shapes": shapes, "matches": ms}


# ------------------------------------------------------------------ per-player role report

def role_report(B):
    by = defaultdict(lambda: defaultdict(list))
    for r in B["rows"]:
        by[r["player_id"]][r["role"]].append(r)
    out = {}
    for pid, roles in by.items():
        items = []
        for role, rs in roles.items():
            sh = [r for r in rs if r["xg_share"] is not None]
            ts = [r["touch_share"] for r in rs if r["touch_share"] is not None]
            items.append({
                "role": role, "name": ROLE_NAMES[role], "starts": len(rs),
                "formations": [f for f, _ in Counter(r["formation"] for r in rs).most_common(3)],
                "xg_share": round(float(np.mean([r["xg_share"] for r in sh])), 3) if sh else None,
                "expected": round(float(np.mean([r["exp"] for r in sh])), 3) if sh else None,
                "over": round(float(np.mean([r["xg_share"] - r["exp"] for r in sh])), 3) if sh else None,
                "poss": round(float(np.mean([r["poss"] for r in rs if r["poss"] is not None])), 1) if any(r["poss"] is not None for r in rs) else None,
                "ppg": round(sum(r["pts"] for r in rs) / len(rs), 2),
                "touch_share": round(float(np.mean(ts)), 3) if ts else None,
            })
        items.sort(key=lambda x: -x["starts"])
        ok = [x for x in items if x["starts"] >= MIN_ROLE_STARTS and x["over"] is not None]
        best = max(ok, key=lambda x: x["over"])["role"] if len(ok) >= 2 else None
        out[pid] = {"roles": items, "best": best}
    return out


# ------------------------------------------------------------------ zone control from the touch maps

def zone_control(conn, B, names_by_page=None, rows_n=14, cols_n=21):
    """Share of his side's touches each player takes: overall, by zone (season), and per match."""
    team_of = defaultdict(dict)
    for r in B["rows"]:
        team_of[r["match_id"]][r["player_id"]] = r["team_id"]
    for mid, t, pid in conn.execute("SELECT match_id, team_id, player_id FROM match_lineups"):
        team_of[mid].setdefault(pid, t)
    mine = defaultdict(lambda: np.zeros((rows_n, cols_n)))
    team = defaultdict(lambda: np.zeros((rows_n, cols_n)))
    per_match = defaultdict(list)
    meta = {m["match_id"]: m for m in B["matches"]}
    for mid in meta:
        hm = sources.heatmap(mid)
        if not hm:
            continue
        grids = {}
        for pid, pts in hm.items():
            g = np.zeros((rows_n, cols_n))
            for x, y in pts:
                g[min(rows_n - 1, int(y / 68 * rows_n)), min(cols_n - 1, int(x / 105 * cols_n))] += 1
            grids[pid] = g
        tg = defaultdict(lambda: np.zeros((rows_n, cols_n)))
        for pid, g in grids.items():
            t = team_of[mid].get(pid)
            if t:
                tg[t] += g
        for pid, g in grids.items():
            t = team_of[mid].get(pid)
            if not t or g.sum() < 15:
                continue
            mine[pid] += g
            team[pid] += tg[t]
            share = g.sum() / tg[t].sum()
            # his zone: the third and channel where he had most of the ball, and his share of his side's touches there
            band = np.array_split(np.arange(rows_n), 3)
            zz = np.array([[g[b][:, c * 7:(c + 1) * 7].sum() for c in range(3)] for b in band])
            tz = np.array([[tg[t][b][:, c * 7:(c + 1) * 7].sum() for c in range(3)] for b in band])
            bi, ci = np.unravel_index(np.argmax(zz), zz.shape)
            m = meta[mid]
            per_match[pid].append({"match_id": mid, "date": m["date_utc"][:10], "team_id": t,
                                   "opp": m["away_team_id"] if t == m["home_team_id"] else m["home_team_id"], "home": t == m["home_team_id"],
                                   "share": round(float(share), 3), "touches": int(g.sum()),
                                   "zone": [["left", "centre", "right"][bi], ["own third", "middle third", "final third"][ci]],
                                   "zone_share": round(float(zz[bi, ci] / max(1, tz[bi, ci])), 3)})
    out = {}
    for pid, g in mine.items():
        T = team[pid]
        if len(per_match[pid]) < 3:
            continue
        share = np.where(T >= max(12, T.sum() / 300), g / np.maximum(T, 1), 0)   # zones his side barely uses are left blank
        out[pid] = {"share": round(float(g.sum() / T.sum()), 3),
                    "grid": [[round(float(100 * v)) for v in r] for r in share],
                    "matches": sorted(per_match[pid], key=lambda x: x["date"])[-10:],
                    "n": len(per_match[pid])}
    return out


# ------------------------------------------------------------------ partnerships

def partnerships(conn, B, current=None):
    """Every pair of team-mates with enough minutes together.

    Chemistry is the interaction: (both on) - (only A) - (only B) + (neither), on the side's xG
    difference per 90. It is what the pair adds beyond each player's own effect, so a side that is
    simply better with its regulars fit does not count as a partnership. Each cell is shrunk
    towards the side's average until it has plenty of minutes. Momentum is read the same way."""
    tot = defaultdict(lambda: np.zeros(5))            # per team: minutes, xgf, xga, mom, mom_n
    solo = defaultdict(lambda: np.zeros(5))           # per (team, player): minutes on
    pair = defaultdict(lambda: np.zeros(5))
    recent = set()
    for s in B["stints"]:
        v = np.array([s["minutes"], s["xgf"], s["xga"], s["mom"], s["mom_n"]], dtype=float)
        tot[s["team_id"]] += v
        for p in s["on"]:
            solo[(s["team_id"], p)] += v
        for a, b in combinations(sorted(s["on"]), 2):
            pair[(s["team_id"], a, b)] += v
            if current and s["season"] == current:
                recent.add((s["team_id"], a, b))
    links = Counter()
    ids = {m["match_id"] for m in B["matches"]}
    for mid, t, sc, asst in conn.execute("SELECT match_id, team_id, scorer_id, assist_id FROM goals WHERE NOT is_own_goal AND assist_id IS NOT NULL"):
        if mid in ids:
            links[(t, *sorted((sc, asst)))] += 1

    def rate(v, team, k=PAIR_SHRINK / 3):
        """xG difference and momentum per 90 in a cell, pulled towards the side's average until it has k minutes."""
        T = tot[team]
        base_gd, base_m = 90 * (T[1] - T[2]) / T[0], T[3] / max(1, T[4])
        if v[0] <= 0:
            return base_gd, base_m
        w = v[0] / (v[0] + k)
        return w * 90 * (v[1] - v[2]) / v[0] + (1 - w) * base_gd, w * v[3] / max(1, v[4]) + (1 - w) * base_m

    out = []
    for (t, a, b), both in pair.items():
        if both[0] < PAIR_MIN or (current and (t, a, b) not in recent):
            continue
        only_a, only_b = solo[(t, a)] - both, solo[(t, b)] - both
        neither = tot[t] - solo[(t, a)] - solo[(t, b)] + both
        (gb, mb), (ga, ma), (gB, mB), (gn, mn) = (rate(c, t) for c in (both, only_a, only_b, neither))
        w = both[0] / (both[0] + PAIR_SHRINK)
        rest = tot[t] - both
        out.append({"team_id": t, "a": a, "b": b, "minutes": int(both[0]),
                    "apart": [int(only_a[0]), int(only_b[0]), int(neither[0])],
                    "chemistry": round(w * (gb - ga - gB + gn), 3),
                    "xgd_with": round(90 * (both[1] - both[2]) / both[0], 2),
                    "xgd_rest": round(90 * (rest[1] - rest[2]) / rest[0], 2) if rest[0] > 90 else None,
                    "xgf_with": round(90 * both[1] / both[0], 2), "xga_with": round(90 * both[2] / both[0], 2),
                    "mom_with": round(both[3] / max(1, both[4]), 1), "mom_lift": round(w * (mb - ma - mB + mn), 1),
                    "goal_links": links.get((t, a, b), 0)})
    return out


# ------------------------------------------------------------------ shapes per manager and formation

def manager_shapes(conn, B, names):
    coach = {(r[0], r[1]): r[2] for r in conn.execute("SELECT match_id, team_id, coach_id FROM match_coaches")}
    by = defaultdict(lambda: defaultdict(list))
    for s in B["shapes"]:
        c = coach.get((s["match_id"], s["team_id"]))
        if c and s["formation"]:
            by[c][s["formation"]].append(s)
    rows_by = defaultdict(lambda: defaultdict(Counter))
    for r in B["rows"]:
        c = coach.get((r["match_id"], r["team_id"]))
        if c:
            rows_by[c][r["player_id"]][r["role"]] += 1
    out = {}
    for c, forms in by.items():
        shp = {}
        for f, games in forms.items():
            if len(games) < 2:
                continue
            slots = defaultdict(lambda: {"x": [], "y": [], "tx": [], "ty": [], "who": Counter(), "role": Counter()})
            for g in games:
                for pid, s in g["slots"].items():
                    S = slots[s["slot"]]
                    S["x"].append(s["x"]); S["y"].append(s["y"]); S["who"][pid] += 1; S["role"][s["role"]] += 1
                    if pid in g["touch"]:
                        S["tx"].append(g["touch"][pid][0]); S["ty"].append(g["touch"][pid][1])
            shp[f] = {"games": len(games), "slots": [{
                "slot": k, "role": v["role"].most_common(1)[0][0], "x": round(float(np.mean(v["x"])), 3), "y": round(float(np.mean(v["y"])), 3),
                "tx": round(float(np.mean(v["tx"])), 3) if v["tx"] else None, "ty": round(float(np.mean(v["ty"])), 3) if v["ty"] else None, "touch_n": len(v["tx"]),
                "players": [{"id": p, "name": names.get(p, "?"), "n": n} for p, n in v["who"].most_common(3)]} for k, v in slots.items()]}
        movers = []
        for pid, roles in rows_by[c].items():
            if len(roles) >= 2 and sum(roles.values()) >= 4:
                movers.append({"id": pid, "name": names.get(pid, "?"), "roles": [{"role": r, "name": ROLE_NAMES[r], "n": n} for r, n in roles.most_common()]})
        movers.sort(key=lambda x: -sum(r["n"] for r in x["roles"]))
        out[c] = {"shapes": shp, "movers": movers[:8]}
    return out


if __name__ == "__main__":
    conn = sqlite3.connect(DB_PATH)
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    B = build(conn)
    print(len(B["rows"]), "starts", len(B["stints"]), "stints")
    rr = role_report(B)
    by_name = {v: k for k, v in names.items()}
    for who in ("Declan Rice", "Bukayo Saka", "Virgil van Dijk", "Ben White", "Jurriën Timber"):
        p = by_name.get(who)
        if p in rr:
            print(who, rr[p]["best"], [(x["role"], x["starts"], x["xg_share"], x["expected"], x["over"]) for x in rr[p]["roles"]])
    P = partnerships(conn, B, current=max(SEASONS))
    print(len(P), "pairs")
    for x in sorted(P, key=lambda x: -x["chemistry"])[:10] + sorted(P, key=lambda x: x["chemistry"])[:3]:
        print(names[x["a"]], "+", names[x["b"]], x["minutes"], x["apart"], x["chemistry"], x["xgd_with"], x["mom_lift"], x["goal_links"])
