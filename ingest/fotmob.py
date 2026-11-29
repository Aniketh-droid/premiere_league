"""FotMob ingestion (architecture §4): FotMob's own API first, Parse.bot as the paid fallback.

Usage (from repo root):
    python -m ingest.fotmob                   # fixtures, every finished match, squads, coach tenures
    python -m ingest.fotmob --refresh         # re-fetch current-season fixtures/squads even if fresh
    python -m ingest.fotmob --offline         # re-parse cached responses only: no network, no credits
    python -m ingest.fotmob --source parse    # skip FotMob direct (to exercise the fallback)
    python -m ingest.fotmob --max-credits 30  # allow more Parse.bot spend this run (default 10)
    python -m ingest.fotmob --inspect matchDetails   # print shape of a cached response
Then check the result with:  python -m ingest.verify

Sources per table (FotMob direct -> Parse.bot fallback):
  leagues        -> get_league_details           matches (fixtures, dates, FT scores), teams
  matchDetails   -> get_historical_match_results  matches (HT, referee, venue, xG), match_team_stats,
                    + get_match_lineup             goals, cards, substitutions, match_formations,
                                                   match_player_stats, players, match_coaches
  teams          -> get_league_players           current squads, player details, current coaches
  (derived)                                      coach_tenures, from who was in the dugout each match

leagues and matchDetails from Parse.bot are FotMob's JSON passed through unchanged, so they
go through the same parsers. Finished matches are re-fetched until a copy taken at least a
day after kick-off is cached (FotMob corrects stats after the whistle); after that they are
final and re-parsed from disk. The first full run makes ~450 free requests (~8 minutes).
"""
import argparse
import datetime as dt
import gzip
import json
import re

from ingest import db, manual_tenures, sources
from ingest.constants import ALL_SEASONS, CURRENT_SEASON, LEAGUE_ID, PREVIOUS_SEASON, RAW_DIR, SEASONS
from ingest.sources import CreditBudgetExceeded, SourceUnavailable

POSITION = {0: "Keeper", 1: "Defender", 2: "Midfielder", 3: "Attacker"}   # usualPlayingPositionId
CARD = {"Yellow": "yellow", "Red": "red", "YellowRed": "yellow_red"}
SETTLED_AFTER = dt.timedelta(days=1)
STAND_IN_MAX = 2                         # matches; see rebuild_tenures


