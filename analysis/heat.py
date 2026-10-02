"""Season touch maps: FotMob's per-match player heatmaps summed into one map per player and
per club, plus the league's average club map to compare against.

Each match heatmap is a cloud of touch points (metres on a 105 x 68 pitch, attacking left
to right for both sides). They are binned onto a 14 x 21 grid. Player maps are shares of
his own touches (so a sub and a starter compare), club maps are touches per game in each
cell (so a side's territory can be set against the league average cell by cell).

FotMob publishes these for most 2026/27 matches and few 2025/26 ones; every map says how
many matches it is built from.
"""
from collections import defaultdict

from ingest import sources
from ingest.constants import SEASONS

ROWS, COLS = 14, 21


def _grid():
    return [[0.0] * COLS for _ in range(ROWS)]


def _add(g, pts):
    for x, y in pts:
        g[min(ROWS - 1, int(y / 68 * ROWS))][min(COLS - 1, int(x / 105 * COLS))] += 1


def season_heat(conn, seasons=SEASONS):
    team_of = {}
    for mid, pid, tid in conn.execute("SELECT match_id, player_id, team_id FROM match_lineups"):
        team_of[(mid, pid)] = tid
    players = defaultdict(lambda: {"grid": _grid(), "matches": 0, "touches": 0})
    teams = defaultdict(lambda: defaultdict(lambda: {"grid": _grid(), "matches": set()}))
    covered = defaultdict(int)
    for mid, season in conn.execute(
            f"SELECT match_id, season FROM matches WHERE status = 'finished' AND season IN ({','.join('?' * len(seasons))})", list(seasons)):
        hm = sources.heatmap(mid)
        if not hm:
            continue
        covered[season] += 1
        for pid, pts in hm.items():
            if not pts:
                continue
            P = players[pid]
            _add(P["grid"], pts)
            P["matches"] += 1
            P["touches"] += len(pts)
            tid = team_of.get((mid, pid))
            if tid:
                T = teams[season][tid]
                _add(T["grid"], pts)
                T["matches"].add(mid)
    out_players = {}
    for pid, P in players.items():
        if P["matches"] < 3:
            continue
        top = max(max(r) for r in P["grid"]) or 1
        out_players[pid] = {"grid": [[round(99 * v / top) for v in r] for r in P["grid"]], "matches": P["matches"],
                            "touches_pg": round(P["touches"] / P["matches"], 1)}
    out_teams = {}
    for season, ts in teams.items():
        per = {}
        for tid, T in ts.items():
            n = len(T["matches"])
            if n < 2:
                continue
            per[str(tid)] = {"grid": [[round(v / n, 2) for v in r] for r in T["grid"]], "matches": n}
        if per:
            avg = _grid()
            for v in per.values():
                for i in range(ROWS):
                    for j in range(COLS):
                        avg[i][j] += v["grid"][i][j] / len(per)
            out_teams[season] = {"teams": per, "league": [[round(v, 2) for v in r] for r in avg], "matches": covered[season]}
    return out_players, out_teams
