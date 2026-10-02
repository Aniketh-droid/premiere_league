-- Average xG per shot by club this season and last: who takes good shots, who shoots from anywhere.
SELECT t.name, COUNT(*) AS shots, ROUND(AVG(s.xg), 3) AS xg_per_shot,
       ROUND(100.0 * AVG(s.on_target), 1) AS on_target_pct
FROM shots s JOIN matches m USING (match_id) JOIN teams t ON t.team_id = s.team_id
WHERE m.season IN ('2025/2026', '2026/2027') AND s.situation != 'Penalty'
GROUP BY s.team_id HAVING shots >= 300
ORDER BY xg_per_shot DESC;
