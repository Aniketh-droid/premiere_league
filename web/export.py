"""Export epl.db + model outputs to static JSON for the MATCHTEXT album.

    python -m web.export          (from repo root; no API calls)
    python -m http.server -d web  then open http://localhost:8000

Every match gets data/matches/<n>.json; n is an internal id (110-489 for
2025/26 and 500-879 for 2026/27, in kickoff order) used in #m/<n> links.
"""
import json
from collections import defaultdict
import time
from pathlib import Path

import numpy as np

from analysis.match_report import League, PreMatch, played_report, season_snapshots, upcoming_report
from backtest.walk_forward import BACKTEST_SEASONS, backtest_matches
from analysis.club_facts import COLOURS
from analysis.provenance import match_checks, calibration, provenance
from ingest import db
from ingest.constants import CURRENT_SEASON, PREVIOUS_SEASON, SEASONS
from models.poisson_baseline import DEFAULT_RIDGE, DEFAULT_XG_WEIGHT, DixonColes, load_finished

OUT = Path(__file__).resolve().parent / "data"
PAGE_BASE = {PREVIOUS_SEASON: 110, CURRENT_SEASON: 500}

# Three-letter codes and the nearest of the eight broadcast colours to each club's home shirt.
TEAM_META = {
    "Arsenal": ("ARS", "red"), "Aston Villa": ("AVL", "magenta"), "AFC Bournemouth": ("BOU", "red"),
    "Brentford": ("BRE", "red"), "Brighton & Hove Albion": ("BHA", "blue"), "Burnley": ("BUR", "magenta"),
    "Chelsea": ("CHE", "blue"), "Coventry City": ("COV", "cyan"), "Crystal Palace": ("CRY", "blue"),
    "Everton": ("EVE", "blue"), "Fulham": ("FUL", "white"), "Hull City": ("HUL", "yellow"),
    "Ipswich Town": ("IPS", "blue"), "Leeds United": ("LEE", "white"), "Liverpool": ("LIV", "red"),
    "Manchester City": ("MCI", "cyan"), "Manchester United": ("MUN", "red"),
    "Newcastle United": ("NEW", "white"), "Nottingham Forest": ("NFO", "red"),
    "Sunderland": ("SUN", "red"), "Tottenham Hotspur": ("TOT", "white"),
    "West Ham United": ("WHU", "magenta"), "Wolverhampton Wanderers": ("WOL", "yellow"),
}


class Enc(json.JSONEncoder):
    def default(self, o):
        if isinstance(o, np.generic):
            return o.item()
        return super().default(o)


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, cls=Enc, separators=(",", ":")))


def season_analysis(conn, dc, ens, final, team_names):
    """Home-page analysis beyond the table: award races, team units, why each contender is where
    it is, star dependency and six-season patterns (analysis/season.py)."""
    from analysis import season as S
    player_names = dict(conn.execute("SELECT player_id, name FROM players").fetchall())
    fixtures = [(r["home_team_id"], r["away_team_id"]) for r in conn.execute(
        "SELECT home_team_id, away_team_id FROM matches WHERE season = ? AND status != 'finished'", (CURRENT_SEASON,))]
    remaining = defaultdict(int)
    for h, a in fixtures:
        remaining[h] += 1
        remaining[a] += 1
    injuries = {}
    for t in {h for h, _ in fixtures}:
        nxt = conn.execute("""SELECT match_id FROM matches WHERE season = ? AND status != 'finished'
                               AND ? IN (home_team_id, away_team_id) ORDER BY date_utc LIMIT 1""", (CURRENT_SEASON, t)).fetchone()
        if nxt:
            out = [f"{r['name']} ({(r['reason'] or 'out').lower()})" for r in conn.execute(
                "SELECT name, reason FROM match_unavailable WHERE match_id = ? AND team_id = ?", (nxt[0], t))]
            if out:
                injuries[t] = ", ".join(out[:3]) + (f" and {len(out) - 3} more" if len(out) > 3 else "")
    projection = {"title": {t: d[0] for t, d in final["pos_dist"].items()},
                  "relegation": {t: round(sum(d[-3:]), 3) for t, d in final["pos_dist"].items()}}
    table = [dict(r) for r in db.standings(conn, CURRENT_SEASON)]
    return {
        "awards": S.award_race(conn, CURRENT_SEASON, PREVIOUS_SEASON, remaining, player_names),
        "units": S.team_units(conn, CURRENT_SEASON, dc, ens, fixtures, team_names),
        "cases": S.contender_cases(conn, CURRENT_SEASON, PREVIOUS_SEASON, projection, table, dc, fixtures, team_names, injuries),
        "stars": S.star_dependency(conn, CURRENT_SEASON, ens, {**team_names, **player_names}),
        "patterns": S.patterns(conn, team_names),
    }


