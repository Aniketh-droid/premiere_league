-- High possession, low threat: average possession against xG per game, 2025/26 on.
SELECT t.name,
       ROUND(AVG(s.possession_pct), 1) AS possession,
       ROUND(AVG(CASE WHEN s.team_id = m.home_team_id THEN m.home_xg ELSE m.away_xg END), 2) AS xg_per_game,
       ROUND(AVG(CASE WHEN s.team_id = m.home_team_id THEN m.home_xg ELSE m.away_xg END) / AVG(s.possession_pct) * 50, 2) AS xg_per_50pct
FROM match_team_stats s
JOIN matches m USING (match_id)
JOIN teams t ON t.team_id = s.team_id
WHERE m.season IN ('2025/2026', '2026/2027')
GROUP BY s.team_id
HAVING COUNT(*) >= 20
ORDER BY xg_per_50pct ASC;
