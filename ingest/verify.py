"""Integrity checks on epl.db after an ingest. Exits 1 if any ERROR is found.

    python -m ingest.verify

ERROR = the data is wrong or incomplete in a way a model or page would silently use.
WARN  = unusual but possibly real (e.g. a 6th concussion substitute), worth a look.
"""
import datetime as dt
import sys

from ingest import db, sources
from ingest.constants import ALL_SEASONS, CURRENT_SEASON

FINISHED = "SELECT match_id FROM matches WHERE status = 'finished'"


def ids(conn, sql, *args):
    return [r[0] for r in conn.execute(sql, args)]


def main():
    conn = db.connect()
    errors, warns = [], []

    def check(level, label, bad):
        if bad:
            (errors if level == "ERROR" else warns).append(label)
            print(f"{level:5}  {label}: {len(bad)}  e.g. {bad[:5]}")

    for season in ALL_SEASONS:
        # a finished season must have exactly 380 played matches (FotMob can also list a
        # rescheduled duplicate that never finishes); the current one 380 fixtures
        col = "COUNT(*)" if season == CURRENT_SEASON else "SUM(status = 'finished')"
        n, teams = conn.execute(f"""SELECT {col}, COUNT(DISTINCT home_team_id) FROM matches
                                     WHERE season = ?""", (season,)).fetchone()
        want = teams * (teams - 1) if teams else 0     # every club plays every other home and away (20 -> 380, 18 -> 306)
        check("ERROR", f"{season}: {'fixtures' if season == CURRENT_SEASON else 'played matches'} {n} / teams {teams} (want {want})",
              [] if n == want and teams in (18, 20) else [(n, teams)])

    finished = ids(conn, FINISHED)
    check("ERROR", "finished matches without a full-time score", ids(conn,
          FINISHED + " AND (home_goals_ft IS NULL OR away_goals_ft IS NULL)"))
    check("ERROR", "finished matches without a half-time score", ids(conn,
          FINISHED + " AND (home_goals_ht IS NULL OR away_goals_ht IS NULL)"))
    check("ERROR", "half-time score above full-time", ids(conn,
          FINISHED + " AND (home_goals_ht > home_goals_ft OR away_goals_ht > away_goals_ft)"))
    check("ERROR", "finished matches without xG", ids(conn,
          FINISHED + " AND (home_xg IS NULL OR away_xg IS NULL)"))
    check("WARN", "finished matches without referee/venue", ids(conn,
          FINISHED + " AND (referee IS NULL OR venue IS NULL)"))

    check("ERROR", "goal rows don't add up to the full-time score", ids(conn, """
        SELECT m.match_id FROM matches m WHERE m.status = 'finished' AND (
          (SELECT COUNT(*) FROM goals g WHERE g.match_id = m.match_id AND g.team_id = m.home_team_id)
            != m.home_goals_ft OR
          (SELECT COUNT(*) FROM goals g WHERE g.match_id = m.match_id AND g.team_id = m.away_team_id)
            != m.away_goals_ft)"""))
    check("ERROR", "goals/cards/subs with no team", ids(conn, """
        SELECT match_id FROM goals WHERE team_id IS NULL UNION
        SELECT match_id FROM cards WHERE team_id IS NULL UNION
        SELECT match_id FROM substitutions WHERE team_id IS NULL"""))
    check("ERROR", "unknown card types", ids(conn,
          "SELECT DISTINCT card_type FROM cards WHERE card_type NOT IN ('yellow', 'red', 'yellow_red')"))

    for table, want in (("match_team_stats", 2), ("match_formations", 2), ("match_coaches", 2)):
        check("ERROR", f"finished matches without both teams in {table}", ids(conn, f"""
            SELECT m.match_id FROM matches m WHERE m.status = 'finished'
               AND (SELECT COUNT(*) FROM {table} t WHERE t.match_id = m.match_id) != {want}"""))
    check("ERROR", "finished matches with <22 players in match_player_stats", ids(conn, """
        SELECT m.match_id FROM matches m WHERE m.status = 'finished'
           AND (SELECT COUNT(*) FROM match_player_stats s WHERE s.match_id = m.match_id) < 22"""))
    check("WARN", "player goals disagree with goal events (own goals excluded)", ids(conn, """
        SELECT m.match_id FROM matches m WHERE m.status = 'finished' AND
          (SELECT COALESCE(SUM(goals), 0) FROM match_player_stats s WHERE s.match_id = m.match_id) !=
          (SELECT COUNT(*) FROM goals g WHERE g.match_id = m.match_id AND NOT g.is_own_goal)"""))
    check("WARN", "a team made more than 5 substitutions", ids(conn, """
        SELECT match_id FROM substitutions GROUP BY match_id, team_id HAVING COUNT(*) > 5"""))
    check("WARN", "players with only a placeholder name", ids(conn,
          "SELECT player_id FROM players WHERE name = CAST(player_id AS TEXT)"))

    # Coach tenures: no overlaps, every finished match covered, every current team has a coach today.
    check("ERROR", "overlapping coach tenures", ids(conn, """
        SELECT a.team_id FROM coach_tenures a JOIN coach_tenures b
          ON a.team_id = b.team_id AND a.start_date < b.start_date
         AND COALESCE(a.end_date, '9999') >= b.start_date"""))
    uncovered = []
    for r in conn.execute("SELECT match_id, date_utc, home_team_id, away_team_id FROM matches "
                          "WHERE status = 'finished'"):
        for team in (r["home_team_id"], r["away_team_id"]):
            if db.coach_on(conn, team, r["date_utc"][:10]) is None:
                uncovered.append((r["match_id"], team))
    check("ERROR", "finished (match, team) with no coach tenure", uncovered)
    today = dt.date.today().isoformat()
    check("ERROR", "current-season teams with no coach today", [
        t for t in ids(conn, "SELECT DISTINCT home_team_id FROM matches WHERE season = ?", CURRENT_SEASON)
        if db.coach_on(conn, t, today) is None])
    check("WARN", "dugout coach differs from the tenure (stand-ins for a banned/absent manager)", ids(conn, """
        SELECT mc.match_id FROM match_coaches mc JOIN matches m USING (match_id)
         WHERE mc.coach_id != (SELECT ct.coach_id FROM coach_tenures ct
                                WHERE ct.team_id = mc.team_id AND ct.start_date <= substr(m.date_utc, 1, 10)
                                  AND (ct.end_date IS NULL OR ct.end_date >= substr(m.date_utc, 1, 10))
                                ORDER BY ct.start_date DESC LIMIT 1)"""))

    stale_cut = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M")
    check("WARN", "kicked off 3h+ ago but not marked finished (re-run ingest, or postponed)", ids(conn,
          "SELECT match_id FROM matches WHERE status != 'finished' AND date_utc < ?", stale_cut))
    check("WARN", "finished matches without cached momentum/shot map",
          [m for m in finished if sources.match_details(m) is None])

    print(f"\n{len(finished)} finished matches · {len(errors)} errors · {len(warns)} warnings · "
          f"parse.bot ledger: {sources.credits_this_month()} credits this month")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
