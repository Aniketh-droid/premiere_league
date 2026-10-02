-- Yellow cards per game by referee (30+ games since 2021).
SELECT m.referee, COUNT(DISTINCT m.match_id) AS games,
       ROUND(1.0 * SUM(c.card_type = 'yellow') / COUNT(DISTINCT m.match_id), 2) AS yellows_per_game,
       SUM(c.card_type IN ('red', 'yellow_red')) AS reds
FROM matches m LEFT JOIN cards c USING (match_id)
WHERE m.status = 'finished' AND m.referee IS NOT NULL
GROUP BY m.referee
HAVING games >= 30
ORDER BY yellows_per_game DESC;
