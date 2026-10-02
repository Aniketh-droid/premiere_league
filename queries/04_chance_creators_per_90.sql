-- Most expected assists per 90 (minimum 900 minutes, this season and last).
SELECT p.name, SUM(s.minutes) AS mins, ROUND(SUM(s.xa) * 90.0 / SUM(s.minutes), 2) AS xa_per_90,
       SUM(s.assists) AS assists
FROM match_player_stats s JOIN players p USING (player_id) JOIN matches m USING (match_id)
WHERE m.season IN ('2025/2026', '2026/2027')
GROUP BY s.player_id
HAVING mins >= 900
ORDER BY xa_per_90 DESC
LIMIT 10;