def to_int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def to_float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def utc(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def now():
    return dt.datetime.now(dt.timezone.utc)


def parse_score(s):
    """'2 - 1' -> (2, 1)."""
    nums = re.findall(r"\d+", s or "")
    return (int(nums[0]), int(nums[1])) if len(nums) >= 2 else (None, None)


def ensure_player(conn, player_id, name=None):
    """Placeholder row so FKs hold before a squad or lineup fills in the real one."""
    pid = to_int(player_id)
    if pid is not None:
        conn.execute("INSERT OR IGNORE INTO players (player_id, name) VALUES (?, ?)", (pid, name or str(pid)))
    return pid


def merge_player(conn, player_id, name, **fields):
    """Upsert a player without blanking columns another source already filled."""
    pid = to_int(player_id)
    if pid is None:
        return None
    cols = {"player_id": pid, "name": name or str(pid), **fields}
    keep = ", ".join(f"{k} = COALESCE(excluded.{k}, {k})" for k in cols if k != "player_id")
    conn.execute(f"INSERT INTO players ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))}) "
                 f"ON CONFLICT (player_id) DO UPDATE SET {keep}", list(cols.values()))
    return pid


def score_state(goals, team_id, minute):
    """'leading'/'level'/'trailing' for team_id just before minute."""
    ours = sum(1 for m, t in goals if m < minute and t == team_id)
    theirs = sum(1 for m, t in goals if m < minute and t != team_id)
    return "leading" if ours > theirs else "trailing" if ours < theirs else "level"


# ---------------------------------------------------------------- fixtures

def ingest_fixtures(conn, season, refresh=False):
    """All 380 fixtures with FT scores for finished ones. Current season re-fetched hourly."""
    current = season == CURRENT_SEASON
    try:
        d = sources.fotmob("leagues", expect=("fixtures",), refresh=refresh,
                           fresh_after=now() - dt.timedelta(hours=1) if current else None,
                           id=LEAGUE_ID, season=season)
    except SourceUnavailable as e:
        print(f"  {e}")
        d = _parse_or_stale("get_league_details", refresh=current, league_id=LEAGUE_ID, season=season)
    store_fixtures(conn, season, d["fixtures"]["allMatches"])


def _parse_or_stale(endpoint, refresh, **params):
    """Parse.bot, falling back to its last cached copy if the call is refused or capped."""
    try:
        return sources.parse(endpoint, refresh=refresh, **params)
    except SourceUnavailable as e:
        stale = sources.read_parse_cache(endpoint, **params)
        if stale is None:
            raise
        print(f"  {e} — using the cached copy")
        return stale


def store_fixtures(conn, season, fixtures):
    for f in fixtures:
        for side in ("home", "away"):
            db.upsert(conn, "teams", {"team_id": int(f[side]["id"]), "name": f[side]["name"],
                                      "short_name": f[side].get("shortName")})
        st = f["status"]
        finished = bool(st.get("finished")) and not st.get("cancelled")
        hg, ag = parse_score(st.get("scoreStr")) if finished else (None, None)
        existing = conn.execute("SELECT * FROM matches WHERE match_id = ?", (int(f["id"]),)).fetchone()
        row = dict(existing) if existing else {}   # keep HT/xG/referee from the details pass
        row.update({
            "match_id": int(f["id"]), "season": season, "round": to_int(f.get("round")),
            "date_utc": st["utcTime"][:19] + "Z",   # one format only: FotMob sometimes sends ".000Z", which sorts differently and shifts page numbers
            "home_team_id": int(f["home"]["id"]), "away_team_id": int(f["away"]["id"]),
            "home_goals_ft": hg, "away_goals_ft": ag,
            "status": "finished" if finished else "started" if st.get("started") else "scheduled",
        })
        db.upsert(conn, "matches", row)
    n_fin = sum(1 for f in fixtures if f["status"].get("finished"))
    print(f"  {season}: {len(fixtures)} fixtures ({n_fin} finished)")


# ---------------------------------------------------------------- match details

def ingest_details(conn):
    """Every finished match: FotMob matchDetails, else a cached Parse copy, else the Parse fallback."""
    rows = conn.execute("SELECT match_id, season, date_utc FROM matches WHERE status = 'finished' "
                        "ORDER BY date_utc, match_id").fetchall()
    fetched_before = sources.fotmob_fetches
    missing, stored, reported = [], 0, 0
    for r in rows:
        mid = r["match_id"]
        try:
            d = sources.fotmob("matchDetails", expect=("general", "header", "content"),
                               fresh_after=utc(r["date_utc"]) + SETTLED_AFTER, matchId=mid)
        except SourceUnavailable:
            d = sources.read_parse_cache("get_match_details", match_id=mid)
        if d is None or not store_details(conn, mid, d):
            missing.append(r)
            continue
        stored += 1
        n = sources.fotmob_fetches - fetched_before
        if n and n % 25 == 0 and n != reported:
            print(f"    {n} match pages fetched…")
            conn.commit()
            reported = n
    conn.commit()
    print(f"  details: {stored}/{len(rows)} finished matches "
          f"({sources.fotmob_fetches - fetched_before} fetched from FotMob, rest from cache)")
    if missing:
        print(f"  {len(missing)} matches not available from FotMob — trying Parse.bot")
        parse_fallback(conn, missing)


def _stats(content):
    """{stat key: (home, away)} from the full-match stats groups (first non-empty wins)."""
    out = {}
    for group in ((content.get("stats") or {}).get("Periods") or {}).get("All", {}).get("stats") or []:
        for s in group.get("stats") or []:
            vals = s.get("stats") or [None, None]
            if s.get("type") != "title" and s.get("key") not in out and any(v is not None for v in vals):
                out[s["key"]] = vals
    return out


def _count(v):
    """'401 (82%)' -> 401; 12 -> 12."""
    return v if isinstance(v, (int, float)) or v is None else to_int(str(v).split(" ")[0])


def _pct(v):
    """'401 (82%)' -> 82.0."""
    m = re.search(r"\(([\d.]+)%\)", str(v or ""))
    return float(m.group(1)) if m else None


def store_details(conn, match_id, d):
    """Parse one FotMob matchDetails payload into every per-match table. False if unusable."""
    row = conn.execute("SELECT * FROM matches WHERE match_id = ?", (match_id,)).fetchone()
    status = d["header"]["status"]
    if row is None or not status.get("finished") or status.get("cancelled"):
        return False
    row = dict(row)
    home_id, away_id = row["home_team_id"], row["away_team_id"]
    if (d["general"]["homeTeam"]["id"], d["general"]["awayTeam"]["id"]) != (home_id, away_id):
        print(f"    match {match_id}: teams differ from the fixture list — skipped")
        return False
    side = {True: home_id, False: away_id}
    c = d["content"]
    facts = c.get("matchFacts") or {}
    events = (facts.get("events") or {}).get("events") or []
    info = facts.get("infoBox") or {}
    stats = _stats(c)

    hg, ag = (t.get("score") for t in d["header"]["teams"])
    ht = next((e for e in events if e["type"] == "Half" and e.get("halfStrShort") == "HT"), None)
    xg = stats.get("expected_goals", [None, None])
    row.update({
        "home_goals_ft": hg, "away_goals_ft": ag,
        "home_goals_ht": ht["homeScore"] if ht else None, "away_goals_ht": ht["awayScore"] if ht else None,
        "referee": (info.get("Referee") or {}).get("text"),
        "venue": (info.get("Stadium") or {}).get("name"),
        "home_xg": to_float(xg[0]), "away_xg": to_float(xg[1]),
    })
    db.upsert(conn, "matches", row)

    if stats:
        for i, team_id in enumerate((home_id, away_id)):
            s = {k: v[i] for k, v in stats.items()}
            db.upsert(conn, "match_team_stats", {
                "match_id": match_id, "team_id": team_id,
                "possession_pct": to_float(s.get("BallPossesion")), "shots": _count(s.get("total_shots")),
                "shots_on_target": _count(s.get("ShotsOnTarget")),
                "shots_off_target": _count(s.get("ShotsOffTarget")), "shots_blocked": _count(s.get("blocked_shots")),
                "corners": _count(s.get("corners")), "big_chances": _count(s.get("big_chance")),
                "big_chances_missed": _count(s.get("big_chance_missed_title")),
                "passes": _count(s.get("passes")), "pass_accuracy_pct": _pct(s.get("accurate_passes")),
                "tackles": _count(s.get("matchstats.headers.tackles")), "fouls": _count(s.get("fouls")),
                "offsides": _count(s.get("Offsides")), "saves": _count(s.get("keeper_saves")),
                "aerial_won_pct": _pct(s.get("aerials_won")),
            })

    # Goals: the credited team is whichever side's score went up (own goals included).
    conn.execute("DELETE FROM goals WHERE match_id = ?", (match_id,))
    goal_marks, score = [], (0, 0)
    for e in events:
        if e["type"] != "Goal" or e.get("isPenaltyShootoutEvent"):
            continue
        new = tuple(e.get("newScore") or ())
        team_id = (home_id if new[0] > score[0] else away_id) if len(new) == 2 else side[bool(e.get("isHome"))]
        score = new if len(new) == 2 else score
        conn.execute("INSERT INTO goals VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (
            match_id, team_id, e["time"], e.get("overloadTime") or None,
            ensure_player(conn, e.get("playerId"), (e.get("player") or {}).get("name")),
            ensure_player(conn, e.get("assistPlayerId"), e.get("assistInput")),
            int(e.get("goalDescriptionKey") == "penalty"), int(bool(e.get("ownGoal")))))
        goal_marks.append(((e["time"], e.get("overloadTime") or 0), team_id))

    conn.execute("DELETE FROM cards WHERE match_id = ?", (match_id,))
    for e in events:
        if e["type"] == "Card" and e.get("card") in CARD:
            conn.execute("INSERT INTO cards VALUES (?, ?, ?, ?, ?)", (
                match_id, side[bool(e.get("isHome"))], e["time"],
                ensure_player(conn, e.get("playerId"), (e.get("player") or {}).get("name")), CARD[e["card"]]))

    # swap = [player coming on, player going off] (checked against starters).
    conn.execute("DELETE FROM substitutions WHERE match_id = ?", (match_id,))
    for e in events:
        if e["type"] == "Substitution" and len(e.get("swap") or []) == 2:
            on, off = e["swap"]
            team_id = side[bool(e.get("isHome"))]
            conn.execute("INSERT INTO substitutions VALUES (?, ?, ?, ?, ?, ?)", (
                match_id, team_id, e["time"], ensure_player(conn, off.get("id"), off.get("name")),
                ensure_player(conn, on.get("id"), on.get("name")),
                score_state(goal_marks, team_id, (e["time"], 0))))

    lineup = c.get("lineup") or {}
    conn.execute("DELETE FROM match_lineups WHERE match_id = ?", (match_id,))
    for key, team_id in (("homeTeam", home_id), ("awayTeam", away_id)):
        t = lineup.get(key) or {}
        for starter, group in ((1, t.get("starters") or []), (0, t.get("subs") or [])):
            for p in group:
                if to_int(p.get("id")) is not None:
                    ensure_player(conn, p["id"], p.get("name"))
                    conn.execute("INSERT OR REPLACE INTO match_lineups VALUES (?, ?, ?, ?)",
                                 (match_id, team_id, int(p["id"]), starter))

    conn.execute("DELETE FROM shots WHERE match_id = ?", (match_id,))
    for sh in (c.get("shotmap") or {}).get("shots") or []:
        if sh.get("teamId") not in (home_id, away_id) or sh.get("isOwnGoal"):
            continue
        conn.execute("INSERT INTO shots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (
            match_id, sh["teamId"], to_int(sh.get("playerId")), to_int(sh.get("min")), to_int(sh.get("minAdded")),
            to_float(sh.get("expectedGoals")), sh.get("eventType"), sh.get("situation"),
            int(bool(sh.get("isOnTarget"))), int(bool(sh.get("isBlocked")))))

    for key, team_id in (("homeTeam", home_id), ("awayTeam", away_id)):
        t = lineup.get(key) or {}
        if t.get("formation"):
            db.upsert(conn, "match_formations", {"match_id": match_id, "team_id": team_id,
                                                 "formation": t["formation"]})
        coach = t.get("coach") or {}
        if coach.get("id"):
            db.upsert(conn, "coaches", {"coach_id": coach["id"], "name": coach["name"]})
            db.upsert(conn, "match_coaches", {"match_id": match_id, "team_id": team_id,
                                              "coach_id": coach["id"]})
        for p in (t.get("starters") or []) + (t.get("subs") or []):
            merge_player(conn, p["id"], p.get("name"), nationality=p.get("countryName"),
                         position=POSITION.get(p.get("usualPlayingPositionId")))
            db.upsert(conn, "player_team_season", {"player_id": p["id"], "team_id": team_id,
                                                   "season": row["season"],
                                                   "shirt_number": to_int(p.get("shirtNumber"))})

    conn.execute("DELETE FROM match_player_stats WHERE match_id = ?", (match_id,))
    for pid, p in (c.get("playerStats") or {}).items():
        s = {k: (v.get("stat") or {}).get("value")
             for group in p.get("stats") or [] for k, v in (group.get("stats") or {}).items()}
        if not s.get("Minutes played") or p.get("teamId") not in (home_id, away_id):
            continue
        ensure_player(conn, pid, p.get("name"))
        db.upsert(conn, "match_player_stats", {
            "match_id": match_id, "player_id": int(pid), "team_id": p["teamId"],
            "minutes": s["Minutes played"], "rating": s.get("FotMob rating"),
            "goals": s.get("Goals") or 0, "assists": s.get("Assists") or 0,
            "xg": s.get("Expected goals (xG)"), "xa": s.get("Expected assists (xA)"),
        })
    return True


