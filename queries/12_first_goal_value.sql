-- How often the side that scores first goes on to win, and how often those games end level, by season.
WITH first AS (
    SELECT g.match_id, g.team_id,
           ROW_NUMBER() OVER (PARTITION BY g.match_id ORDER BY g.minute, g.added_time) AS n
    FROM goals g
)
SELECT m.season, COUNT(*) AS matches,
       ROUND(100.0 * AVG((f.team_id = m.home_team_id AND m.home_goals_ft > m.away_goals_ft)
                      OR (f.team_id = m.away_team_id AND m.away_goals_ft > m.home_goals_ft)), 1) AS first_scorer_wins_pct,
       ROUND(100.0 * AVG(m.home_goals_ft = m.away_goals_ft), 1) AS draw_pct
FROM first f JOIN matches m USING (match_id)
WHERE f.n = 1 AND m.status = 'finished'
GROUP BY m.season;
