-- Points won from losing positions at half-time, by club, since 2021.
WITH sides AS (
    SELECT home_team_id AS team_id, home_goals_ht - away_goals_ht AS ht, home_goals_ft - away_goals_ft AS ft FROM matches WHERE status = 'finished'
    UNION ALL
    SELECT away_team_id, away_goals_ht - home_goals_ht, away_goals_ft - home_goals_ft FROM matches WHERE status = 'finished'
)
SELECT t.name, COUNT(*) AS behind_at_ht,
       SUM(CASE WHEN ft > 0 THEN 3 WHEN ft = 0 THEN 1 ELSE 0 END) AS points_won,
       ROUND(1.0 * SUM(CASE WHEN ft > 0 THEN 3 WHEN ft = 0 THEN 1 ELSE 0 END) / COUNT(*), 2) AS points_per_game
FROM sides JOIN teams t USING (team_id)
WHERE ht < 0
GROUP BY team_id
HAVING behind_at_ht >= 15
ORDER BY points_per_game DESC
LIMIT 10;