# ---------------------------------------------------------------- Parse.bot fallback for match data

def parse_fallback(conn, missing):
    """Season results (1 credit/season) for the core, then lineups one credit at a time.
    Cached responses are always used first; the run's credit cap stops any further spend."""
    ids = {r["match_id"] for r in missing}
    try:
        for season in sorted({r["season"] for r in missing}):
            want = {r["match_id"] for r in missing if r["season"] == season}
            store_results(conn, [m for m in season_results(conn, season, want) if int(m["match_id"]) in want])
            conn.commit()
        failures = 0
        for r in missing:
            try:
                ingest_lineup(conn, r["match_id"])
                failures = 0
            except CreditBudgetExceeded:
                raise
            except SourceUnavailable as e:
                failures += 1
                if failures >= 3 and not sources.OFFLINE:
                    print(f"  Parse.bot lineups failing ({e}) — giving up for this run")
                    break
            conn.commit()
    except CreditBudgetExceeded as e:
        print(f"  stopped: {e}")
    conn.commit()
    left = [m for m in ids if not conn.execute(
        "SELECT 1 FROM match_formations WHERE match_id = ?", (m,)).fetchone()]
    print(f"  fallback: {len(ids) - len(left)}/{len(ids)} matches now have lineups")


def season_results(conn, season, ids):
    """Parse.bot results for a season: the whole-season response (re-fetched only if it predates
    matches we need), plus any cached per-team responses. Per-team calls (20 credits) are only
    made if the whole-season call fails server-side — it used to time out for full seasons."""
    params = {"league_id": LEAGUE_ID, "season": season}
    cached = sources.read_parse_cache("get_historical_match_results", **params)
    matches = (cached or {}).get("matches", [])
    per_team = sorted(RAW_DIR.glob(sources.parse_cache_path(
        "get_historical_match_results", {**params, "team_id": 0}).name.replace("team_id-0", "team_id-*")))
    for path in per_team:
        matches += json.loads(path.read_text())["data"]["matches"]
    if not ids - {int(m["match_id"]) for m in matches}:
        return matches
    try:
        return matches + sources.parse("get_historical_match_results", refresh=cached is not None,
                                       **params)["matches"]
    except CreditBudgetExceeded:
        raise
    except SourceUnavailable as e:
        print(f"  {season}: whole-season results unavailable ({e})")
        if sources.OFFLINE or "HTTP 5" not in str(e) and "Timeout" not in str(e):
            return matches
    print(f"  {season}: trying per-team results (1 credit each)")
    for (team_id,) in conn.execute("SELECT DISTINCT home_team_id FROM matches WHERE season = ?", (season,)):
        try:
            matches += sources.parse("get_historical_match_results", team_id=team_id, **params)["matches"]
        except CreditBudgetExceeded:
            raise
        except SourceUnavailable as e:
            print(f"    team {team_id}: {e} — skipped")
    return matches


