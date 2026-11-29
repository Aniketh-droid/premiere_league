---
name: Full Time
description: Matchday itself. The Premier League explained and forecast, carried by the stand, the floodlights, the ball and the badge.
colors:
  ground: "#08090a"
  ground-raised: "#0d0f0e"
  chrome: "#050606"
  panel: "#131514"
  panel-raised: "#1c1f1d"
  panel-inset: "#0b0d0c"
  track: "#1b1d1b"
  line: "#34362f"
  line-soft: "#222421"
  text: "#f4f1e6"
  text-2: "#cdc8b8"
  text-3: "#9d998b"
  signal: "#e3b341"
  signal-ink: "#140f02"
  flare: "#e5322d"
  up: "#46c37b"
  down: "#ef4a42"
  draw: "#3b3d37"
  win-card: "#46c37b"
  draw-card: "#f2c230"
  loss-card: "#e5322d"
  pitch: "#0f2a1c"
  terminal-amber: "#ffb000"
  terminal-ground: "#050505"
typography:
  display:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "clamp(56px, 9vw, 132px)"
    fontWeight: 900
    lineHeight: 0.86
  section:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "clamp(34px, 4.4vw, 60px)"
    fontWeight: 900
    lineHeight: 0.92
  name:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "22px"
    fontWeight: 900
    lineHeight: 1
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    letterSpacing: "0.08em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  data:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 500
  identity:
    fontFamily: "Instrument Serif, Georgia, serif"
    fontStyle: italic
    fontSize: "clamp(20px, 2vw, 26px)"
rounded:
  pip: "2px"
  s: "4px"
  card: "10px"
  pill: "22px"
  round: "50%"
spacing:
  gutter: "clamp(16px, 3vw, 32px)"
  page: "1320px"
  section: "112px"
  section-s: "64px"
---

# Design System: Full Time

## Overview

**North star: "Matchday itself."** Full Time is the Premier League as a supporter lives it: under floodlights, in the stand, with the ball and the badge. Every number is carried by a piece of the ground. The title race is two crests facing off across a ball with a tug of war of numbers between them; fixtures are match tickets with a torn stub; results are score bugs with both crests; the league table has gold balls for the Champions League places, red balls for the drop and the points on an LED board; W, D and L are shown as green, yellow and red match cards, tilted as if just held up. A stand of supporters in the clubs' colours sways along the foot of every hero, with a flare burning at each end and an LED board running the headline line beneath them. A synthesised crowd (whistle, roar, groan, chant) plays only after the visitor turns sound on.

It replaces the MATCHTEXT broadcast desk (navy panels, yellow signage plates, code-on-colour club chips), which must not return.

## Colour

Floodlit ink and bone carry the whole site. **Trophy gold** is the selected, the leader and the Champions League line. **Flare red** is drama: live, shock, the drop, the primary call to action. Green, yellow and red are reserved for results as match cards and for up/down. Every other colour is a real club colour from data, contrast-checked against the ground (`clubColour`, `pairColours`, `distinctColours`); light kits fall back to bone. Each section of the site sets `--acc` on `<body data-view>`: gold for matchday and the race, flare for matches and data, amber for the forecast terminal, pitch green for tactics, the club's own colour on its page.

## Typography

Big Shoulders Display (self-hosted, variable 700–900) shouts from the stand: page titles, section headings, club and player names, scores, big figures. Barlow Condensed caps are the labels read at a glance. Barlow carries anything read closely. JetBrains Mono is for measurements (minutes, xG, odds, the LED and scoreboard figures) and the forecast terminal. Instrument Serif italic appears only for a club's or player's one-line identity.

## Geometry and texture

The ball's own geometry is the only texture: a tiled hexagon-and-pentagon pattern (`--hex`), masked to fade out, behind heroes, the stinger, the pop-up and the hex club picker. The ball itself (`ball()` in core.js) is a central pentagon with five breaking over the edge; it marks section headings, the brand, the kick-off button and the stinger. Section headings have no numbers: a ball, the title, and a chalk line that runs out under it with the section colour leading.

## Components