def _with_deserved(conn, season):
    """The league table with each club's deserved points beside its real ones (analysis/season.py)."""
    from analysis.season import deserved_table
    dz = {r["team_id"]: r for r in deserved_table(conn, season)}
    return [dict(r) | {k: dz.get(r["team_id"], {}).get(k) for k in ("xpts", "gap", "deserved_pos")} for r in db.standings(conn, season)]


def explain_report(conn):
    """How much of a result the match statistics account for, tested season by season."""
    from analysis import explain
    r = explain.report(conn)
    p = r["pooled"]
    return {"n": p["n"], "r2": round(p["r2"], 3), "r2_xg_only": round(p["r2_xg_only"], 3),
            "acc": round(p["result_acc"], 3), "acc_xg_only": round(p["result_acc_xg_only"], 3),
            "gbm": {k: round(v, 3) for k, v in r["gbm"].items()} if r["gbm"] else None,
            "importance": r["importance"]}


def live_record():
    """The pre-registered forecast log (forecast/live.py): its scored record plus, per upcoming
    match, the latest forecast logged before kick-off."""
    from forecast.live import RECORD, read_log, verify
    log = read_log()
    if not log:
        return None
    record = json.loads(RECORD.read_text()) if RECORD.exists() else {}
    latest = {}
    for r in log:                                   # later stages overwrite earlier ones
        latest[r["match_id"]] = {k: r[k] for k in ("stage", "made_at", "probs", "model")} | {"hash": r["hash"][:12]}
    first = {}
    for r in log:
        first.setdefault(r["match_id"], {k: r[k] for k in ("made_at", "probs", "model")})
    full = [{"match_id": r["match_id"], "kickoff": r["kickoff"], "home": r["home"], "away": r["away"], "stage": r["stage"],
             "made_at": r["made_at"], "probs": r["probs"], "model": r["model"], "hash": r["hash"][:12]} for r in log]
    return {"since": log[0]["made_at"], "entries": len(log), "chain_ok": not verify(),
            "stages": record.get("stages", {}), "recent": record.get("recent", []), "by_match": latest, "first": first, "log": full}


def golden_boot(conn, season, n=10):
    """Top scorers for a season (own goals excluded), with penalties and assists."""
    rows = conn.execute("""
        SELECT g.scorer_id AS id, p.name, g.team_id, COUNT(*) AS goals, SUM(g.is_penalty) AS pens,
               (SELECT COUNT(*) FROM goals a JOIN matches am USING (match_id)
                 WHERE a.assist_id = g.scorer_id AND am.season = ?) AS assists
          FROM goals g JOIN matches m USING (match_id) JOIN players p ON p.player_id = g.scorer_id
         WHERE m.season = ? AND NOT g.is_own_goal
         GROUP BY g.scorer_id, g.team_id
         ORDER BY goals DESC, pens ASC, assists DESC, p.name
         LIMIT ?""", (season, season, n))
    return [dict(r) for r in rows]