def store_results(conn, matches):
    """Parse.bot's reshaped results. Join to fixtures by match_id; results name teams, fixtures give ids."""
    for m in matches:
        match_id = int(m["match_id"])
        row = conn.execute("SELECT * FROM matches WHERE match_id = ?", (match_id,)).fetchone()
        if row is None:
            print(f"    match {match_id} ({m['home_team']} v {m['away_team']}) not in fixtures — skipped")
            continue
        row = dict(row)
        home_id, away_id = row["home_team_id"], row["away_team_id"]
        team_of = {m["home_team"]: home_id, m["away_team"]: away_id}
        ft = (m.get("regulation_score") or {}).get("ft") or {}
        ht = (m.get("regulation_score") or {}).get("ht") or {}
        stats = m.get("team_stats") or {}
        row.update({
            "home_goals_ft": ft.get("home", row["home_goals_ft"]),
            "away_goals_ft": ft.get("away", row["away_goals_ft"]),
            "home_goals_ht": ht.get("home"), "away_goals_ht": ht.get("away"),
            "referee": (m.get("referee") or {}).get("name"),
            "venue": m.get("venue"),
            "home_xg": (stats.get("home") or {}).get("xg"),
            "away_xg": (stats.get("away") or {}).get("xg"),
        })
        db.upsert(conn, "matches", row)

        for side, team_id in (("home", home_id), ("away", away_id)):
            s = stats.get(side)
            if s:
                db.upsert(conn, "match_team_stats", {
                    "match_id": match_id, "team_id": team_id,
                    "possession_pct": s.get("possession_pct"), "shots": s.get("shots_total"),
                    "shots_on_target": s.get("shots_on_target"),
                    "shots_off_target": s.get("shots_off_target"), "shots_blocked": s.get("shots_blocked"),
                    "corners": s.get("corners"), "big_chances": s.get("big_chances"),
                    "big_chances_missed": s.get("big_chances_missed"),
                    "passes": s.get("passes_total"), "pass_accuracy_pct": s.get("pass_accuracy_pct"),
                    "tackles": s.get("tackles"), "fouls": s.get("fouls"), "offsides": s.get("offsides"),
                    "saves": s.get("saves"), "aerial_won_pct": s.get("aerial_duels_won_pct"),
                })

        conn.execute("DELETE FROM goals WHERE match_id = ?", (match_id,))
        for g in m.get("goals") or []:
            conn.execute("INSERT INTO goals VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (
                match_id, team_of.get(g["team"]), g["minute"], g.get("added_time"),
                ensure_player(conn, g.get("scorer_id"), g.get("scorer_name")),
                ensure_player(conn, g.get("assist_player_id"), g.get("assist_player_name")),
                int(bool(g.get("is_penalty"))), int(bool(g.get("is_own_goal")))))
        conn.execute("DELETE FROM cards WHERE match_id = ?", (match_id,))
        for c in m.get("cards") or []:
            conn.execute("INSERT INTO cards VALUES (?, ?, ?, ?, ?)", (
                match_id, team_of.get(c["team"]), c["minute"],
                ensure_player(conn, c.get("player_id"), c.get("player_name")), c.get("card_type")))

        # A goal's 'team' is the team credited (own goals included — checked against FT scores).
        # (minute, added_time) tuples keep 45+4 before 46.
        goals = [((g["minute"], g.get("added_time") or 0), team_of.get(g["team"]))
                 for g in m.get("goals") or []]
        # Parse.bot labels the two players the wrong way round: its 'player_in' is the one
        # leaving (checked against lineup starter flags: 436/438 'player_in' were starters).
        conn.execute("DELETE FROM substitutions WHERE match_id = ?", (match_id,))
        for sub in m.get("substitutions") or []:
            team_id = team_of.get(sub["team"])
            conn.execute(
                "INSERT INTO substitutions VALUES (?, ?, ?, ?, ?, ?)",
                (match_id, team_id, sub["minute"],
                 ensure_player(conn, sub.get("player_in_id"), sub.get("player_in_name")),    # actually off
                 ensure_player(conn, sub.get("player_out_id"), sub.get("player_out_name")),  # actually on
                 score_state(goals, team_id, (sub["minute"], 0))),
            )


