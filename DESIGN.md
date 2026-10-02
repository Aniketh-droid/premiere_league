---
name: MATCHTEXT
description: A club analyst's desk, broadcast live. Premier League matches explained and forecast.
colors:
  ground: "#050608"
  ground-raised: "#0b0d12"
  chrome: "#000000"
  panel: "#13214a"
  panel-raised: "#192b5c"
  panel-inset: "#0d1838"
  track: "#0a1330"
  line: "#27407f"
  line-soft: "#1d3063"
  text: "#f3f6fc"
  text-2: "#bcc7e4"
  text-3: "#93a2cb"
  signal: "#ffd21f"
  signal-ink: "#141000"
  up: "#2fd27a"
  down: "#ff5a67"
  draw: "#34487f"
  level: "#8d9bc4"
  fill-ink: "#07101f"
  market: "#5ad1e6"
  pitch: "#0f3325"
  pitch-stripe: "#123b2b"
  terminal-amber: "#ffb000"
  terminal-ground: "#04060c"
  terminal-line: "#1b2233"
  terminal-text: "#d8dde8"
  terminal-dim: "#6d7790"
  terminal-up: "#3ee08a"
  terminal-down: "#ff5f6d"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(64px, 8.6vw, 124px)"
    fontWeight: 800
    lineHeight: 0.88
    letterSpacing: "-0.01em"
  scoreline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(72px, 9vw, 128px)"
    fontWeight: 800
    lineHeight: 0.95
  name:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(46px, 5.6vw, 76px)"
    fontWeight: 800
    lineHeight: 0.92
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(28px, 3.4vw, 44px)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.005em"
  verdict:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(30px, 4vw, 48px)"
    fontWeight: 800
    lineHeight: 1.05
  story:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "30px"
    fontWeight: 800
    lineHeight: 1
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.04em"
  figure:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1.1
    fontFeature: "\"tnum\""
  card-rating:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "34px"
    fontWeight: 800
    lineHeight: 0.9
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "\"tnum\""
  body-small:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  status:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.08em"
  terminal:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  tick: "2px"
  s: "3px"
  m: "6px"
  tag: "12px"
  capsule: "14px"
  pill: "16px"
  round: "50%"
spacing:
  strip: "6px"
  stack: "8px"
  sign-rule: "16px"
  grid: "20px"
  sign: "32px"
  section-s: "64px"
  section: "112px"
  gutter: "clamp(16px, 3vw, 32px)"
  page: "1320px"
components:
  sign-plate:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.s}"
    height: "32px"
    width: "52px"
    padding: "0 8px"
  sign-title:
    textColor: "{colors.text}"
    typography: "{typography.headline}"
  sign-go:
    textColor: "{colors.text-2}"
    typography: "{typography.label}"
  status-line:
    backgroundColor: "#070e22"
    textColor: "{colors.text-3}"
    typography: "{typography.status}"
    padding: "6px 32px"
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.s}"
    height: "46px"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "#ffe066"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    height: "46px"
    padding: "0 20px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    height: "46px"
    padding: "0 8px"
  segmented-on:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    padding: "9px 16px"
  segmented-off:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    padding: "9px 16px"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    padding: "24px 26px"
  story-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    padding: "28px 30px"
  kick-lead:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.s}"
    padding: "9px 16px 8px"
  lower-third:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    height: "64px"
  lower-third-tab:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    width: "104px"
    padding: "0 12px"
  score-bug:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    height: "40px"
  score-bug-score:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.text}"
    width: "30px"
  club-chip:
    textColor: "{colors.fill-ink}"
    rounded: "{rounded.tick}"
    height: "22px"
    width: "42px"
    padding: "0 6px"
  scouting-plate:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    padding: "16px 16px 16px 22px"
  scouting-plate-hover:
    backgroundColor: "#1a2d60"
  scouting-plate-big:
    width: "340px"
    padding: "22px 22px 22px 30px"
  scouting-plate-mini:
    padding: "10px 10px 10px 14px"
  rating-plate:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    typography: "{typography.card-rating}"
    rounded: "{rounded.s}"
    width: "64px"
    padding: "6px 10px 5px"
  verdict-plate:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.s}"
    padding: "6px 12px"
  desk-report:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.m}"
    padding: "26px 30px"
  check-ok:
    backgroundColor: "rgb(47 210 122 / 0.14)"
    textColor: "{colors.up}"
    rounded: "{rounded.tag}"
    padding: "3px 10px"
  check-bad:
    backgroundColor: "rgb(255 90 103 / 0.16)"
    textColor: "{colors.down}"
    rounded: "{rounded.tag}"
    padding: "3px 10px"
  check-forecast:
    backgroundColor: "rgb(255 210 31 / 0.14)"
    textColor: "{colors.signal}"
    rounded: "{rounded.tag}"
    padding: "3px 10px"
  badge:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.capsule}"
    padding: "5px 12px"
  badge-live:
    backgroundColor: "rgb(47 210 122 / 0.15)"
    textColor: "{colors.up}"
  filter-chip:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.capsule}"
    padding: "5px 10px"
  segmented-small:
    padding: "6px 10px"
  eq-term:
    backgroundColor: "#0f1b40"
    textColor: "{colors.text}"
    typography: "{typography.figure}"
    rounded: "{rounded.s}"
    padding: "8px 14px"
  eq-total:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    typography: "{typography.figure}"
    rounded: "{rounded.s}"
    padding: "8px 14px"
  warn:
    backgroundColor: "rgb(255 210 31 / 0.1)"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    padding: "10px 14px"
  warn-failed-check:
    backgroundColor: "rgb(255 90 103 / 0.12)"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    padding: "10px 14px"
  asof-block:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    padding: "18px 22px"
  terminal-bar:
    backgroundColor: "{colors.terminal-amber}"
    textColor: "#120c00"
    typography: "{typography.terminal}"
    padding: "10px 32px"
---

# Design System: MATCHTEXT

## Overview

**Creative North Star: "The Analyst's Desk, On Air"**

MATCHTEXT is a club analyst's desk broadcast live. Every finding is carried by a piece of television furniture: score bugs, lower thirds, ranked broadcast strips, stat panels and a full-bleed score header, all set on deep broadcast navy under one signage yellow. The second grammar is stadium wayfinding: every section is headed by a numbered sector sign, a rectangular yellow number plate beside a large condensed caps title with a hairline running the full width beneath, and the top bar is a row of seven numbered sectors like the concourse signs of a ground. The third grammar is the game itself: a real football rolls, turns and flies through the interface, and every player is filed on a scouting plate, a navy card edged in his club's kit colour with his rating on a yellow signage plate and his playing DNA drawn as a seven-point glyph. Forecasts leave the studio entirely and run as a black-and-amber trading terminal set in mono.

