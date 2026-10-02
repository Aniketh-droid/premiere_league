"""Hand-recorded coach tenure overrides (architecture §4 step 6).

coach_tenures is derived automatically by ingest.fotmob from who was in the dugout each
match, so this list is normally empty. Use it only to correct a spell FotMob got wrong
(e.g. a caretaker it doesn't list). One tuple per spell:
    (team name as in the teams table, coach name, start date, end date or None)
Dates are 'YYYY-MM-DD'. Derived spells for that team overlapping the range are removed
first. A coach already in the coaches table is matched by name; anyone else gets a
stable synthetic negative id.

ingest.fotmob applies these after every rebuild; to apply on their own:
    python -m ingest.manual_tenures
"""
import zlib

from ingest import db

TENURES = [
    # ("Arsenal", "Mikel Arteta", "2025-08-15", None),
]


def apply(conn):
    if not TENURES:
        return
    teams = {r["name"]: r["team_id"] for r in conn.execute("SELECT team_id, name FROM teams")}
    coaches = {r["name"]: r["coach_id"] for r in conn.execute("SELECT coach_id, name FROM coaches")}
    for team, coach, start, end in TENURES:
        if team not in teams:
            raise SystemExit(f"unknown team {team!r} — use the name from the teams table")
        coach_id = coaches.get(coach) or -(zlib.crc32(coach.encode()) % 10**8)
        conn.execute("""DELETE FROM coach_tenures WHERE team_id = ?
                          AND start_date <= COALESCE(?, '9999') AND COALESCE(end_date, '9999') >= ?""",
                     (teams[team], end, start))
        db.upsert(conn, "coaches", {"coach_id": coach_id, "name": coach})
        db.upsert(conn, "coach_tenures", {"coach_id": coach_id, "team_id": teams[team],
                                          "start_date": start, "end_date": end})
    conn.commit()
    print(f"  {len(TENURES)} manual tenure overrides applied")


if __name__ == "__main__":
    apply(db.connect())