def ingest_lineup(conn, match_id):
    """Formations and per-player match stats from one Parse.bot get_match_lineup call (1 credit)."""
    d = sources.parse("get_match_lineup", match_id=match_id)
    conn.execute("DELETE FROM match_player_stats WHERE match_id = ?", (match_id,))
    for side in ("home_team", "away_team"):
        t = d[side]
        if t.get("formation"):
            db.upsert(conn, "match_formations",
                      {"match_id": match_id, "team_id": t["id"], "formation": t["formation"]})
        for p in t.get("players") or []:
            if not p.get("minutes_played"):
                continue
            ensure_player(conn, p["id"], p.get("name"))
            db.upsert(conn, "match_player_stats", {
                "match_id": match_id, "player_id": p["id"], "team_id": t["id"],
                "minutes": p["minutes_played"], "rating": p.get("rating"),
                "goals": p.get("goals") or 0, "assists": p.get("assists") or 0,
                "xg": p.get("xg"), "xa": p.get("xa"),
            })


# ---------------------------------------------------------------- squads and coaches

def ingest_squads(conn, season, refresh=False):
    """Squad lists with birth dates. Current season: FotMob team pages (daily), else Parse.bot.
    Past seasons: only a cached Parse.bot copy if one exists — lineups already cover who played.
    Returns {team_id: coach_id} for the coach each team lists right now (current season only)."""
    if season != CURRENT_SEASON:
        cached = sources.read_parse_cache("get_league_players", league_id=LEAGUE_ID, season=season)
        if cached:
            store_parse_squads(conn, season, cached)
        return {}

    team_ids = [r[0] for r in conn.execute(
        "SELECT DISTINCT home_team_id FROM matches WHERE season = ?", (season,))]
    current, failed = {}, []
    for team_id in team_ids:
        try:
            d = sources.fotmob("teams", expect=("squad",), refresh=refresh,
                               fresh_after=now() - dt.timedelta(days=1), id=team_id)
        except SourceUnavailable:
            failed.append(team_id)
            continue
        for group in (d["squad"] or {}).get("squad") or []:
            for p in group.get("members") or []:
                role = (p.get("role") or {}).get("key")
                if role == "coach":
                    db.upsert(conn, "coaches", {"coach_id": p["id"], "name": p["name"]})
                    current[team_id] = p["id"]
                    continue
                merge_player(conn, p["id"], p["name"], nationality=p.get("cname"),
                             date_of_birth=p.get("dateOfBirth"),
                             position=POSITION.get(p.get("positionId")))
                db.upsert(conn, "player_team_season", {"player_id": p["id"], "team_id": team_id,
                                                       "season": season,
                                                       "shirt_number": to_int(p.get("shirtNumber"))})
    if failed:
        print(f"  {len(failed)} squads unavailable from FotMob — trying Parse.bot")
        try:
            d = _parse_or_stale("get_league_players", refresh=True, league_id=LEAGUE_ID, season=season)
            current.update(store_parse_squads(conn, season, d, teams=set(failed)))
        except SourceUnavailable as e:
            print(f"  squads: {e}")
    print(f"  {season}: squads for {len(team_ids) - len(failed)}/{len(team_ids)} teams from FotMob")
    return current