The world is dense, legible from across a room, and accountable. Condensed caps carry anything that is read at a glance (names, codes, numbers, section titles); Barlow carries anything that is read closely (what a number means, the written reports on players and managers). A thin status line under the header states on every screen what season is shown, how fresh the data is in UK time, when the next round starts and when the site was built, and links to the data desk, where sources, coverage, event checks, calibration and a glossary back every figure. Colour is disciplined: the navy family is the whole canvas, yellow is the one house accent, green and red are strictly up and down (and, on trust marks, checked and failed), and every other colour on screen is a real club colour pulled from data. Navy surfaces are flat tonal steps with a faint top highlight; only the football casts a shadow. Charts are read without a legend hunt: each one writes its own reading onto the figure, with named axes, the direction of every band, dashed benchmarks, event tags carrying the minute and score, and live values beside the cursor. Motion is short, sporting and informational: the ball rolls into the title-race bar, bars grow, lines draw in, plates deal and their glyphs bloom, the score slots in; between sectors a navy stinger with a yellow leading edge wipes across carrying the sector plate; sector signs flip their plate, raise their title letter by letter and run their hairline out as they scroll into view; broadcast strips wipe on from the left; figures count up or, in the terminal, decode like a feed; rows and plates glide to their new places when a list re-sorts; scrolling is eased (Lenis). All of it disappears under reduced motion.

The retired pixel "Sticker Album" world (cream paper, stickers, pixel art) is gone and must not return. Player cards are FIFA-style by the user's explicit request (2026-10-02): shield-shaped, in gold, silver, bronze or black-and-gold finishes, with real player photos; they are a sanctioned sub-world like the forecast terminal, not a licence for metallic finishes elsewhere. The generic card dashboard is the named anti-reference.

**Key Characteristics:**
- Deep broadcast navy ground with tonal panel steps; panels have no borders, only a faint inset top highlight.
- One house accent, signage yellow, used for the active, the headline and the selected.
- Real club colours from data on every team-coloured fill, contrast-checked against the ground.
- Barlow Condensed caps for everything glanced at, Barlow for everything read, tabular numerals everywhere.
- Numbered sector signs over a full-width hairline as the wayfinding system; arrow plates where a section is not numbered.
- Broadcast furniture (bug, lower third, strip, slab) instead of generic cards wherever a finding has a subject.
- Players on navy scouting plates: kit-colour edge, yellow rating plate, a seven-point DNA glyph, raw-percentile meters.
- Trust marks everywhere a number could be doubted: status line, event checks, forecast status tags, live/replay badges, the data desk.
- Charts that label themselves: axes, directions, benchmarks (dashed), events and live values are written on the chart, not left to a key.
- Explanations that add up: where figures combine into a verdict, they are laid out as a sum ending in a yellow total.
- A real football as the motion motif: roll, turn, fly, ripple.
- The forecast terminal is a sealed sub-world: mono, amber, near-black.

## Colors

Broadcast navy canvas, one signage yellow, strict up/down semantics, one market cyan for calibration, and real club colours supplied per fixture.

### Primary
- **Signage Yellow** (`signal`): the one house accent. Sector-sign number plates, the active nav sector and its 3px underline, the "The model sees" plate in the home headline, the player verdict plate, the rating plate on every scouting plate, primary buttons, the almanac figure slab, the replay play button, cursor and filled slider track, the current replay minute, selected roster rows and the selected scouting plate's outline, focus outlines, text selection, link underlines, go-arrows, the status line's arrow, the "first" value in a ranked strip, the loading line, the model's series on the reliability chart, the scope figures and glossary directions on the data desk, the group heads of the tactics axis table, the "Stats say" total that closes the arithmetic of what decided a match, the sorted column head of the league table, the column heads of the how-it-works strip, the verdict column of a player comparison table, partial ("n of N") coverage on the data desk, and the "more than average" half of a territory difference map. Always paired with Signal Ink (`signal-ink`) when it is a fill.

### Secondary
- **Club Colours** (data, `web/data/index.json` `teams[].hex` / `hex2`): never tokens, always resolved at render time. `clubColour` takes a club's primary, falls back to its secondary, then white, whichever reaches 2.4:1 against the ground. `pairColours` guarantees the away side differs visibly from the home side (RGB distance over 150), falling back to white or signage yellow. `distinctColours` assigns multi-club charts from club colours and a spare set, keeping every series at least 120 apart. `inkOn` picks Fill Ink or white for text on any club fill. Club colour appears on chips, score-bug flags, header slabs, lower-third tabs, fixture probability bars, the title-race bar, chart series, DNA strands, goal cards, manager slabs, and on the scouting plate's kit edge, DNA glyph and attribute meters.

