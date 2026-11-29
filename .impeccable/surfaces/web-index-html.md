---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: []
---

# Full Time — Premier League analysis and prediction (web/index.html)

Mode: read, with persuade moments on the home page (portfolio showcase; football-literate visitors arrive cold, then dig into matches, clubs, players, tactics, managers, forecasts).

Job: every analysis component of the MATCHTEXT build survives (match analysis with autopsy, counterfactual, radar, touches; forecast terminal; season race; tactics dossier; player DNA; manager's desk; data desk), plus new: club pages, Versus compare for players and clubs, title-race bump chart, a table that speaks football, derby cards, synthesized match sound.

Constraints: static, zero API calls, reads web/data/*.json so every page updates after each round. Real crests and player photos only. Charts follow Bklit UI grammar (gradient areas fading to 0, 4-4 dashed horizontal grid, monotone curves, crosshair with pill tooltip, clip-reveal 1.1s cubic-bezier(.85,0,.15,1), dashed projection tails, rounded bars, rings). Motion: GSAP + ScrollTrigger + Flip + SplitText, Lenis scroll.

## Direction contract

THESIS: Full Time is matchday itself: the stand, the floodlights, the ball and the badge carry every number. Refuses the navy broadcast-desk dashboard it replaces.
OWN-WORLD: Floodlit ink #08090A, bone #F4F1E6, flare red #E5322D, trophy gold #E3B341; real club colours and crests; hex-and-pentagon ball geometry as texture; Big Shoulders Display caps, Barlow text, JetBrains Mono only for data; card-pip W/D/L.
STORY: Visitor sees the title race as a two-club story, follows every club week by week, opens a club, a match or a player, and compares any two.
FIRST VIEWPORT: Floodlight cones over a hex pitch; two giant crests face off with title odds and tug-of-war bars; animated stand of fans along the bottom; Kick off button.
FORM: Matchday ritual, user-pinned through canvas rounds v1–v8 (no roll).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
