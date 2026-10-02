-- Share of each club's xG from set pieces, 2025/26 on.
SELECT t.name, ROUND(SUM(s.xg), 1) AS xg,
       ROUND(SUM(CASE WHEN s.situation IN ('SetPiece', 'FromCorner', 'FreeKick', 'ThrowInSetPiece') THEN s.xg ELSE 0 END), 1) AS set_piece_xg,
       ROUND(100 * SUM(CASE WHEN s.situation IN ('SetPiece', 'FromCorner', 'FreeKick', 'ThrowInSetPiece') THEN s.xg ELSE 0 END) / SUM(s.xg), 1) AS share_pct
FROM shots s JOIN matches m USING (match_id) JOIN teams t ON t.team_id = s.team_id
WHERE m.season IN ('2025/2026', '2026/2027')
GROUP BY s.team_id
ORDER BY share_pct DESC;