### Tertiary
- **Result Green** (`up`): up, won, rising, top-four, leading, good ratings; on trust marks, an event record that reconciles, the live season badge, the fresh-data dot on the status line and complete ("all") coverage on the data desk. Nothing decorative.
- **Result Red** (`down`): down, lost, fading, relegation, trailing, red cards (the red-card tag and line on the win-probability chart), poor ratings; on trust marks, an event record that does not reconcile, the warning panel that explains it, and coverage the source does not have ("not available").
- **Draw Slate** (`draw`): the draw share inside every home/draw/away probability bar; recessive by design so the two clubs carry the bar. The replay's win-probability chart runs its draw band one step darker (#2a3c6e) so full-width club bands read over it.
- **Level Grey-Blue** (`level`): the drawn/level state on result chips and score-state stacks, where the chip carries Fill Ink and must read as a peer of green and red.
- **Market Cyan** (`market`): the betting market's series (closing odds) on the reliability chart and its key; the "less than average" half of a territory difference map, opposite yellow; also one of the spare series colours `distinctColours` draws from. It is a chart encoding, never a UI accent.
- **Pitch Greens** (`pitch`, `pitch-stripe`): the turf and mowing stripes behind shot maps, line-ups and touch maps; the replay pitch runs darker (#081c14 / #0a2218) so shots read over it.

### Neutral
- **Studio Black** (`ground`, #050608): page ground (black since round 9, at the user's request) and the reference luminance for every club-colour contrast check. Panels stay navy, so the navy family now reads as lit studio furniture on a black set.
- **Studio Navy** (`ground-raised`): full-width bands (the kick-off hero's radial glow, the match header).
- **Gantry Navy** (`chrome`): the sticky header, footer, and the dark core of every score bug (score cells, hero score core, replay score, goal-card score). The status line beneath the header sits one step darker (#070e22).
- **Panel Navy** (`panel`) / **Raised Panel** (`panel-raised`): the two surface steps. Panels hold content (cards, scouting plates, the as-of block, the how-it-works strip, every replay chart); raised panels hold titles inside panels (rank-strip title cells, neutral chips, nav number plates, badges, active-filter chips, hover).
- **Inset Navy** (`panel-inset`): recessed rows inside a panel (replay feed events, substitution changes); the terms of a match's arithmetic sit on a half-step between inset and panel (#0f1b40).
- **Empty Track** (`track`): the unfilled part of every bar, strand and percentile track.
- **Rule Blue** (`line`) / **Soft Rule** (`line-soft`): the sector-sign hairline, table heads, control frames / row dividers, cell separators and the rule above a scouting plate's meters.
- **Floodlight White** (`text`), **Mist** (`text-2`), **Slate Label** (`text-3`): primary text; secondary reading text; labels, timestamps, captions and the status line.
- **Fill Ink** (`fill-ink`): dark text on light club colours, result chips, ratings and heat cells.

### Forecast Terminal sub-palette
Scoped to `.terminal` only: **Terminal Amber** (`terminal-amber`) for the command bar, headers, codes, filter labels, links and tracks; **Terminal Black** (`terminal-ground`) for the ground (the body ground switches to it on the forecast view); **Terminal Rule** (`terminal-line`) for 1px cell grids; **Terminal Text** (`terminal-text`) and **Terminal Dim** (`terminal-dim`) for reading and muted text, the forecast-log hashes included; **Terminal Up / Down** (`terminal-up`, `terminal-down`) for movers in the ticker and price tables.

### Named Rules
**The One Signal Rule.** Signage yellow is the only house accent. It marks what is active, selected, headline or actionable; it is never a surface tint, never a gradient, never a second decorative colour. Its only translucent use is the 10–14% ground of a trust mark (the forecast check, the caution panel, the small-sample tag), where it means "read this with care". Inside a chart it may encode one side of a comparison (the model's series, the "more than average" zones of a difference map), always named by a key or a label on the chart.

**The Real Colours Rule.** Team colour is always the club's own, resolved through `clubColour` / `pairColours` / `distinctColours` and inked with `inkOn` wherever it sits on navy, the scouting plate included. Never hard-code a club hex in CSS and never invent a palette for teams. Yellow may appear as a club stand-in only when the resolver falls back to it to separate two clashing sides.

**The Up-Down Rule.** Green means up, won, verified and complete; red means down, lost, failed and absent (a red card is a loss of a player). Nowhere else. A red club is a club colour, not a warning; a warning is never shown in a club's colour.

## Typography

**Display Font:** Barlow Condensed (with Arial Narrow), weights 500 to 800, self-hosted
**Body Font:** Barlow (with system-ui), weights 400, 500, 600 and 400 italic, self-hosted
**Label/Mono Font:** JetBrains Mono (with ui-monospace), weights 400 and 600, forecast terminal only

**Character:** Barlow Condensed is stadium signage and broadcast caption type: tall, tight, loud in caps at 800. Barlow is its readable sibling, same skeleton at text width, so the page reads as one family switching between shouting and explaining. Tabular numerals are on for the whole body so every column of figures aligns.

### Hierarchy
- **Display** (800, clamp 64–124px, 0.88, caps, -0.01em): the kick-off headline call only; the second line dims to #8f9dc6.
- **Scoreline** (800, clamp 72–128px, 0.95): the match header score; club codes on the header slabs run 800 at clamp 52–104px.
- **Name** (800, clamp 46–76px, 0.92, caps): a player's or manager's name on his page.
- **Headline** (800, clamp 28–44px, 1, caps): sector-sign titles.
- **Verdict** (800, clamp 30–48px, 1.05, caps, max 26ch): the one-sentence answer that opens "What decided the match?"
- **Story** (800, 30px, 1, caps): storyline panel titles; scope figures on the data desk also run 800 30px in yellow.
- **Title** (700, 19px, caps, 0.04em): card titles, rank-strip titles, panel captions (15px variant in replay figcaptions and sub-titles); glossary terms run 700 17px caps.
- **Figure** (800, 22px default, up to 56px for forecast probabilities): every number that is the point of its row, the as-of block's values and each term and total of a match's arithmetic included. Always condensed. On charts, live values at the cursor run 800 16px in Floodlight White with a 4px Broadcast Navy halo (paint-order stroke) so they read over any club colour; xG end totals run 800 15px in their club's colour; event tags 700 13px.
- **Card Rating** (800, 34px on a gallery plate, 50px big, 22px mini, 0.9): the rating on the yellow plate; the band word (Elite, Top, First XI, Squad) sits under it in 800 caps at 0.1em. The plate's head carries a small definition list (Rated as / Listed / Rank): terms 700 11px caps at 0.08em in Slate Label (12px big), values 600 12px in Mist (14px big) with the role code 800 15px in Floodlight White (20px big); the plate name 800 21px caps (30px big, 14px mini); the "Percentiles vs his position" label over the meters 700 11px caps in Slate Label; meter codes 700 12px (14px big) in Slate Label and meter values 700 14px (17px big).
- **Body** (400, 17px / 16px under 760px, 1.55): explanation; ledes at 18–20px in Mist, capped at 46–70ch. Written reports (scouting report, the desk in words) open with one 18–20px Floodlight White sentence, then continue at 17px in Mist, line-height 1.6–1.65, capped at 62–78ch.
- **Body Small** (400, 14–15px, 1.5): notes, meanings, sub-lines, breadcrumbs, the how-it-works steps, warning panels and data-table cells, in Slate Label or Mist, capped at 78ch.
- **Status** (Barlow 400, 13px, 12px under 760px, Slate Label): the status line only; its data-desk link is 500 in Mist.
- **Label** (700, 12–15px, caps, 0.08–0.12em, Slate Label or Mist): stat labels above figures, table heads, strip labels, the sign's "Open" link, check marks and badges (12–13px), chart axis ticks and the "X on top" labels on the pressure chart. A table head may carry a one-line Barlow 500 11px note beneath it in sentence case ("oldest → latest").
- **Radar axes** (700, 15px, caps, 0.05em): style axes, where neither end is better, in italic Slate Label; output axes, where more is better, in Floodlight White; an axis turned round so that higher means conceding less ends in "↺". The key beside the radar repeats the three conventions in the same styling.
- **Terminal** (JetBrains Mono 400, 13px, 1.5): everything inside the forecast terminal; heads 600 14px caps 0.1em; filter labels and status tags in caps.

### Named Rules
**The Glance-Read Rule.** If it is glanced at (name, code, number, heading, tab, button, tag), it is Barlow Condensed. If it is read (a sentence explaining a number, a written report, a definition), it is Barlow. Never set a paragraph in the condensed face.

**The Numbers-In-Words Rule.** Every dense figure screen has a written counterpart in Barlow: a scouting report and a "Why this rating" breakdown beside the scouting plate, "The desk in words" above a manager's data, an axis definition under every tactics axis, an expandable explanation under every terminal row. The report opens with its one-sentence verdict at the larger size, then explains each figure in plain language.

**The Notation Rule.** Arrows and marks inside a chart label or a sentence ("↓ from the top", "↑ from the bottom", "↺", "oldest → latest", the ↑/↓ on a sorted column) are typography, set in the surrounding face. Controls and icons (chevrons, arrows on links, the search glass, close buttons) are drawn inline SVG, never text glyphs.

**The Mono Quarantine Rule.** JetBrains Mono appears only inside the forecast terminal. The rest of the site never uses a mono face, not even for numbers or hashes; tabular Barlow does that job.

## Layout

A 1320px page (`page`) with a fluid gutter of clamp(16px, 3vw, 32px). Full-width bands (the kick-off hero, the match header, the terminal, the status line) run edge to edge with their content re-centred on the page width. Sections sit 112px apart (64px under 760px) and each opens with a sector sign: plate and title in a row, 16px of air, a 1px Rule Blue hairline across the full page width, then 32px before content. Content grids use 20px gaps (two- and three-column), broadcast strips stack at 4–8px so a set of rows reads as one graphic, scouting-plate galleries auto-fill 200px-minimum columns at 16px gaps (two columns at 12px on mobile). Wide asymmetric splits recur: 7fr/4fr for the kick-off hero (headline and bar left, lower-third calls right), 6fr/5fr for storylines (one large story panel beside two stacked) and the match story, 3fr/1fr for the race teaser chart and its key, 340px big plate plus fluid text for the player detail, 300px roster plus fluid desk for managers, two equal columns for calibration (reliability chart beside the tables).

The header is sticky at 64px with the status line directly under it (about 32px, a 5% white hairline on top); the match section nav sticks beneath; the league table and terminal tables keep their heads sticky while the body scrolls. Scroll padding accounts for all of it (170px).

**Numbering system.** The seven top sectors are numbered 01–07 (Matchday, Forecasts, Season race, Tactics, Players, Managers, Data). Each screen's head carries its sector number; its sections are numbered beneath it: home 01.1 Forecasts for the round, 01.2 The table, 01.3 The title race, 01.4 Storylines; 03.1 What repeats since 2021; 04.1 Territory, 04.2 The league on two axes, 04.3 Who's best at what; 05.1 Award races, 05.2 Hot and cold; 07.1 Sources, 07.2 What each number covers, 07.3 Coverage by season, 07.4 Event checks, 07.5 Calibration, 07.6 Glossary. A section that is not part of the numbered run (match-page sections, the season race's contender cases) carries a direction arrow on its plate instead. Sub-navs (match section tabs, autopsy tabs) are unnumbered.

**Replay grid.** The three time charts (chance of winning, expected goals so far, pressure) and the shot map each span the full width of the replay grid, stacked 16px apart and sharing one yellow cursor; only the line-up pitch and the event feed sit side by side. The chart SVGs keep fixed aspect ratios (1000:300 win probability, 1000:240 xG and pressure) and one shared minute axis (0' 15' 30' HT 60' 75' 90') with a dashed half-time rule.

**Filter rows.** Where a list can be narrowed, controls sit in one row above it: search, a segmented control, then labelled selects (Sort, Club, Minutes on the players gallery) in condensed caps labels, closed by a live count in Slate Label ("246 players · sorted by card rating"). When anything is narrowed, a row of active-filter chips follows, each removable, ended by a small "Reset" button. A checkbox toggle ("Established only") sits above a roster with the signal-yellow accent colour. Long lists show a first page and a "Show all N" button that turns into "Show the top 12" (or "the latest 8").

Breakpoints: 560px (the scouting-plate gallery drops to one column), 1180px (brand sub-line drops, sectors tighten), 1000px (header wraps and sectors become a horizontally scrolling row, all asymmetric splits and the calibration and glossary grids collapse to one column, the as-of block and how-it-works strip go to two columns, the pitch art shifts right at 70% opacity, rank strips reflow to three cells, terminal grid to one column), 760px (everything single column, signs stack their "Open" link under the title, fixtures and award rows re-grid into two lines, header slabs shrink to 96px high with 36px codes, the status line drops its build date).

## Elevation & Depth

Navy surfaces are flat. Depth among them is conveyed by tonal steps: ground, raised ground for bands, panel, raised panel for title cells and hover, inset navy for recessed rows, Gantry Navy for the chrome and score cores, the darker status line under it. Panels carry no border; a faint 1px inset highlight along their top edge is the only line, like the lit edge of a studio set. The scouting plate adds a 3.5% white wash over its top 45% and lifts 4px on hover by stepping to a lighter navy, never by a shadow. Emphasis comes from a signage-yellow rule or plate rather than lift. Overlays (search, autopsy) sit on a darkened scrim or a full-bleed darker navy (#070d20). The exception is physical: the football, the one object in the world, casts a soft drop shadow wherever it appears.

### Shadow Vocabulary
- **Panel highlight** (`box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05)`, 0.06 on the scouting plate): every panel: cards, story panels, the desk report, the how-it-works strip, scouting plates.
- **Ball drop** (`filter: drop-shadow(0 6px 6px rgb(0 0 0 / 0.35))`, slider thumb `box-shadow: 0 3px 8px rgb(0 0 0 / 0.45)`): the rolling kick-off ball and the football slider thumb.
- **Selection ring** (`box-shadow: 0 0 0 3px var(--signal)`): the selected or hovered manager dot on the dot plot; a ring, not a shadow.
- **Goal glint** (`filter: drop-shadow(0 0 1.2px rgb(255 210 31 / 0.9))`): goals on the replay shot map only.

### Named Rules
**The Tonal Depth Rule.** A navy surface is lifted by being a lighter navy, never by casting a shadow or drawing a border. If a new component needs to sit above another, step it up one panel tone or give it a yellow rule.

**The Ball Rule.** Only the football casts a shadow. Panels, plates, strips, bugs and signs never do.

## Shapes

Broadcast graphics are rectangles with small, tight corners: 3px (`s`) for strips, bugs, lower thirds, buttons, rows, warning panels, the sector-sign plate and the rating plate; 6px (`m`) for panels, cards, scouting plates, the as-of block and overlays; 2px (`tick`) for chips, bar segments, result chips and heat cells, 3px on meter tracks, 1px on thin tracks. The sector sign is a plain rectangle, a 52 × 32px yellow plate beside the title with a straight hairline beneath; nothing is slanted or clipped. The scouting plate is a plain navy rectangle whose left edge is a straight kit-colour bar (6px, 8px big, 4px mini) run flush by clipping. Rounded forms are reserved for three families: the football and the things you press to operate a control (the replay play button, close buttons, the 20px-radius Find capsule, active-filter chips at 14px `capsule`); small jump chips (16px, `pill`); and trust marks, which are soft capsules (event checks at 12px `tag`, badges at 14px `capsule`, the small-sample tag at 8px) with a 7px round dot where they state a live or passing condition. The DNA glyph is the one polygon: a seven-point radar on three heptagon rings. Benchmarks are dashed outlines (6 5 on radars, 3px dashed on their key swatch); guides on charts are dashed hairlines (6 6 at 25% white for 50%, 3 5 at 35% for half-time). Composite graphics clip their children (`overflow: hidden`) so a club-coloured tab, slab or edge runs flush to the container edge.

## Components

### Buttons
Signage-plate buttons: condensed caps, square-ish, direct.
- **Shape:** tight corners (3px), 46px tall, 0 20px padding, Barlow Condensed 700 16px caps at 0.06em.
- **Primary:** Signage Yellow fill with Signal Ink; hover lightens to #ffe066.
- **Outline:** transparent with a 2px Rule Blue border and Floodlight White text; hover turns the border yellow.
- **Ghost:** no border, Mist text, 8px side padding; hover turns the text white. Sits beside a primary as its quieter partner.
- **Hover / Focus:** a trailing arrow icon nudges 3px right (0.25s, the house ease); focus is a 2px yellow outline, 2px offset, everywhere.
- **Segmented control:** 1px Rule Blue frame, 3px radius, condensed caps 15px; the pressed segment is a yellow fill. A small variant (6px 10px, 13px) switches a side panel's measure (Points so far / Projected points).

### Chips
- **Club chip:** club code in condensed 700 13px on the club's own colour with `inkOn` ink, 22px tall, 2px corners. Neutral variant on Raised Panel.
- **Season tag:** Raised Panel, current season in yellow.
- **Result chips:** W/D/L squares in green, Level Grey-Blue and red with Fill Ink, always ordered oldest to latest, left to right, and the order is stated on the table head.
- **Active-filter chip:** a 14px-radius capsule on Raised Panel, Barlow 13px Floodlight White, with a 12px drawn close mark in Slate Label that turns yellow on hover; the whole chip removes its filter. A row of them ends with a small "Reset" button.

### Cards / Containers
- **Corner Style:** 6px.
- **Background:** Panel Navy, no border, the panel highlight along the top, 24px 26px padding; title in condensed 700 19px caps, with an optional Barlow 500 14px aside in Slate Label pushed to the right.
- **Shadow Strategy:** none beyond the highlight (see Elevation & Depth).
- **Collapsible:** a card can be a disclosure (the full player profile); its title row carries a yellow "Show" / "Hide" at the right.
- Use a card only when a panel has no subject to carry; if the content has a team, a player or a finding, reach for a broadcast component below.

### Inputs / Fields
- **Style:** Panel Navy field, 1px Rule Blue border, 6px corners, 54–62px tall, text in condensed 600 19–22px, a yellow search icon leading.
- **Selects:** Panel Navy, 1px Rule Blue border, 3px radius, Barlow 600 16px, labelled by a condensed 700 14px caps word in Slate Label.
- **Toggle:** a native checkbox at 18px with signal-yellow accent colour, a Barlow 14px Mist label.
- **Focus:** the global 2px yellow outline; the caret is yellow.
- **Range (the football slider):** the replay and "What changed?" scrubbers. A 6px track filled in Signage Yellow up to the thumb over 12% white; the thumb is a 26px football that rotates as it travels (14 degrees per minute).

### Navigation
- **Sector bar:** sticky Gantry Navy bar, 64px, seven sectors 01–07. Each sector is a numbered plate (Raised Panel, 26px min, 2px corners) plus a condensed 600 15px caps label in Mist. Hover lightens the plate to Rule Blue; the current sector's plate turns yellow with Signal Ink and gains a 3px yellow underline. Under 1000px the sectors wrap to their own horizontally scrolling row.
- **Status line:** directly under the sector bar on every screen, one step darker than Gantry Navy. A green 7px dot and the season with "data through" in UK time, the next round and its kick-off in UK time, the build date, and at the right a Mist "Sources and checks" link with a yellow arrow that goes to the data desk (hover yellow). 13px Barlow in Slate Label.
- **Breadcrumbs:** on match pages, above the header: Barlow 14px, links in Mist (hover yellow), separators and trail in Slate Label, the current page in Floodlight White.
- **Loading line:** during a fetch slow enough to notice (after 120ms), a 3px line sits under the header with a yellow sweep and a 20px football rolling along it.
- **Brand:** 36px yellow "MT" plate, MATCHTEXT in condensed 800 24px, a two-line caps sub-line that drops under 1180px.
- **Sub-navs (match sections, autopsy tabs):** unnumbered condensed caps tabs in Slate Label, current tab white with a 3px yellow underline.

### Sector Sign (signature)
The heading of every section. A rectangular yellow plate (52px min, 32px tall, 3px corners, condensed 800 18px number, or a 20px arrow icon when the section is not numbered) sits 16px from the title in headline caps. A 1px Rule Blue hairline runs the full page width 16px below. An optional "Open" text link sits at the right on the baseline: condensed 700 15px caps in Mist with a yellow arrow that nudges 4px on hover; it names its destination ("Forecast terminal", "Season race"). Under 760px the link drops under the title.

### Kick-off Hero (signature)
The home screen's opening band. A radial Studio Navy glow carries pitch-line art (halfway line, centre circle, penalty box, arc) at 10% white, drawn in with a 1.6s stroke animation. The h1 opens with "The model sees" on a small yellow signage plate (condensed 800 17–21px, 0.1em) and continues in display caps with the call, the second line dimmed. Beneath: a Mist lede, the title-race bar (58px, 3px gaps, club-colour segments with code and percentage, a "Rest" segment in 8% white), and a primary plus ghost button. A football rolls from the centre spot into the bar, fades, and the bar's segments grow in with a 70ms stagger. Three lower-third calls stand to the right; the latest round's score bugs run along the bottom behind a caps round label.

### Lower Third (signature)
A 64px strip: a coloured tab block (104px min, condensed 800 14px caps; yellow by default, the club's colour when the call is about a club), then a main line in condensed 700 21px and a sub-line in Mist, with a yellow arrow that nudges on hover when it links. Stacked at 8–10px; in the hero they sit on 86% Panel Navy over the pitch art.

### Score Bug (signature)
A 40px inline bug: 6px club-colour flag, club code, score cell on Gantry Navy, and an end tab (FT, kick-off time, or SHOCK in yellow for an upset). The match header scales it into the hero bug: two full club-colour slabs (150px min, codes at display scale, rounded only on their outer corners) around a Gantry Navy core with a status tab and the scoreline, whose digits slot down into place (0.7s, 80ms apart).

### Fixture Row
A round's fixtures as rows 4px apart, alternate rows on 2.5% white, hover to Panel Navy: UK kick-off time, home club right-aligned with its chip, a 30px home/draw/away bar whose segments carry their own percentages (club colours, Draw Slate middle), away club with its chip.

### Story Panels
One large panel beside two stacked (6fr/5fr, 16px gaps), each Panel Navy with 28px 30px padding: a 30px condensed caps title, a Mist lede under 52ch, content (a Golden Boot race of now-and-projected tracks, a list of chips), and a yellow caps "go" line with a nudging arrow pinned to the bottom. Hover lifts the panel one tone.

### Player Card (signature, FIFA-style)
A shield (clip-path polygon, notched shoulders, pointed base) at a 0.72 aspect ratio, sized in container units so one design serves gallery, big and mini sizes. Finish by card rating: black and gold for 88+ (gold type, inner gold keyline), gold for 80–87, silver for 68–79, bronze below, each a diagonal metallic gradient with fine 115° pinstripes and a soft-light sheen that follows the pointer while the card tilts. Front: rating at 800 21cqw, role code (CF, CDM, GK...), a club code chip in club colour, the player's cut-out photo (self-hosted under web/img/players, silhouette fallback) masked to fade at its base, the name on a banner between two keylines, and six attributes in two columns (value 800, code 600 in the dimmed ink). Tapping turns the card over (rotateY 180°, 0.7s): the back is dark navy with a club-colour top edge, the name and "style · #rank of N", the DNA glyph, seven strand bars in club colour with values, a yellow "Scouting report" button and a round turn-back button. Look-alike minis are single-sided buttons.

### Player Detail
The big plate beside the text column: a yellow verdict plate (condensed 800 15px caps, the player's one-line verdict), the name at Name size, club chip and minutes, the written scouting report, then **Why this rating**: a Panel Navy block titled "Why 88: rated as a creator" listing each strand of his role's blend as a row (label, its weight in Slate Label, a percentile track, the percentile), closed by a note on where he ranks. DNA strands follow. Picking a second player overlays him and adds a side-by-side comparison table (a row per measure, a column per player, the verdict column in 13px yellow). Below: radar, the season touch map on the pitch (max 640px), and look-alikes as mini plates, restricted to his own position group and said so; then the full profile as a collapsible card.

### How It Works Strip
Above the players gallery, a Panel Navy strip titled in card-title caps with four columns of plain answers (who is in it, what it measures, how it becomes one number, what it is not), each led by a condensed 700 14px caps heading in Signage Yellow over Barlow 14px Mist text. Two columns under 1000px, one under 760px.

### Broadcast Strips (signature)
- **Rank strip:** a Raised Panel title cell, then three club cells, each a club-colour code slab, name and figure (the leader's figure yellow at 26px), then a note cell.
- **Almanac strip:** a yellow figure slab (condensed 800 38px) and a titled body.
- **Manager KPI strip:** one Panel Navy strip of figure cells split by Soft Rules, each with a caps label, figure and a yellow rank line.

### Trust Marks
Small marks that tell a reader how far to trust what they are looking at.
- **Event check:** a condensed 700 12px caps capsule (12px radius, 3px 10px) beside a played match's status: green on 14% green with a leading dot when goals, scorers and substitutions reconcile ("Events checked", links to the data desk); red on 16% red when they do not; yellow on 14% yellow on unplayed matches ("Forecast · made before kick-off").
- **Warning panel:** a 3px-corner Barlow 15px panel in Floodlight White, 10px 14px padding. On 12% red under a match header whose event record fails its checks, naming what is off; on 10% yellow for cautions such as a small sample on the tactics comparison.
- **Live / replay badge:** a condensed 700 13px caps capsule on the season race: Raised Panel in Mist when replaying a finished season, green on 15% green with a leading dot when the season is live.
- **Small-sample tag:** a yellow-on-14%-yellow capsule after a manager's game count when he has fewer than 15.
- **Forecast status tags:** inside the terminal, a 1px outlined mono caps tag on every panel head stating what kind of number it is: made before kick-off, simulation, backtest.

### Data Desk (07)
The sector where every number is accounted for.
- **As-of block:** one Panel Navy strip of four cells split by Soft Rules, each a Slate Label caps label over a condensed 800 22px value (data through, next round, matches, build). Two by two under 1000px.
- **Data tables:** full width, Barlow 15px cells in Mist, 12px 14px row padding, Soft Rule row dividers, a 2px Rule Blue rule under condensed caps heads in Slate Label, row heads in condensed 700 16px; the model's column in bold white, short coverage in yellow.
- **Scopes list:** rows with a right-aligned yellow condensed 800 30px figure in a 110px column beside a Mist sentence saying what that number covers.
- **Coverage cells:** every cell of the coverage table states its coverage in words, never a blank: "all" in green (every match), "n of N" in yellow (some matches), "not available" in red (the source has none), "not collected" in italic Slate Label (not gathered for that season). A key in Barlow 13px repeats the four in their own styling beneath the table.
- **Reliability chart:** forecast probability against observed frequency on 10% white grid lines, a dashed white diagonal for perfect calibration, the model as a yellow line and dots, the market as a cyan line and dots, dot area scaled by the number of forecasts, with a key and a plain-language note beneath. Every dot is focusable and names its bin, its observed rate and its count; focus draws a 2.5px white ring. It sits beside the calibration tables (by season, by how sure the model was).
- **Downloads:** under the calibration panels, a row of outline buttons downloads the calibration bins and the backtest as CSV.
- **Glossary:** a two-column definition list (term in condensed 700 17px caps, then the definition in Mist and its direction, "More is better" or "Lower is better", in 13px yellow), Soft Rule between entries. It is addressable at #data/glossary, and every other screen's metric note links there.

**The One Definition Rule.** Every metric is defined once, in the glossary, with its direction; other screens name it the same way and link back rather than redefining it. "Clear chance" is MATCHTEXT's own count of shots worth 0.3 xG or more; "Big chance (FotMob)" is FotMob's analysts' judgement. The two are different measures and are never merged, relabelled as each other, or summed.

**The Provenance Rule.** Every screen says how fresh it is (the status line), every forecast says whether it was made before kick-off, simulated or backtested, and every played match says whether its event record reconciles. A new surface that shows a model number carries one of these marks.

### Replay (signature)
A control bar (52px round yellow play button, the football slider with club-coloured event markers, the current minute in yellow condensed 800 34px), jump chips, a live state row (score on Gantry Navy, probabilities, xG), and full-width panels whose charts all share one yellow 3px cursor on the shared minute axis. Future time is veiled by Panel Navy at 72%. New shots pop in (0.55s) and goals ring in yellow (1.2s); feed events fade down in (0.35s). Each panel's caption names the chart in title caps with a Barlow 13px key beside it.
- **Chance of winning:** the home band hangs from the top in the home colour, the away band rises from the bottom in the away colour, the draw fills between; both bands at 92% with a 2.5px Broadcast Navy seam along each edge so neighbouring colours never blur. A dashed 50% guide, "↓" and "↑" on the axis and in the key ("Leeds (↓ from the top)") say which way each side is measured. Goals and red cards are full-height 2px lines (white; red for a red card) with a tag above carrying the minute and the score ("34' 1–0", "61' red"). At the cursor, each side's live share is written in its band ("Leeds 64%"), flipping to the left of the cursor near the right edge.
- **Expected goals so far:** two 3px step lines in club colours over a labelled goals axis (0.5 steps, 1.0 above 2.5) on 8% grid lines, goals as 6px dots ringed in Gantry Navy, and each side's end total written past the line in its colour with its name ("1.31 Leeds"), nudged apart when close.
- **Pressure:** FotMob's momentum smoothed over three minutes and drawn as a mirrored area about a 40% white centre line, home above and away below at 85%, labelled "Leeds on top" and "Crystal Palace on top" in label caps at the top and bottom edges.

### What Decided the Match (signature)
After the verdict and its factor bars, the working is shown as a sum, separated by a Soft Rule. A Barlow 15px Mist line says what the units are and which way a minus points ("in goals for Leeds; a minus favours Crystal Palace"). Then a row of terms 6px apart: home advantage, each named factor, and the smaller factors together, each a 3px-corner block on #0f1b40 with a label caps name over a signed 22px figure; the row closes 6px further on with the total on a yellow plate ("Stats say", Signal Ink, its label in #3d3300). A Barlow sentence beneath compares the total with the actual result and names the gap as what the numbers cannot explain.

**The Show-The-Sum Rule.** When a verdict is built from parts, show the parts adding up to it, signed and in the same unit, with the total in yellow and the residual stated in words.

### Match Autopsy (signature)
A full-bleed overlay on #070d20 that fades in (0.3s): a yellow scalpel-icon title, a mini score bug, a round close button, unnumbered caps tabs, and panes of goal cards (club-colour minute slab, scorer, Gantry score cell, pitch and goal-mouth diagrams in which the ball flies into the net from the shot's origin and the net ripples, caps tags), what-changed tables with the football slider, a counterfactual picker, a tactical radar and touch maps.

### Tactics Dossier (04)
A club is opened as a dossier, not a chart. **Header:** one Panel Navy band split into a club-colour slab (the club code at 800 76px in `inkOn` ink, its league position beneath), the main column (a yellow **style label** plate such as "Possession and control" with "style label, read from the nine axes" in Slate Label, the club name at Name size, a one-sentence reading in Mist, and "Last five" result chips: a green/level/red letter cell beside the score and opponent, each a link to the match) and a two-by-two grid of condensed 800 34px figures (points, xG for, xG against, possession) each with its rank "2nd of 20". A yellow-tinted strip under it warns when a side has fewer than 8 games. **How they play:** a written read in Barlow (first sentence 19px Floodlight White, then 17px Mist) beside two panels, Strengths and Weak spots, each a list of output axes with the raw value, unit and a green or red rank. **Nine axes:** the radar (sticky on desktop, morphing from the previous club's shape) beside nine **axis tracks**: label, definition, value and rank over a thin track with words at each end ("Cedes the ball" to "Keeps the ball"), every other club as a faint dot in its own colour (tap to compare), the compared side as a ring (dashed white for a benchmark) and the club as a code plate in its colour; hovering a track lights its spoke and label on the radar in yellow. Style tracks and output tracks are grouped under yellow caps heads. **Territory:** two soft heat fields (the club's touches, in its colour running white-hot at the peak; the difference from the average club in yellow and cyan) with a cell cursor and a live readout under them, beside a "Share of their touches" panel of bars by third and down the flanks, each with a dashed white tick for the league average. **The league on two axes:** a scatter of every club as a code plate on any two axes (selects plus four presets), with dashed league-average lines, a ringed cross for the average top-four side and the four quadrants named in words at the corners; plates glide to new positions when the axes change; the selected club is ringed yellow, the compared one white.

### Charts, Radar and Player DNA
Race lines draw themselves in (stroke 1.4s) on the teaser and the full race. Radars are line-only on the ground: 10% white rings and spokes, 25% outer ring, series in club colours filled at 22–30% with a 2.5px stroke and dots. Axis labels follow the radar-axes style (style italic and muted, output white, "↺" on a reversed axis). A benchmark is a dashed outline (2px, 6 5) with no fill and no dots: on the tactics radar the league-average club or the top-four average in white, named by a dashed swatch in its card title; on a player radar the average of his position in 45% white and the top 10% of his position in Signage Yellow. DNA strands are 12px bars on Empty Track filled in the club colour, with a 4px comparison bar beneath.

**The Dashed Benchmark Rule.** A reference that is not a club or a player (an average, a top-four mean, a top-10% line, perfect calibration) is drawn as a dashed outline with no fill, so it can never be mistaken for a side.

### Territory Maps
On the tactics screen, two cards side by side on the pitch: **Where they have the ball**, the club's touches per game by zone in its own colour (18–100% opacity by volume), and **Against the average club**, a difference map in which zones where the club has more of the ball than the league-average club are Signage Yellow and zones with less are Market Cyan, opacity scaled by the gap and near-zero cells left as turf. A key ("more than average", "less than average", 12px squares) and a Barlow note sit beneath; each card title states the number of matches behind it.

### Season Race
The chart panel carries a large right-aligned **After round N** block in condensed 800 30px caps with "50 of 380 matches played" beneath in Slate Label. Beside the chart: "Tap up to three clubs to compare their lines" over the club legend, a small segmented toggle between points so far and projected points, and a table of clubs, that measure and the current chance. Under the chart, **Biggest moves in round N** lists the clubs whose chances moved most, each with the result behind the move.

### League Table
Heads are sort buttons: the sorted column's head turns yellow with ↓ or ↑ after it, and every head carries aria-sort. The form column head carries its note ("oldest → latest") beneath. Heads stay sticky under the header.

### Manager's Desk
A roster with an "Established only (15+ games)" toggle on by default and a small-sample tag on anyone under 15 games; a club-colour code slab (condensed 800, 3px corners), the manager's name at Name size, a won-drawn-lost record figure, then "The desk in words": a Panel Navy report (26px 30px) opening with a 20px Floodlight White sentence and one Mist paragraph per figure. Beneath it, the yellow-arrow signature lines on Panel Navy rows and the KPI strip.

### Forecast Terminal (signature, sealed)
Mono throughout. A full-width amber command bar with a black-on-amber brand code, a ticker of top movers in a 1px-ruled grid, and panels headed by an amber code (FIX, PRX, REC, EXP, LOG), a title and a status tag. Round and club filters sit above the fixture table as amber caps labels over dark selects. Tables have amber heads that stay sticky, amber round rows, white bold for the likeliest outcome and club swatches 8×14px. Every fixture row carries a drawn 12px amber chevron that turns 90 degrees (0.2s) as the row expands on click into a grid of plain explanations (model, expected goals, likeliest scores, goals markets, fair odds, market) with an amber link to the match preview. The forecast log lists live forecasts with the time they were made and a dim hash; it opens on the latest eight with a dim caption ("The 8 most recent of 41 entries.") and an outlined "Show all 41" button. Outlined amber buttons fill on hover. The site ground turns Terminal Black on this view.

### Live Desk (home)
A black strip under the kick-off headed by a yellow "Live desk" tag with a blinking red dot, then channel tabs (Table, Round N, Results, Stars, Title race, Tactics) in condensed caps, each with a 3px yellow progress rule. Channels advance every 7s (slower after a manual pick), pause under the pointer or focus, and take arrow keys. Each channel is a row of broadcast cells split by soft rules: club code slabs, a condensed 800 figure, a yellow caps kicker (BEST FORWARD, WENT ROGUE) and a Slate Label sub-line; cells wipe on with clip-path.

### Player Detail Additions (05)
**Where he plays:** a heat field on the site-wide ramp (deep purple, crimson, orange, signage yellow; mostly opaque, scaled to the 96th percentile) on a near-black pitch, toggled with his share of the side's touches by zone; two yellow figure tiles (share of the side's touches, share in his own zone); a match-by-match bar strip linking to each match; and a pass split bar (yellow: into the final third, draw slate: other) with line-breaking, long balls and accuracy. **Where he plays best:** a mini pitch of role bubbles sized by starts (best role ringed yellow, wide roles on his flank), beside role rows with a dumbbell from expected share of the chances (white tick) to actual (green or red dot). **Partnerships:** diverging chemistry bars around a dashed zero. Goalkeepers have their own glyph strands and card roles (shot-stopper, sweeper-keeper). **Award races:** a lead sentence with yellow 800 figures, a "why" line, a stacked chance-to-win bar, and lanes where the tally fills, then a football rolls out to the projected finish. **Hot and cold:** one board, each row a dumbbell from normal (hollow) to now (filled), the last five games as bars, and a σ figure.

### Ratings on the Pitch (match, played)
Both XIs drawn where FotMob's line-up graphic puts them (home attacking left to right): a club-colour shirt dot carrying a rating badge (8+ green, 7–8 pale green, 6–7 mist, under 6 red), a small green or red triangle on its corner when the rating is half a point or more off his own average, white goal dots and a yellow A for assists above and beside it, and the surname beneath with a dark halo. Benches run as two strips under the pitch; pointing at anyone fills a one-line readout.

### Match Replay (broadcast stage)
One stage watched without scrolling. A sticky control bar (play/pause, 1×/2×/4× speed, a scrubber whose goals are footballs ringed in the scorer's colour and whose cards and subs are small coloured ticks, each a jump button). Below, the cinematic pitch (7fr) beside a state panel (3fr): the clock in yellow 800 34px, a score bug, the live win/draw/loss bar, xG / shots / on-target as two-sided bars, who is pushing, and the latest event. Playback runs on a frame clock (0.42s a match minute at 1×), slows to 0.3× around cards and substitutions, and holds 2.2s on goals while a club-colour GOAL band wipes across the pitch. Every event shows as a lower-third caption on the pitch for 3–4s. Clicking a shot opens a card beside it: player, minute, outcome, xG in words, situation, on target, and the goal mouth for goals. A legend under the pitch draws each shot encoding. Charts sit below as tabs (chance of winning, expected goals, pressure, line-ups, every event), one at a time, all on the same clock.

### What Decided It (waterfall)
The margin built step by step in goals: home advantage, each learned factor, everything else, each bar starting where the last ended in the colour of the side it helped, its value at the right and a plain sentence beneath; then "The stats say" in yellow from zero, and "It finished" with a white marker at the real margin and a hatched bracket for the unexplained gap. A zero rule runs through every step; bars build in sequence when the card scrolls into view.

### Tactics Compare Strip
One sticky control under the header: season, club select, then "Compare with" League average / Top-four average / Nothing as outlined buttons (selected fills yellow), and a second row of every other club as its code plate in club colour (dimmed until hovered or selected, selected ringed white). The axis tracks are read-only: other clubs are dots named on hover, the compared club is its labelled code plate.

### Manager Additions (06)
The first-change chart is a swarm of club code plates on a zoomed minute scale with a dashed yellow league line and a live readout. "Inside his formation" draws each slot as a white ring where FotMob places it, joined by a dashed line to a club-colour dot at the average position of that slot's touches, with occupants listed and the players he moves between roles as chips.

### Motion Layer
GSAP (with ScrollTrigger, Flip and SplitText) and Lenis are vendored in `web/vendor/` and driven from `web/motion.js`; the site works without them. **Stinger:** between sectors only, a Gantry Navy panel with a 10px signage-yellow leading edge wipes in (0.3s, expo in-out), shows the sector plate and name at 800 clamp(40–84px), and wipes out as the page renders. **Kick-off haze:** a half-resolution WebGL field of slow navy noise behind the kick-off, lit faintly by the title favourite's club colour; paused off-screen, a still frame under reduced motion. **Ticker:** a Gantry Navy strip under the kick-off headed by a yellow "Live desk" tag, running this round's calls, the title odds and last round's results; it eases to a stop under the pointer or focus. **Pointer:** a soft lighter-navy pool follows the pointer on panels (never a shadow), primary buttons lean towards it, scouting plates tilt up to 9°. **Reveals:** sign plates flip, titles rise by letter through a mask and hairlines draw out; strips wipe on with clip-path; story and dossier panels rise 24px; figures count up from zero keeping their format; terminal cells decode. Re-sorts glide with Flip (player gallery, race table) or re-deal in order (league table).

## Do's and Don'ts

### Do:
- **Do** head every section with a sector sign: a yellow number plate where it belongs to the numbered run (01–07, then 01.1, 03.1, 05.2, 07.6 beneath), an arrow plate where it doesn't, the title in headline caps and the hairline across the full width.
- **Do** carry a finding in broadcast furniture (score bug, lower third, strip, slab, scouting plate) whenever it has a club, player or match as its subject.
- **Do** resolve every team colour on navy through `clubColour`, `pairColours` or `distinctColours`, and ink text on it with `inkOn`.
- **Do** set numbers in Barlow Condensed with tabular numerals and give each one a plain-language meaning in Barlow beside or beneath it; give every dense figure screen a written report.
- **Do** show kick-off times and data freshness in UK time (Europe/London), on every surface, whatever the reader's locale.
- **Do** mark provenance: the status line on every screen, a status tag on every forecast panel, an event check on every played match, and a link to the data desk where a number could be doubted.
- **Do** define a new metric once in the glossary with its direction, and keep "clear chance" (0.3 xG or more, MATCHTEXT's count) and "big chance (FotMob)" apart everywhere.
- **Do** make motion football: the ball rolls, turns, flies and ripples the net; bars grow; lines draw; plates deal and glyphs bloom. Keep it short with the house ease cubic-bezier(0.16, 1, 0.3, 1), cap staggers, and switch all of it off under prefers-reduced-motion.
- **Do** use Draw Slate for the draw share of any home/draw/away bar so the clubs carry it.
- **Do** write a chart's reading onto the chart: named axes, the direction each band is measured, events tagged with minute and score, end totals with the side's name, live values at the cursor, benchmarks dashed.
- **Do** show every active filter as a removable chip with a reset, state list truncation ("the 8 most recent of 41") with a way to show all, and state coverage in words.
- **Do** separate panels from the ground by tone and the faint top highlight, and keep them 112px apart as sections.

### Don't:
- **Don't** add a second house accent or tint surfaces with signage yellow; it marks the active, the selected and the headline, and tints only the ground of a trust mark.
- **Don't** use green or red for anything but up and down, won and lost, rising and fading, checked and failed.
- **Don't** cast drop shadows or draw 1px borders to separate navy panels; step the navy tone or add a yellow rule instead. Shadows belong to the football.
- **Don't** bring back the metal-tier player card, its shirt portrait or its foil shine, or present card ratings as anything other than MATCHTEXT's own.
- **Don't** slant, clip or overlap the sector-sign plates; the sign is a straight plate, a title and a hairline.
- **Don't** put a category label above a section title; the sign's plate and title carry the section. A plate above a headline is only allowed when it is part of what the headline says ("The model sees", a player's verdict).
- **Don't** use JetBrains Mono, amber or the terminal black outside the forecast terminal.
- **Don't** fill a benchmark outline or give it a club's colour; averages and reference lines are dashed and unfilled.
- **Don't** set sentences in Barlow Condensed or headings in Barlow.
- **Don't** number sub-navs or match sections; numbers belong to the sector system only.
- **Don't** merge, relabel or sum MATCHTEXT's clear chances with FotMob's big chances.
- **Don't** fall back to a generic card dashboard or bring back anything of the retired pixel sticker-album world (cream paper, stickers, pixel sprites).
