-- Biggest rise in average FotMob rating: last 10 games against the 10 before (window functions).
WITH apps AS (
    SELECT s.player_id, s.rating,
           ROW_NUMBER() OVER (PARTITION BY s.player_id ORDER BY m.date_utc DESC) AS n
    FROM match_player_stats s JOIN matches m USING (match_id)
    WHERE s.rating IS NOT NULL AND s.minutes >= 45
)
SELECT p.name,
       ROUND(AVG(CASE WHEN n <= 10 THEN rating END), 2) AS last_10,
       ROUND(AVG(CASE WHEN n BETWEEN 11 AND 20 THEN rating END), 2) AS previous_10,
       ROUND(AVG(CASE WHEN n <= 10 THEN rating END) - AVG(CASE WHEN n BETWEEN 11 AND 20 THEN rating END), 2) AS change
FROM apps JOIN players p USING (player_id)
GROUP BY apps.player_id
HAVING COUNT(CASE WHEN n <= 20 THEN 1 END) = 20
ORDER BY change DESC
LIMIT 10;
