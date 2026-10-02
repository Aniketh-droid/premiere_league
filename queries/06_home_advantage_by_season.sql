-- Home win, draw and away win rates, and goals per game, every season.
SELECT season, COUNT(*) AS matches,
       ROUND(AVG(home_goals_ft > away_goals_ft) * 100, 1) AS home_win_pct,
       ROUND(AVG(home_goals_ft = away_goals_ft) * 100, 1) AS draw_pct,
       ROUND(AVG(home_goals_ft < away_goals_ft) * 100, 1) AS away_win_pct,
       ROUND(AVG(home_goals_ft + away_goals_ft), 2) AS goals_per_game
FROM matches WHERE status = 'finished'
GROUP BY season ORDER BY season;