def store_parse_squads(conn, season, d, teams=None):
    current = {}
    for team in d["teams"]:
        team_id = team["team_id"]
        if teams is not None and team_id not in teams:
            continue
        for p in team["players"]:
            if p.get("is_coach"):
                db.upsert(conn, "coaches", {"coach_id": p["player_id"], "name": p["name"]})
                current[team_id] = p["player_id"]
                continue
            merge_player(conn, p["player_id"], p["name"], position=p.get("position"),
                         nationality=p.get("nationality"), date_of_birth=p.get("date_of_birth"))
            db.upsert(conn, "player_team_season", {
                "player_id": p["player_id"], "team_id": team_id, "season": season,
                "shirt_number": to_int(p.get("shirt_number")),
            })
    return current if season == CURRENT_SEASON else {}


def rebuild_tenures(conn, current_coach):
    """coach_tenures from who was in the dugout each match (match_coaches), per team:
    a spell starts on its first match and ends the day before the next coach's first match.
    A team's latest spell stays open if it is in the current season. If the team page
    already lists a new coach who hasn't had a match yet, the old spell closes on its last
    match and the new one opens the day after. A stand-in of <= STAND_IN_MAX matches between two
    spells of the same coach (touchline ban, illness) doesn't break the tenure — match_coaches
    still records who was actually in the dugout."""
    conn.execute("DELETE FROM coach_tenures")
    current_teams = {r[0] for r in conn.execute(
        "SELECT home_team_id FROM matches WHERE season = ?", (CURRENT_SEASON,))}
    rows = conn.execute("""SELECT mc.team_id, mc.coach_id, substr(m.date_utc, 1, 10) AS day
                             FROM match_coaches mc JOIN matches m USING (match_id)
                            ORDER BY mc.team_id, m.date_utc""").fetchall()
    spells = {}                              # team_id -> [[coach_id, first_day, last_day, matches]]
    for r in rows:
        runs = spells.setdefault(r["team_id"], [])
        if runs and runs[-1][0] == r["coach_id"]:
            runs[-1][2] = r["day"]
            runs[-1][3] += 1
        else:
            runs.append([r["coach_id"], r["day"], r["day"], 1])
    for runs in spells.values():
        i = 1
        while i < len(runs) - 1:
            if runs[i][3] <= STAND_IN_MAX and runs[i - 1][0] == runs[i + 1][0]:
                before, _, after = runs[i - 1:i + 2]
                runs[i - 1:i + 2] = [[before[0], before[1], after[2], before[3] + after[3]]]
            else:
                i += 1

    # No dugout data at all (Parse.bot lineups don't carry the coach): fall back to the coach the
    # squad page lists, from the team's first current-season match. Verify flags the gap before it.
    for team_id in current_teams - set(spells):
        if current_coach.get(team_id):
            first = conn.execute("SELECT substr(MIN(date_utc), 1, 10) FROM matches WHERE season = ? AND "
                                 "? IN (home_team_id, away_team_id)", (CURRENT_SEASON, team_id)).fetchone()[0]
            spells[team_id] = [[current_coach[team_id], first, None, 0]]

    day_before = lambda d: (dt.date.fromisoformat(d) - dt.timedelta(days=1)).isoformat()
    day_after = lambda d: (dt.date.fromisoformat(d) + dt.timedelta(days=1)).isoformat()
    for team_id, runs in spells.items():
        new_coach = current_coach.get(team_id)
        if team_id in current_teams and new_coach and new_coach != runs[-1][0]:
            runs.append([new_coach, day_after(runs[-1][2]), None, 0])
        for i, (coach_id, first, last, _) in enumerate(runs):
            if i + 1 < len(runs):
                end = day_before(runs[i + 1][1])
            else:
                end = None if team_id in current_teams else last
            db.upsert(conn, "coach_tenures", {"coach_id": coach_id, "team_id": team_id,
                                              "start_date": first, "end_date": end})
    changes = sum(len(r) - 1 for r in spells.values())
    print(f"  coach tenures: {sum(map(len, spells.values()))} spells across {len(spells)} teams "
          f"({changes} managerial changes)")


