-- Players with 1,000+ minutes this season and last whose goals most exceed their xG.
SELECT p.name, SUM(s.minutes) AS mins, SUM(s.goals) AS goals, ROUND(SUM(s.xg), 1) AS xg,
       ROUND(SUM(s.goals) - SUM(s.xg), 1) AS goals_minus_xg
FROM match_player_stats s
JOIN players p USING (player_id)
JOIN matches m USING (match_id)
WHERE m.season IN ('2025/2026', '2026/2027')
GROUP BY s.player_id
HAVING mins >= 1000
ORDER BY goals_minus_xg DESC
LIMIT 10;
