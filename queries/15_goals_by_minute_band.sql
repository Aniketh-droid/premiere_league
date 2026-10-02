-- Goals by 15-minute band since 2021: when matches are decided.
SELECT CASE WHEN minute <= 15 THEN '01-15' WHEN minute <= 30 THEN '16-30' WHEN minute <= 45 THEN '31-45+'
            WHEN minute <= 60 THEN '46-60' WHEN minute <= 75 THEN '61-75' ELSE '76-90+' END AS band,
       COUNT(*) AS goals, ROUND(100.0 * COUNT(*) / (SELECT COUNT(*) FROM goals), 1) AS share_pct
FROM goals GROUP BY band ORDER BY band;