# ---------------------------------------------------------------- heatmaps and team news

def ingest_heatmaps(conn):
    """Per-player touch maps for every finished match of the site's seasons (one free call each, cached)."""
    rows = conn.execute(f"""SELECT match_id FROM matches WHERE status = 'finished'
                             AND season IN ({','.join('?' * len(SEASONS))})""", SEASONS).fetchall()
    have = fetched = missing = 0
    for (mid,) in rows:
        if sources.read_fotmob_cache(f"heatmap/match/{mid}/heatmaps") is not None:
            have += 1
            continue
        try:
            sources.fotmob(f"heatmap/match/{mid}/heatmaps", expect=("players",),
                           heatmapUrl=f"https://pub.fotmob.com/prod/db/api/heatmap/match/{mid}")
            fetched += 1
            if fetched % 50 == 0:
                print(f"    {fetched} heatmaps fetched…")
        except sources.NotFound:
            # FotMob has none for this match: remember that, so the hourly job doesn't ask again
            sources._write_atomic(sources.fotmob_cache_path(f"heatmap/match/{mid}/heatmaps", {}),
                                  '{"players": {}, "missing": true}', compress=True)
            missing += 1
        except SourceUnavailable:
            pass
    print(f"  heatmaps: {have + fetched}/{len(rows)} matches ({fetched} fetched, {missing} not published by FotMob)")


