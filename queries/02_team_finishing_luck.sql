-- Which clubs' goal tallies differ most from the chances they created, by season.
WITH team_games AS (
    SELECT season, home_team_id AS team_id, home_goals_ft AS gf, home_xg AS xgf FROM matches WHERE status = 'finished'
    UNION ALL
    SELECT season, away_team_id, away_goals_ft, away_xg FROM matches WHERE status = 'finished'
)
SELECT g.season, t.name, SUM(g.gf) AS goals, ROUND(SUM(g.xgf), 1) AS xg, ROUND(SUM(g.gf) - SUM(g.xgf), 1) AS difference
FROM team_games g JOIN teams t USING (team_id)
GROUP BY g.season, g.team_id
ORDER BY ABS(difference) DESC
LIMIT 12;
