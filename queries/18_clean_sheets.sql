-- Clean sheets by club and season: the tightest defences since 2021.
WITH sides AS (
    SELECT season, home_team_id AS team_id, away_goals_ft AS conceded FROM matches WHERE status = 'finished'
    UNION ALL
    SELECT season, away_team_id, home_goals_ft FROM matches WHERE status = 'finished'
)
SELECT season, t.name, SUM(conceded = 0) AS clean_sheets, COUNT(*) AS played,
       ROUND(AVG(conceded), 2) AS conceded_per_game
FROM sides JOIN teams t USING (team_id)
GROUP BY season, team_id
ORDER BY clean_sheets DESC
LIMIT 10;