def ingest_team_news(conn, days=21):
    """Injuries and suspensions for fixtures in the next `days`, from each match page (refreshed every 6h)."""
    t = now()
    rows = conn.execute("""SELECT match_id, date_utc, home_team_id, away_team_id FROM matches
                            WHERE status = 'scheduled' AND season = ? ORDER BY date_utc""", (CURRENT_SEASON,)).fetchall()
    n = 0
    for r in rows:
        if not t < utc(r["date_utc"]) <= t + dt.timedelta(days=days):
            continue
        try:
            d = sources.fotmob("matchDetails", expect=("content",), fresh_after=t - dt.timedelta(hours=6),
                               matchId=r["match_id"])
        except SourceUnavailable:
            continue
        lu = d["content"].get("lineup") or {}
        conn.execute("DELETE FROM match_unavailable WHERE match_id = ?", (r["match_id"],))
        for key, team_id in (("homeTeam", r["home_team_id"]), ("awayTeam", r["away_team_id"])):
            for p in (lu.get(key) or {}).get("unavailable") or []:
                u = p.get("unavailability") or {}
                conn.execute("INSERT OR REPLACE INTO match_unavailable VALUES (?, ?, ?, ?, ?, ?, ?)",
                             (r["match_id"], team_id, to_int(p.get("id")), p.get("name"), u.get("type"),
                              u.get("expectedReturn"), u.get("lastUpdated")))
        n += 1
    conn.commit()
    print(f"  team news: {n} upcoming fixtures checked")


# ---------------------------------------------------------------- CLI

def inspect(route):
    """Print the structure of a cached response (for checking field mappings)."""
    def shape(v, depth=0, max_depth=4):
        pad = "  " * depth
        if isinstance(v, dict):
            for k, sub in list(v.items())[:40]:
                print(f"{pad}{k}: {type(sub).__name__}" + (f" = {sub!r}"[:80] if not isinstance(sub, (dict, list)) else ""))
                if depth < max_depth:
                    shape(sub, depth + 1)
        elif isinstance(v, list) and v:
            print(f"{pad}[{len(v)} items, first:]")
            shape(v[0], depth + 1)
    for path in sorted(sources.FOTMOB_DIR.glob(f"{route}__*.json.gz"))[:1]:
        print(path.name)
        with gzip.open(path, "rt") as f:
            shape(json.load(f))
    for path in sorted(RAW_DIR.glob(f"{route}__*.json"))[:1]:
        print(path.name)
        shape(json.loads(path.read_text())["data"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--refresh", action="store_true",
                    help="re-fetch current-season fixtures and squads even if the cache is fresh")
    ap.add_argument("--offline", action="store_true", help="cached responses only: no network, no credits")
    ap.add_argument("--source", choices=("auto", "parse"), default="auto",
                    help="'parse' skips FotMob direct and goes straight to the fallback")
    ap.add_argument("--max-credits", type=int, default=sources.credits_budget,
                    help="most Parse.bot credits this run may spend (default %(default)s)")
    ap.add_argument("--inspect", metavar="ROUTE", help="show shape of a cached response and exit")
    args = ap.parse_args()

    if args.inspect:
        return inspect(args.inspect)
    sources.OFFLINE = args.offline
    sources.FOTMOB_DISABLED = args.source == "parse"
    sources.credits_budget = args.max_credits

    conn = db.connect()
    for season in ALL_SEASONS:        # history seasons too: the model trains and backtests on them
        print(f"season {season}")
        ingest_fixtures(conn, season, args.refresh and season == CURRENT_SEASON)
    conn.commit()
    ingest_squads(conn, PREVIOUS_SEASON)                 # before lineups, so appearances win
    print("match details")
    ingest_details(conn)
    current_coach = ingest_squads(conn, CURRENT_SEASON, args.refresh)   # after: today's squad wins
    rebuild_tenures(conn, current_coach)
    manual_tenures.apply(conn)
    conn.commit()
    if LEAGUE_ID == 47 and not sources.OFFLINE:       # the site's league: heatmaps and team news for the pages
        ingest_heatmaps(conn)
        ingest_team_news(conn)
    print(f"parse.bot credits: {sources.credits_spent} this run, "
          f"{sources.credits_this_month()} this month per the ledger")


if __name__ == "__main__":
    main()
