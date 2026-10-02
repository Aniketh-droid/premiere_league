-- Every promoted side since 2022/23 and the points it took (a self-join finds clubs absent the season before).
WITH sides AS (
    SELECT season, home_team_id AS team_id FROM matches UNION SELECT season, away_team_id FROM matches
), promoted AS (
    SELECT s.season, s.team_id FROM sides s
    WHERE s.season > '2021/2022'
      AND NOT EXISTS (SELECT 1 FROM sides p WHERE p.team_id = s.team_id
                      AND p.season = printf('%d/%d', CAST(substr(s.season, 1, 4) AS INT) - 1, CAST(substr(s.season, 1, 4) AS INT)))
), pts AS (
    SELECT m.season, t.team_id,
           SUM(CASE WHEN (t.team_id = m.home_team_id AND m.home_goals_ft > m.away_goals_ft)
                      OR (t.team_id = m.away_team_id AND m.away_goals_ft > m.home_goals_ft) THEN 3
                    WHEN m.home_goals_ft = m.away_goals_ft THEN 1 ELSE 0 END) AS points,
           COUNT(*) AS played
    FROM matches m JOIN teams t ON t.team_id IN (m.home_team_id, m.away_team_id)
    WHERE m.status = 'finished' GROUP BY m.season, t.team_id
)
SELECT p.season, te.name, pts.points, pts.played
FROM promoted p JOIN pts USING (season, team_id) JOIN teams te USING (team_id)
ORDER BY p.season, pts.points DESC;
