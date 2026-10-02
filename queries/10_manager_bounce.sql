-- Points per game in each new manager's first 10 league games against the club's last 10 before he arrived.
-- Caretaker spells count as their own spell, so a caretaker and the permanent appointment can share games.
WITH games AS (
    SELECT m.match_id, m.date_utc, t.team_id,
           CASE WHEN (t.team_id = m.home_team_id AND m.home_goals_ft > m.away_goals_ft)
                  OR (t.team_id = m.away_team_id AND m.away_goals_ft > m.home_goals_ft) THEN 3
                WHEN m.home_goals_ft = m.away_goals_ft THEN 1 ELSE 0 END AS pts
    FROM matches m JOIN teams t ON t.team_id IN (m.home_team_id, m.away_team_id)
    WHERE m.status = 'finished'
), spells AS (
    SELECT c.team_id, c.coach_id, c.start_date,
           LAG(c.start_date) OVER (PARTITION BY c.team_id ORDER BY c.start_date) AS prev_start
    FROM coach_tenures c
)
SELECT te.name AS club, co.name AS new_manager, substr(s.start_date, 1, 10) AS started,
       (SELECT ROUND(AVG(pts), 2) FROM (SELECT pts FROM games g WHERE g.team_id = s.team_id AND g.date_utc < s.start_date
                                         ORDER BY g.date_utc DESC LIMIT 10)) AS before_ppg,
       (SELECT ROUND(AVG(pts), 2) FROM (SELECT pts FROM games g WHERE g.team_id = s.team_id AND g.date_utc >= s.start_date
                                         ORDER BY g.date_utc LIMIT 10)) AS after_ppg
FROM spells s JOIN teams te ON te.team_id = s.team_id JOIN coaches co ON co.coach_id = s.coach_id
WHERE s.prev_start IS NOT NULL
ORDER BY after_ppg - before_ppg DESC
LIMIT 12;