def main():
    from analysis import margins
    t0 = time.time()
    conn = db.connect()
    league = League(conn)
    pre = PreMatch(conn)

    teams = {}
    for r in conn.execute("SELECT team_id, name, short_name FROM teams"):
        code, colour = TEAM_META.get(r["name"], (r["name"][:3].upper(), "white"))
        hexes = COLOURS.get(r["name"], ("#FFFFFF", "#111111"))
        teams[r["team_id"]] = {"id": r["team_id"], "name": r["name"], "short": r["short_name"] or r["name"],
                               "code": code, "colour": colour, "hex": hexes[0], "hex2": hexes[1]}
    names = {t: v["name"] for t, v in teams.items()}

    # current model (all finished matches) and season projection snapshots
    model = DixonColes.fit(load_finished(conn))          # every season in the db, history included
    snaps, final = season_snapshots(model, conn, CURRENT_SEASON)
    from models.lineup import ensemble_for
    ens = ensemble_for(conn, time.strftime("%Y-%m-%dT%H:%M:%S"), model)

    index, upcoming = [], []
    checks, coverage = {}, {}
    goal_vals = defaultdict(list)       # expected points each goal added, for the match-winners board
    swings = defaultdict(list)          # escapes and collapses from every match's win-probability curve
    for season in SEASONS:
        rows = [dict(r) for r in conn.execute(
            "SELECT * FROM matches WHERE season = ? ORDER BY date_utc, match_id", (season,))]
        for i, m in enumerate(rows):
            page = PAGE_BASE[season] + i
            base = {"page": page, "id": m["match_id"], "season": season, "round": m["round"],
                    "date": m["date_utc"], "home": m["home_team_id"], "away": m["away_team_id"],
                    "hg": m["home_goals_ft"], "ag": m["away_goals_ft"], "status": m["status"]}
            header = {**base, "ht": [m["home_goals_ht"], m["away_goals_ht"]], "venue": m["venue"],
                      "referee": m["referee"], "xg": [m["home_xg"], m["away_xg"]]}
            if m["status"] == "finished":
                rep = played_report(conn, league, pre, m, names)
                rep["checks"] = checks[m["match_id"]] = match_checks(conn, m)
                cov = coverage.setdefault(season, {"momentum": 0, "touch_maps": 0, "learned": 0})
                cov["momentum"] += bool(rep.get("deep", {}).get("momentum"))
                cov["touch_maps"] += bool((rep.get("why") or {}).get("touch"))
                cov["learned"] += bool((rep.get("why") or {}).get("learned"))
                base["upset"] = rep["pre_match"]["p_actual"] < 0.25
                swings[season] += margins.match_swings(m, rep["win_prob"], page)
                goal_vals[season] += margins.goal_values(conn, m, rep["win_prob"], page)
                base["xg"] = [m["home_xg"], m["away_xg"]]
            else:
                rep = upcoming_report(conn, league, model, snaps, m, names, None, ens)
                base["pred"] = [rep["prediction"]["home"], rep["prediction"]["draw"], rep["prediction"]["away"]]
                if season == CURRENT_SEASON:
                    P = rep["prediction"]
                    upcoming.append({**base, "xg": [P["xg_home"], P["xg_away"]], "top": P["top_scores"][:3],
                                     "markets": P["markets"]})
            write(OUT / "matches" / f"{page}.json", {"match": header, **rep})
            index.append(base)
        print(f"  {season}: {len(rows)} match pages")

    bt, pooled_d, pooled = {}, [], defaultdict(list)
    cal_records = {}
    import contextlib, io
    with contextlib.redirect_stdout(io.StringIO()):
        for season, start in BACKTEST_SEASONS:
            ms, ns, mk = backtest_matches(conn, season, start, quiet=True, lineups=True)   # the production ensemble
            cal_records[season] = ms.pop("_probs", [])
            d = np.array(ms.pop("vs_market", []))
            pooled_d += list(d)
            for k in ("rps",):
                pooled["model"] += ms[k]; pooled["naive"] += ns[k]; pooled["market"] += mk.get(k, [])
            bt[season] = {"n": len(ms["rps"]), "start_round": start,
                          **{f"model_{k}": round(float(np.mean(v)), 4) for k, v in ms.items()},
                          **{f"naive_{k}": round(float(np.mean(v)), 4) for k, v in ns.items()},
                          **{f"market_{k}": round(float(np.mean(v)), 4) for k, v in mk.items()},
                          "vs_market": round(float(d.mean()), 4) if len(d) else None,
                          "vs_market_ci": round(float(1.96 * d.std(ddof=1) / np.sqrt(len(d))), 4) if len(d) > 1 else None}

    season_block = season_analysis(conn, model, ens, final, names)

    d = np.array(pooled_d)
    bt_pooled = {"n": len(pooled["model"]), "n_market": len(d),
                 "model_rps": round(float(np.mean(pooled["model"])), 4), "naive_rps": round(float(np.mean(pooled["naive"])), 4),
                 "market_rps": round(float(np.mean(pooled["market"])), 4),
                 "vs_market": round(float(d.mean()), 4), "vs_market_ci": round(float(1.96 * d.std(ddof=1) / np.sqrt(len(d))), 4)}

    ratings = sorted(({"team_id": t, "attack": round(float(model.attack[k]), 3),
                       "defence": round(float(model.defence[k]), 3)}
                      for k, t in enumerate(model.teams)), key=lambda r: -(r["attack"] + r["defence"]))
    current_ids = {m["home"] for m in index if m["season"] == CURRENT_SEASON}
    # the analysis screens: season race, tactical radar, manager's desk, forecast terminal
    from analysis import race, tactics, desk
    from backtest.market import upcoming_market
    races = {s: race.season_race(conn, s) for s in SEASONS}
    # one set of numbers everywhere: the live season's latest point is the site's projection itself
    last_pt = races[CURRENT_SEASON]["rounds"][-1]
    for t, dist_ in final["pos_dist"].items():
        if str(t) in last_pt["teams"]:
            last_pt["teams"][str(t)].update({"title": dist_[0], "top4": round(sum(dist_[:4]), 3), "releg": round(sum(dist_[-3:]), 3)})
    write(OUT / "race.json", races)
    from analysis import heat
    heat_players, heat_teams = heat.season_heat(conn)
    tac = tactics.site_data(conn)
    for season, H in heat_teams.items():
        if season in tac["seasons"]:
            tac["seasons"][season]["heat"] = H
    write(OUT / "tactics.json", tac)
    write(OUT / "desk.json", desk.desk(conn))
    write(OUT / "margins.json", {
        "seasons": {s: {"game_state": margins.game_state(conn, s), "comebacks": margins.comebacks(swings[s]),
                        "how": margins.how_they_score(conn, s),
                        "winners": margins.match_winners(goal_vals[s], conn)} for s in SEASONS},
        "finishing": margins.finishing(conn, SEASONS)})
    mk = upcoming_market(conn, CURRENT_SEASON)
    live = live_record() or {}
    for u in upcoming:
        q = mk.get((u["home"], u["away"]))
        u["market"] = q
        u["logged"] = (live.get("first") or {}).get(u["id"])     # the first forecast on the record, to show what has moved since
    rr = races[CURRENT_SEASON]["rounds"]
    prices = {t: {**rr[-1]["teams"][t], "prev": {k: rr[-2]["teams"][t][k] for k in ("title", "top4", "releg")} if len(rr) > 1 else None}
              for t in rr[-1]["teams"]}
    write(OUT / "forecast.json", {"fixtures": sorted(upcoming, key=lambda u: u["date"]), "prices": prices,
                                  "as_of_round": rr[-1]["round"], "market_rows": len(mk)})
    print(f"  analysis screens written ({len(upcoming)} fixtures, {len(mk)} priced by the market)")

    from analysis import players as P
    pdata = P.site_data(conn, dict(conn.execute("SELECT player_id, name FROM players").fetchall()), teams)
    for pl in pdata["players"]:
        pl["heat"] = heat_players.get(pl["player_id"])
    write(OUT / "players.json", pdata)
    by_pid = {x["player_id"]: x for x in pdata["players"]}
    for st in season_block.get("stars") or []:
        me = by_pid.get(st["player_id"])
        if me and me["squad_like"]:
            st["stand_in"] = me["squad_like"][0]
    season_block["form"] = pdata["form"]
    n_all = conn.execute("SELECT COUNT(*) FROM matches WHERE status = 'finished'").fetchone()[0]
    n_shown = sum(1 for m in index if m["status"] == "finished")
    expl = explain_report(conn)
    scopes = [
        {"figure": f"{n_all:,}", "what": "finished Premier League matches in the database, 2021/22 to now: everything the models learn from"},
        {"figure": f"{n_shown:,}", "what": "match pages on this site: 2025/26 and 2026/27 so far"},
        {"figure": f"{bt_pooled['n']:,}", "what": "matches in the forecast backtest, 2022/23 on, each predicted only from matches before it (2021/22 is the first training season)"},
        {"figure": "5,000", "what": "simulated seasons behind every title, top-four and relegation chance, on the home page, the table, the season race and the terminal"},
        {"figure": "20,000", "what": "simulated seasons behind the Golden Boot and assist races"},
        {"figure": f"{expl['n']:,}", "what": "matches used to test the 'what decided it' model season by season; each match page's breakdown is learned only from seasons before that match"},
    ]
    write(OUT / "provenance.json", provenance(conn, checks, coverage, scopes) | {"calibration": calibration(cal_records)})
    last_done = max((m["date"] for m in index if m["status"] == "finished"), default=None)
    next_up = min((m for m in index if m["status"] != "finished" and m["season"] == CURRENT_SEASON), key=lambda m: m["date"], default=None)
    write(OUT / "index.json", {
        "as_of": {"data_through": last_done, "next_round": next_up["round"] if next_up else None, "next_kickoff": next_up["date"] if next_up else None,
                  "all_matches": n_all, "shown_matches": n_shown},
        "generated": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "seasons": SEASONS, "current": CURRENT_SEASON,
        "teams": teams, "matches": index,
        "tables": {s: _with_deserved(conn, s) for s in SEASONS},
        "projection": {"table": final["table"],
                       "title": {t: d[0] for t, d in final["pos_dist"].items()},
                       "top4": {t: round(sum(d[:4]), 3) for t, d in final["pos_dist"].items()},
                       "relegation": {t: round(sum(d[-3:]), 3) for t, d in final["pos_dist"].items()}},
        "model": {"home_adv": round(model.home_adv, 3), "rho": round(model.rho, 3), "ridge": DEFAULT_RIDGE,
                  "trained_on": len(load_finished(conn)), "xg_weight": DEFAULT_XG_WEIGHT,
                  "ratings": [r for r in ratings if r["team_id"] in current_ids], "backtest": bt, "backtest_pooled": bt_pooled,
                  "explain": expl},
        "formations": league.formation_table(),
        "scorers": {s: golden_boot(conn, s) for s in SEASONS},
        "live": live_record(),
        "season": season_block,
    })
    print(f"exported {len(index)} pages to {OUT} in {time.time() - t0:.0f}s")
    from web import export_extras          # the line-up layer: roles, control, partnerships, keepers, the round in tactics
    export_extras.main()


if __name__ == "__main__":
    main()
