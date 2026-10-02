-- Share of each club's goals scored after the 75th minute since 2021 (clubs with 60+ goals).
SELECT t.name, COUNT(*) AS goals,
       SUM(g.minute > 75) AS after_75,
       ROUND(100.0 * SUM(g.minute > 75) / COUNT(*), 1) AS late_share_pct
FROM goals g JOIN teams t USING (team_id)
GROUP BY g.team_id
HAVING goals >= 60
ORDER BY late_share_pct DESC
LIMIT 10;
