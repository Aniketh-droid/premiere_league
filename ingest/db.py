"""SQLite schema (architecture §3) and connection helper."""
import sqlite3

from ingest.constants import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS teams (
    team_id          INTEGER PRIMARY KEY,
    name             TEXT NOT NULL,
    short_name       TEXT,
    whoscored_id     INTEGER,
    transfermarkt_id INTEGER,
    football_data_id INTEGER,
    crest_url        TEXT
);

CREATE TABLE IF NOT EXISTS coaches (
    coach_id         INTEGER PRIMARY KEY,
    name             TEXT NOT NULL,
    football_data_id INTEGER
);

CREATE TABLE IF NOT EXISTS coach_tenures (
    coach_id   INTEGER REFERENCES coaches(coach_id),
    team_id    INTEGER REFERENCES teams(team_id),
    start_date TEXT,
    end_date   TEXT,
    PRIMARY KEY (coach_id, team_id, start_date)
);

CREATE TABLE IF NOT EXISTS players (
    player_id        INTEGER PRIMARY KEY,
    name             TEXT NOT NULL,
    position         TEXT,
    nationality      TEXT,
    date_of_birth    TEXT,
    whoscored_id     INTEGER,
    transfermarkt_id INTEGER
);

CREATE TABLE IF NOT EXISTS player_team_season (
    player_id    INTEGER REFERENCES players(player_id),
    team_id      INTEGER REFERENCES teams(team_id),
    season       TEXT,
    shirt_number INTEGER,
    PRIMARY KEY (player_id, season)
);

CREATE TABLE IF NOT EXISTS matches (
    match_id      INTEGER PRIMARY KEY,
    season        TEXT,
    round         INTEGER,
    date_utc      TEXT,
    home_team_id  INTEGER REFERENCES teams(team_id),
    away_team_id  INTEGER REFERENCES teams(team_id),
    home_goals_ft INTEGER,
    away_goals_ft INTEGER,
    home_goals_ht INTEGER,
    away_goals_ht INTEGER,
    status        TEXT,
    referee       TEXT,
    venue         TEXT,
    home_xg       REAL,
    away_xg       REAL
);

CREATE TABLE IF NOT EXISTS match_team_stats (
    match_id           INTEGER REFERENCES matches(match_id),
    team_id            INTEGER REFERENCES teams(team_id),
    possession_pct     REAL,
    shots              INTEGER,
    shots_on_target    INTEGER,
    shots_off_target   INTEGER,
    shots_blocked      INTEGER,
    corners            INTEGER,
    big_chances        INTEGER,
    big_chances_missed INTEGER,
    passes             INTEGER,
    pass_accuracy_pct  REAL,
    tackles            INTEGER,
    fouls              INTEGER,
    offsides           INTEGER,
    saves              INTEGER,
    aerial_won_pct     REAL,
    PRIMARY KEY (match_id, team_id)
);

