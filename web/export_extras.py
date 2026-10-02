"""The line-up layer of the export: roles and best positions, zone control, partnerships,
goalkeepers, the round in tactics, the managers' shapes and the live desk's leaders.

Run as part of `python -m web.export`, or on its own to refresh just these files from the
cached data (no API calls, about a minute):

    python -m web.export_extras
"""
import json
import time
from collections import defaultdict
from pathlib import Path

from analysis import lineup_roles as LR
from ingest import db
from ingest.constants import SEASONS

OUT = Path(__file__).resolve().parent / "data"


def enrich(conn, pdata, tac, desk_data, index):
    """Adds the line-up layer to players.json, tactics.json, desk.json and index.json in place."""
    names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    page = {m["id"]: m["page"] for m in index["matches"]}
    B = LR.build(conn)
    roles = LR.role_report(B)
    zc = LR.zone_control(conn, B)
    pairs = LR.partnerships(conn, B, current=max(SEASONS))
    by_pid = {p["player_id"]: p for p in pdata["players"]}
    mine = defaultdict(list)
    for x in pairs:
        mine[x["a"]].append(x)
        mine[x["b"]].append(x)
    for pl in pdata["players"]:
        pid = pl["player_id"]
        pl["roles"] = roles.get(pid)
        c = zc.get(pid)
        if c:
            for mm in c["matches"]:
                mm["page"] = page.get(mm.pop("match_id"))
        pl["control"] = c
        ps = sorted(mine.get(pid, []), key=lambda x: -x["chemistry"])
        pl["partners"] = [{**{k: v for k, v in x.items() if k not in ("a", "b")}, "id": x["b"] if x["a"] == pid else x["a"],
                           "name": names.get(x["b"] if x["a"] == pid else x["a"], "?")} for x in ps[:4] + ([ps[-1]] if len(ps) > 4 and ps[-1]["chemistry"] < 0 else [])]
    duo = lambda x: {**x, "a_name": names.get(x["a"], "?"), "b_name": names.get(x["b"], "?"),
                     "profiled": [x["a"] in by_pid, x["b"] in by_pid]}
    pdata["duos"] = {"chemistry": [duo(x) for x in sorted(pairs, key=lambda x: -x["chemistry"])[:12]],
                     "goals": [duo(x) for x in sorted(pairs, key=lambda x: (-x["goal_links"], -x["chemistry"]))[:6] if x["goal_links"]],
                     "n": len(pairs), "min_minutes": LR.PAIR_MIN}
    pdata["role_names"] = LR.ROLE_NAMES

    # managers: the shapes he picks, slot by slot, and who he moves between roles
    shapes = LR.manager_shapes(conn, B, names)
    for m in desk_data["managers"]:
        s = shapes.get(m["coach_id"])
        if s:
            for sh in m["shapes"]:
                sh["detail"] = s["shapes"].get(sh["formation"])
            m["movers"] = s["movers"]

    # the round in tactics
    from analysis import tactics
    tac["round"] = tactics.round_report(conn, max(SEASONS))
    if tac["round"]:
        for k in ("rogue", "surprises"):
            for x in tac["round"][k]:
                x["page"] = page.get(x["match_id"])

    # the live desk on the home page: who leads at what, from the same cards and form board
    cur = [p for p in pdata["players"] if p.get("card")]
    best = lambda pos, key: max((p for p in cur if p["pos"] in pos), key=key, default=None)
    pick = lambda p, what, value: p and {"player_id": p["player_id"], "name": p["name"], "team_id": p["team_id"], "what": what, "value": value}
    att = best(("FWD",), lambda p: p["card"]["overall"])
    cre = best(("MID", "FWD"), lambda p: (p["per90"].get("xa") or 0) + 0.1 * (p["per90"].get("chances") or 0))
    mid = best(("MID",), lambda p: p["card"]["overall"])
    dfn = best(("DEF",), lambda p: p["card"]["overall"])
    gk = best(("GK",), lambda p: p["card"]["overall"])
    form = (pdata.get("form") or {}).get("rising") or []
    index["desk"] = {"leaders": [x for x in [
        pick(att, "Best forward", f"{att['card']['overall']} card"),
        pick(cre, "Best creator", f"{cre['per90']['xa']:.2f} xA/90") if cre else None,
        pick(mid, "Best midfielder", f"{mid['card']['overall']} card"),
        pick(dfn, "Best defender", f"{dfn['card']['overall']} card"),
        pick(gk, "Best keeper", f"{gk['per90'].get('prevented', 0):+.2f} prevented/90") if gk else None,
        pick(by_pid.get(form[0]["player_id"]) or {"player_id": form[0]["player_id"], "name": form[0]["name"], "team_id": form[0]["team_id"]}, "Hottest form", f"{form[0]['recent']:.2f} xG+xA/90") if form else None,
    ] if x],
        "duo": pdata["duos"]["chemistry"][0] if pdata["duos"]["chemistry"] else None,
        "rogue": tac["round"]["rogue"][0] if tac.get("round") and tac["round"]["rogue"] else None}


def patch_layouts(index):
    """Where every starter lined up (FotMob's line-up slot) on each played match page, for the
    ratings pitch and the replay line-ups."""
    from ingest import sources
    n = 0
    for m in index["matches"]:
        if m["status"] != "finished":
            continue
        f = OUT / "matches" / f"{m['page']}.json"
        if not f.exists():
            continue
        R = LR.match_roles(sources.match_details(m["id"]))
        if not R:
            continue
        rep = json.loads(f.read_text())
        slots = {pid: s for Rt in R.values() for pid, s in Rt["slots"].items()}
        for p in rep.get("players") or []:
            s = slots.get(p["player_id"])
            if s:
                p.update({"x": s["x"], "y": s["y"], "role": s["role"]})
        f.write_text(json.dumps(rep, separators=(",", ":")))
        n += 1
    return n


def main():
    t0 = time.time()
    conn = db.connect()
    from analysis import players as P, heat
    load = lambda n: json.loads((OUT / n).read_text())
    index, tac, desk_data = load("index.json"), load("tactics.json"), load("desk.json")
    teams = {int(k): v for k, v in index["teams"].items()} if isinstance(index["teams"], dict) else index["teams"]
    pdata = P.site_data(conn, dict(conn.execute("SELECT player_id, name FROM players").fetchall()), teams)
    heat_players, _ = heat.season_heat(conn)
    for pl in pdata["players"]:
        pl["heat"] = heat_players.get(pl["player_id"])
    enrich(conn, pdata, tac, desk_data, index)
    from web.export import write
    for n, obj in (("players.json", pdata), ("tactics.json", tac), ("desk.json", desk_data), ("index.json", index)):
        write(OUT / n, obj)
    print(f"line-up layer written, {patch_layouts(index)} match pages given line-up positions, in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
