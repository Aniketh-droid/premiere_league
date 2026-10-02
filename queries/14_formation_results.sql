-- Points per game by starting formation, league-wide, 2025/26 on (40+ uses).
WITH used AS (
    SELECT f.formation, f.team_id, m.match_id,
           CASE WHEN (f.team_id = m.home_team_id AND m.home_goals_ft > m.away_goals_ft)
                  OR (f.team_id = m.away_team_id AND m.away_goals_ft > m.home_goals_ft) THEN 3
                WHEN m.home_goals_ft = m.away_goals_ft THEN 1 ELSE 0 END AS pts
    FROM match_formations f JOIN matches m USING (match_id)
    WHERE m.status = 'finished' AND m.season IN ('2025/2026', '2026/2027')
)
SELECT formation, COUNT(*) AS uses, ROUND(AVG(pts), 2) AS points_per_game
FROM used GROUP BY formation HAVING uses >= 40 ORDER BY uses DESC;