-- goals and cards: minute-level events from get_historical_match_results,
-- needed for timelines, in-game win probability and substitution context.
CREATE TABLE IF NOT EXISTS goals (
    match_id     INTEGER REFERENCES matches(match_id),
    team_id      INTEGER REFERENCES teams(team_id),   -- team credited (own goals included)
    minute       INTEGER,
    added_time   INTEGER,
    scorer_id    INTEGER REFERENCES players(player_id),
    assist_id    INTEGER REFERENCES players(player_id),
    is_penalty   INTEGER,
    is_own_goal  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_goals_match ON goals(match_id);

CREATE TABLE IF NOT EXISTS cards (
    match_id   INTEGER REFERENCES matches(match_id),
    team_id    INTEGER REFERENCES teams(team_id),
    minute     INTEGER,
    player_id  INTEGER REFERENCES players(player_id),
    card_type  TEXT                                   -- yellow / red / yellow_red
);
CREATE INDEX IF NOT EXISTS idx_cards_match ON cards(match_id);

CREATE TABLE IF NOT EXISTS match_player_stats (
    match_id  INTEGER REFERENCES matches(match_id),
    player_id INTEGER REFERENCES players(player_id),
    team_id   INTEGER REFERENCES teams(team_id),
    minutes   INTEGER,
    rating    REAL,
    goals     INTEGER,
    assists   INTEGER,
    xg        REAL,
    xa        REAL,
    PRIMARY KEY (match_id, player_id)
);

CREATE TABLE IF NOT EXISTS market_values (
    player_id  INTEGER REFERENCES players(player_id),
    as_of_date TEXT,
    value_eur  INTEGER,
    PRIMARY KEY (player_id, as_of_date)
);

CREATE TABLE IF NOT EXISTS match_formations (
    match_id  INTEGER REFERENCES matches(match_id),
    team_id   INTEGER REFERENCES teams(team_id),
    formation TEXT,
    PRIMARY KEY (match_id, team_id)
);

CREATE TABLE IF NOT EXISTS substitutions (
    match_id      INTEGER REFERENCES matches(match_id),
    team_id       INTEGER REFERENCES teams(team_id),
    minute        INTEGER,
    player_out_id INTEGER REFERENCES players(player_id),
    player_in_id  INTEGER REFERENCES players(player_id),
    score_state   TEXT
);
-- who was in each dugout, per match (FotMob lineup); coach_tenures is derived from this.
CREATE TABLE IF NOT EXISTS match_coaches (
    match_id  INTEGER REFERENCES matches(match_id),
    team_id   INTEGER REFERENCES teams(team_id),
    coach_id  INTEGER REFERENCES coaches(coach_id),
    PRIMARY KEY (match_id, team_id)
);

-- who started and who was on the bench, per match (FotMob lineup); with substitutions and
-- red cards this gives every player's minutes on the pitch, for the lineup-aware model.
CREATE TABLE IF NOT EXISTS match_lineups (
    match_id  INTEGER REFERENCES matches(match_id),
    team_id   INTEGER REFERENCES teams(team_id),
    player_id INTEGER REFERENCES players(player_id),
    starter   INTEGER,                                 -- 1 = started, 0 = on the bench
    PRIMARY KEY (match_id, player_id)
);

-- every shot with its minute and xG (FotMob shot map)
CREATE TABLE IF NOT EXISTS shots (
    match_id   INTEGER REFERENCES matches(match_id),
    team_id    INTEGER REFERENCES teams(team_id),
    player_id  INTEGER,
    minute     INTEGER,
    added_time INTEGER,
    xg         REAL,
    outcome    TEXT,
    situation  TEXT,
    on_target  INTEGER,
    blocked    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_shots_match ON shots(match_id);

-- team news for upcoming fixtures (FotMob's unavailable list), refreshed by the ingest
CREATE TABLE IF NOT EXISTS match_unavailable (
    match_id        INTEGER REFERENCES matches(match_id),
    team_id         INTEGER REFERENCES teams(team_id),
    player_id       INTEGER,
    name            TEXT,
    reason          TEXT,                              -- injury / suspension / international duty ...
    expected_return TEXT,
    updated         TEXT,
    PRIMARY KEY (match_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_subs_match ON substitutions(match_id);
CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(date_utc);
"""


def connect(path=DB_PATH):
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=30)   # the hourly forecast job and a manual run can overlap
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    return conn


def upsert(conn, table, row):
    cols = ", ".join(row)
    marks = ", ".join("?" for _ in row)
    conn.execute(f"INSERT OR REPLACE INTO {table} ({cols}) VALUES ({marks})", list(row.values()))


def coach_on(conn, team_id, date):
    """Who coached team_id on date (architecture §3 tenure lookup)."""
    return conn.execute(
        """SELECT coach_id FROM coach_tenures
           WHERE team_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)
           ORDER BY start_date DESC LIMIT 1""",
        (team_id, date, date),
    ).fetchone()


def standings(conn, season, before_date=None):
    """League table derived from matches with one GROUP BY — no standings table (§3)."""
    date_filter = "AND date_utc < :before" if before_date else ""
    return conn.execute(
        f"""
        WITH results AS (
            SELECT home_team_id AS team_id, home_goals_ft AS gf, away_goals_ft AS ga
              FROM matches WHERE season = :season AND status = 'finished' {date_filter}
            UNION ALL
            SELECT away_team_id, away_goals_ft, home_goals_ft
              FROM matches WHERE season = :season AND status = 'finished' {date_filter}
        )
        SELECT r.team_id, t.name, COUNT(*) AS played,
               SUM(gf > ga) AS won, SUM(gf = ga) AS drawn, SUM(gf < ga) AS lost,
               SUM(gf) AS gf, SUM(ga) AS ga, SUM(gf) - SUM(ga) AS gd,
               SUM(CASE WHEN gf > ga THEN 3 WHEN gf = ga THEN 1 ELSE 0 END) AS points
          FROM results r LEFT JOIN teams t USING (team_id)
         GROUP BY r.team_id
         ORDER BY points DESC, gd DESC, gf DESC
        """,
        {"season": season, "before": before_date},
    ).fetchall()
