-- Goals scored by substitutes, by club, since 2021: whose benches change games.
SELECT t.name, COUNT(*) AS sub_goals
FROM goals g
JOIN substitutions s ON s.match_id = g.match_id AND s.player_in_id = g.scorer_id AND g.is_own_goal = 0 AND s.minute <= g.minute
JOIN teams t ON t.team_id = g.team_id
GROUP BY g.team_id
ORDER BY sub_goals DESC
LIMIT 10;