- **Title story** (home hero): floodlight cones, WebGL haze lit by the leader, two crests with title odds, tug-of-war rows whose knot sits at each side's share, Kick off (whistle, the stand jumps, the entrance replays).
- **Ticket**: stub with round and kick-off, crests, a win/draw/win bar with readable ink, opens the pop-up.
- **Pop-up**: a drawer from the right (a sheet on phones) with the forecast, every-score grid in club colours, team news, scorers, cards, trends, form, last meetings and the ground; or for played games the score, verdict, odds before and on the chances, and the win-probability line.
- **Bump chart**: every club's league position each round plus the model's finish, crest pins at both ends, presets, a crosshair with a pill and a tooltip, clip-revealed once.
- **Table**: ball positions, crests with the manager under the name, W-D-L, goals, card pips, LED points, model-finish arrows, title and drop odds, Champions League and relegation lines, sort chips and search, rows re-deal with Flip.
- **Club page**: the club's colours across the hero, its crest, nickname, identity line, form cards and a scoreboard of nine LED cells; last six and next; the season as an area chart; Versus against the next opponent; one strip per trait with the other nineteen crests and a league-average tick; best players with photos; manager; ground and four archive photograph slots (`img/clubs/<id>-<n>.jpg`).
- **Versus**: any two players or clubs; a face-off (photos or crests), a picker with quick picks, an overlaid radar, butterfly bars out from the centre with the stronger side lit, two touch maps. Reused on the club page, Tactics, each player's report and (as a butterfly) the manager's desk.
- **Charts** follow Bklit UI: gradient areas from 40% to nothing, faint 4-4 dashed horizontal grid, monotone curves, a crosshair with faded ends, dots per series and a pill under the cursor, a damped tooltip panel, dashed projection tails, clip-reveal on first view.
- **Fine margins** (home, under the table): a tug-of-war ledger per club, points thrown away from winning positions pulling left in flare, points won back from losing positions pulling right in green, about a halfway line with its centre spot; the net in LED digits; a thin ahead/level/behind strip under each name. Beside it, Great escapes and Thrown away as score bugs headed by the in-game chance the result overcame.
- **Goal clock** (club page): a 90-minute face in six slices, scored on each slice's leading edge in the club colour, conceded on the trailing edge in flare, a dashed league-average arc, with LED figures for points won back, thrown away and time in front.
- **Routes to goal** (tactics dossier): a butterfly per route (open play, counters, corners, other set pieces, penalties), allowed left in flare, made right in the club colour, bone ticks at the league average.
- **Finisher or lucky?** (players): per shooter or keeper, a bone band for the range his own shots would produce, a tick at xG and the ball at the real tally; the ball glows gold only when it lands outside the band (red when below it).
- **Match-winners** (players): Each scorer's goals as beads on a string, each bead as wide as the expected points that goal added at the moment it went in. Ordinary beads are the club colour muted into the panel; a goal worth a point or more is trophy gold with a glow, the only thing on the row that shines. Points total in the scoreboard `.dig` digits; the single biggest goal links to its match.
- **Forecast terminal** stays a sanctioned sub-world: black and amber, mono, with the round's loudest calls on top.
- **Player cards** stay FIFA-style shields (user request, 2026-10-02), now carrying the club crest.

## Motion

GSAP with ScrollTrigger, Flip and SplitText; Lenis for scroll. One authored moment per view (the face-off entrance, the club crest swing and scoreboard flip, the bump chart's draw), section headings rise and run their chalk line, lists re-deal with Flip, the stand sways and jumps on cue. Everything holds its final state under reduced motion, and the crowd never plays without the visitor's say-so.

## The frame (2026-11-28)

The site reads as one story: **League** (overview, season race, players, tactics, managers) → **Clubs** → each club's **Overview · Manager · Players · Tactics**. Top bar: League · Clubs · Matches · Forecasts · Data. Versus is a tool reached from a club or player, never embedded in another page.

- **Chapter strip** (`.chapters`): numbered chapters at the top of every League page and club overview; the current one takes the stand's accent. On club tabs the strip sits in the **club band** (`.club-band`): club colour washing in from the left over the hex texture, crest, name, place.
- **Rails** (≥1500px): left, the trail (League › Clubs › Arsenal › Tactics) and "On this page", lit as you scroll; right, the club card (place, form, title/top-four/drop bars, next fixture) or the live table. Below 1500px they disappear and the chapter strip carries navigation.
- **Up next** (`.up-next`): every League or club page ends with the next chapter as one big link, so the story never dead-ends.
- **League hero**: "Twenty clubs. One trophy." The twenty crests orbit a floating gold cup in table order, sized by title chance; pointing at one reads its place and odds under the cup. Below, three race cards: the title, the drop, the Golden Boot. On phones the orbit becomes a 5-column grid.
- **Ladders** (club, against the other nineteen): all twenty clubs in rank order per axis, the club lit with a ring of its colour, a dashed ring where it ranked last season.
- **Goal timeline** (club, when they score): six quarter-hours, scored rising in the club colour, conceded falling in hatched bone, dashed average side, net in between.
- **Zone map** (`.zm`): eighteen zones (thirds × wings and centre), each printing the share of a side's touches, coloured by the side with more of its game there (or by its gap to the average club). Replaces the smooth heatmaps everywhere.
- **Board tabs** (players): one board at a time (award races, form, finishing, match-winners, partnerships) instead of a long scroll.

