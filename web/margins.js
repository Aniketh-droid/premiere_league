// Fine margins: what the table hides. The ledger of points thrown away and won back, the great escapes
// and collapses, the club's goal clock, the routes to goal, and finisher-or-lucky. Data: data/margins.json
// (analysis/margins.py).
import { h, json, team, chip, crest, clubColour, inkOn, pct, num, signed, date, sign, note, ball } from "./core.js";
import { s } from "./charts.js";
import { moving } from "./motion.js";

export const margins = () => json("data/margins.json");

/** Bars grow from the halfway line the first time the block is seen. */
function growOnSight(root, sel) {
  if (!moving()) return;
  const bars = root.querySelectorAll(sel);
  window.gsap.set(bars, { scaleX: 0 });
  new IntersectionObserver((es, o) => { if (!es[0].isIntersecting) return; o.disconnect();
    window.gsap.to(bars, { scaleX: 1, duration: 0.9, ease: "expo.out", stagger: 0.025 }); }, { threshold: 0.15 }).observe(root);
}

// ---------------------------------------------------------------- home: the ledger, the escapes, the collapses

export function gameStateSection(IDX, M) {
  const S = M?.seasons?.[IDX.current];
  if (!S?.game_state?.clubs?.length) return null;
  const G = S.game_state.clubs;
  const max = Math.max(...G.map((r) => Math.max(r.dropped, r.won_back)), 1);
  const SORTS = [["net", "Net", (r) => -r.net], ["dropped", "Thrown away", (r) => -r.dropped], ["won_back", "Won back", (r) => -r.won_back], ["ahead", "Time in front", (r) => -r.mins.ahead]];
  let sort = "net";
  const seg = h("div.seg", { role: "group", "aria-label": "Order the ledger by" });
  const rows = h("ol.gs-rows");
  const draw = () => {
    seg.replaceChildren(...SORTS.map(([k, l]) => h("button", { type: "button", "aria-pressed": k === sort, onclick: () => { sort = k; draw(); } }, l)));
    const f = SORTS.find((x) => x[0] === sort)[2];
    rows.replaceChildren(...[...G].sort((a, b) => f(a) - f(b)).map((r) => {
      const c = clubColour(r.team_id);
      return h("li", { vars: { "--c": c } },
        h("a.gs-club", { href: `#club/${r.team_id}` }, chip(r.team_id), h("span", h("b", team(r.team_id).short),
          h("span.gs-time", { role: "img", "aria-label": `In front ${pct(r.mins.ahead)} of the time, level ${pct(r.mins.level)}, behind ${pct(r.mins.behind)}` },
            h("i.a", { style: { flexGrow: r.mins.ahead } }), h("i.l", { style: { flexGrow: r.mins.level } }), h("i.b", { style: { flexGrow: r.mins.behind } })))),
        h("span.gs-tug", { role: "img", "aria-label": `${team(r.team_id).name}: threw away ${r.dropped} points from ${r.led} games they led; won back ${r.won_back} from ${r.trailed} games they trailed` },
          h("span.gs-side.lost", h("i", { style: { width: `${(r.dropped / max) * 100}%` } }, h("b", r.dropped ? `−${r.dropped}` : ""))),
          h("span.gs-half"),
          h("span.gs-side.won", h("i", { style: { width: `${(r.won_back / max) * 100}%` } }, h("b", r.won_back ? `+${r.won_back}` : "")))),
        h("b.gs-net.dig", { "data-sign": r.net > 0 ? "up" : r.net < 0 ? "down" : "flat" }, r.net > 0 ? `+${r.net}` : r.net < 0 ? `−${-r.net}` : "0"));
    }));
    growOnSight(rows, ".gs-side i");
  };
  draw();
  const C = S.comebacks;
  const story = (x, kind) => {
    const opp = x.opp, at = x.home ? "v" : "at";
    const verb = kind === "escape" ? (x.result === "won" ? "Won" : "Drew") : (x.result === "lost" ? "Lost" : "Drew");
    return h("li", h("a.esc", { href: `#m/${x.page}`, vars: { "--c": clubColour(x.team_id), "--ink": inkOn(clubColour(x.team_id)) } },
      h("span.esc-odds", h("b", pct(x.p)), h("small", kind === "escape" ? (x.result === "won" ? `to win, at ${x.t}'` : `to take a point, at ${x.t}'`) : `to win, at ${x.t}'`)),
      h("span.esc-face", crest(x.team_id, 44), h("b.esc-score", x.score.replace("-", "–")), crest(opp, 44)),
      h("span.esc-line", `${verb} ${at} ${team(opp).short}`, h("small", date(x.date)))));
  };
  const net = [...G].sort((a, b) => b.net - a.net);
  return h("section.block#margins", sign(null, "Fine margins"),
    h("p.sec-lede", `The table counts the points. This counts the ones that got away and the ones dragged back: points thrown away from games a side led at any moment, and points taken from games it trailed. ${team(net[0].team_id).short} lead the league for coming back; ${team(net[net.length - 1].team_id).short} have let the most slip.`),
    h("div.gs-tools", seg),
    h("div.card.gs",
      h("div.gs-head", h("span", "Club · time in front, level, behind"), h("span.gs-ends", h("span", "← thrown away from winning positions"), h("span", "won back from losing positions →")), h("span", "Net")),
      rows),
    h("div.two.esc-wrap",
      h("div", h("h3.card-title.up", "Great escapes", h("small", "lowest chance overcome")), h("ol.esc-list", C.escapes.map((x) => story(x, "escape")))),
      h("div", h("h3.card-title.down", "Thrown away", h("small", "highest chance let go")), h("ol.esc-list", C.collapses.map((x) => story(x, "collapse"))))),
    note("Chances are the in-game win probabilities on each match page: the pre-match forecast, the score, the clock and red cards. Read the smallest ones as long, not exact: across both seasons, sides the model gave 3–10% to win went on to win about 11% of the time, so its long shots come in more often than it says. Tap a result for its full story."));
}

// ---------------------------------------------------------------- club page: when they score

export function clockSection(IDX, M, id) {
  const S = M?.seasons?.[IDX.current];
  const r = S?.game_state?.clubs?.find((x) => x.team_id === id);
  if (!r || !r.played) return null;
  const c = clubColour(id), slices = S.game_state.slices, lg = S.game_state.league.slices.map((x) => x * r.played);
  const top = Math.max(...r.slices_for, ...r.slices_against, ...lg, 1);
  const H = (v) => `${(v / top) * 100}%`;
  const cols = slices.map((l, k) => {
    const f = r.slices_for[k], a = r.slices_against[k], d = f - a;
    return h("li.gt-col", { "aria-label": `${l} minutes: scored ${f}, conceded ${a}; an average side ${lg[k].toFixed(1)}` },
      h("div.gt-up", h("i.gt-bar", { style: { height: H(f) } }, h("b", f)), h("i.gt-avg", { style: { bottom: H(lg[k]) } })),
      h("div.gt-mid", h("span", `${l.replace("+", "")}'`), h(`small.${d > 0 ? "up" : d < 0 ? "down" : "flat"}`, d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "even")),
      h("div.gt-down", h("i.gt-bar", { style: { height: H(a) } }, h("b", a)), h("i.gt-avg", { style: { top: H(lg[k]) } })));
  });
  const sum = (arr, from, to) => arr.slice(from, to).reduce((p, q) => p + q, 0);
  const halves = [[sum(r.slices_for, 0, 3), sum(r.slices_against, 0, 3)], [sum(r.slices_for, 3, 6), sum(r.slices_against, 3, 6)]];
  const best = r.slices_for.indexOf(Math.max(...r.slices_for)), worst = r.slices_against.indexOf(Math.max(...r.slices_against));
  const late = r.slices_for[5] - r.slices_against[5];
  const lines = [
    `First half ${halves[0][0]}–${halves[0][1]}, second half ${halves[1][0]}–${halves[1][1]}: ${halves[1][0] - halves[1][1] > halves[0][0] - halves[0][1] ? "they get stronger as games go on" : halves[1][0] - halves[1][1] < halves[0][0] - halves[0][1] ? "they fade after the break" : "no different either side of half-time"}.`,
    `Most dangerous ${slices[best].replace("+", "")}' (${r.slices_for[best]} scored); most exposed ${slices[worst].replace("+", "")}' (${r.slices_against[worst]} conceded).`,
    late > 1 ? `They win the last quarter of an hour, ${r.slices_for[5]}–${r.slices_against[5]}: points come late.` : late < -1 ? `They lose the last quarter of an hour, ${r.slices_for[5]}–${r.slices_against[5]}: points slip late.` : `The last quarter of an hour is even, ${r.slices_for[5]}–${r.slices_against[5]}.`,
  ];
  return h("section.block", sign(null, "When they score", { href: `#club/${id}/tactics`, go: "Tactics" }),
    h("div.gt-wrap", { vars: { "--c": c } },
      h("div.card.gt-card",
        h("div.gt-key", h("span", h("i.k-for"), "scored"), h("span", h("i.k-ag"), "conceded"), h("span", h("i.k-avg"), "an average side over the same games")),
        h("ol.gt", { role: "list" }, cols)),
      h("div.gt-read",
        h("dl.clk-figs",
          h("div", h("dt", "Won back from behind"), h("dd.dig", { "data-sign": "up" }, `+${r.won_back}`), h("small", `points, in ${r.trailed} games they trailed`)),
          h("div", h("dt", "Thrown away when ahead"), h("dd.dig", { "data-sign": "down" }, `−${r.dropped}`), h("small", `points, in ${r.led} games they led`)),
          h("div", h("dt", "Time in front"), h("dd.dig", pct(r.mins.ahead)), h("small", `level ${pct(r.mins.level)}, behind ${pct(r.mins.behind)}`))),
        h("ul.gt-lines", lines.map((t) => h("li", t))))),
    note("Every league goal this season by the quarter of an hour it came in, kick-off on the left. Stoppage time counts with the quarter it ends. The figure between the bars is the goal difference in that spell."));
}

// ---------------------------------------------------------------- tactics: the routes to goal

export function routesCard(M, season, id) {
  const H = M?.seasons?.[season]?.how, T = H?.clubs?.[id];
  if (!T) return null;
  const c = clubColour(+id), L = H.league;
  const max = Math.max(...H.kinds.flatMap(({ key }) => [T.for[key], T.against[key], L.for[key], L.against[key]]), 0.05);
  const W = (v) => `${(v / max) * 100}%`;
  const ratio = (side, k) => (T[side][k] + 0.02) / (L[side][k] + 0.02);
  const edge = H.kinds.reduce((a, k) => (ratio("for", k.key) > ratio("for", a.key) ? k : a));
  const soft = H.kinds.reduce((a, k) => (ratio("against", k.key) > ratio("against", a.key) ? k : a));
  const row = ({ key, label }) => h("li",
    h("span.rt-side.ag", { role: "img", "aria-label": `${label}: allows ${num(T.against[key], 2)} xG a game, league ${num(L.against[key], 2)}` },
      h("small", `${T.goals_against[key]} conceded`), h("i", { style: { width: W(T.against[key]) } }, h("b", num(T.against[key], 2))), h("u", { style: { right: W(L.against[key]) } })),
    h("span.rt-label", label),
    h("span.rt-side.fo", { role: "img", "aria-label": `${label}: makes ${num(T.for[key], 2)} xG a game, league ${num(L.for[key], 2)}` },
      h("i", { style: { width: W(T.for[key]) }, vars: { "--c": c, "--ink": inkOn(c) } }, h("b", num(T.for[key], 2))), h("u", { style: { left: W(L.for[key]) } }), h("small", `${T.goals_for[key]} scored`)));
  const card = h("div.card.routes",
    h("div.rt-head", h("span", "← allowed, xG a game"), h("span", "made, xG a game →")),
    h("ol.rt-rows", H.kinds.map(row)),
    h("p.rt-read", `Their edge: ${edge.label.toLowerCase()}, ${num(T.for[edge.key], 2)} xG a game against a league ${num(L.for[edge.key], 2)}. Their soft spot: ${soft.label.toLowerCase()}, allowing ${num(T.against[soft.key], 2)} against ${num(L.against[soft.key], 2)}.`),
    note(`Every shot's xG by how the chance came, per game over ${T.games} games. The thin marks are the league average. Open play includes individual dribbles; other set pieces are free kicks, throw-in routines and second phases.`));
  requestAnimationFrame(() => growOnSight(card, ".rt-side i"));
  return card;
}

// ---------------------------------------------------------------- players: finisher or lucky?

export function finishingSection(M, onPick) {
  const F = M?.finishing;
  if (!F?.players?.length) return null;
  let view = "shooters";
  const seg = h("div.seg", { role: "group", "aria-label": "Show" });
  const body = h("div.fin-body");
  const strip = (x, { lo, hi, expect, actual, good }) => {
    const top = Math.max(hi, actual, Math.ceil(expect)) + 1;
    const X = (v) => `${(v / top) * 100}%`;
    return h("span.fin-track", { role: "img", "aria-label": `${x.name}: ${actual} against ${num(expect, 1)} expected; 95% of the time between ${lo} and ${hi}` },
      h("i.fin-band", { style: { left: X(lo), width: `calc(${X(hi - lo)})` } }),
      h("i.fin-exp", { style: { left: X(expect) } }),
      h(`span.fin-mark${good == null ? "" : good ? ".good" : ".bad"}`, { style: { left: X(actual) } }, ball("fin-ball"), h("b", actual)));
  };
  const draw = () => {
    seg.replaceChildren(...[["shooters", "Shooters"], ["keepers", "Keepers"]].map(([k, l]) => h("button", { type: "button", "aria-pressed": k === view, onclick: () => { view = k; draw(); } }, l)));
    if (view === "shooters") {
      const P = F.players, clear = P.filter((p) => p.verdict !== "inside");
      const shown = [...P.slice(0, 10), ...P.slice(-4).reverse()];
      body.replaceChildren(
        h("p.fin-lead", h("b.big", clear.length), ` of ${P.length} players with ${F.min_shots}+ shots finish clear of luck. `,
          clear.length ? `${clear.map((p) => p.name).join(", ")}: goals the range of their own shots can't explain.` : "Everyone else's gap is what chance alone would produce."),
        h("div.fin-head", h("span", "Player"), h("span", "Goals ● against xG │ · shaded: 95% of what his shots would score"), h("span", "Goals − xG"), h("span", "Placement")),
        h("ol.fin-rows", shown.map((p, i) => h(`li${i === 10 ? ".gap" : ""}`,
          h("button.fin-who", { type: "button", onclick: () => onPick?.(p.player_id) }, p.team_id ? chip(p.team_id) : null, h("b", p.name), h("small", `${p.shots} shots · ${num(p.xg_shot, 2)} xG each`)),
          strip(p, { lo: p.lo, hi: p.hi, expect: p.xg, actual: p.goals, good: p.verdict === "above" ? true : p.verdict === "below" ? false : null }),
          h(`b.fin-diff.${p.diff >= 0 ? "up" : "down"}`, signed(p.diff, 1)),
          h("span.fin-place", { title: "xGOT minus xG on his shots on target: + means he places the ball better than the chance alone" }, signed(p.placement, 1))))),
        note(`Non-penalty shots since ${F.seasons[0]}. The band is where his goals would land 95 times in 100 if every shot went in at its xG; only a ball outside it is more than luck. Placement is xGOT minus xG on target: where he put the ball, beyond how good the chance was. The bottom four are the furthest below their chances.`));
    } else {
      const K = F.keepers, clear = K.filter((k) => k.verdict !== "inside");
      body.replaceChildren(
        h("p.fin-lead", h("b.big", clear.length), ` of ${K.length} keepers facing ${F.min_faced}+ shots on target stand out from luck. `,
          clear.length ? `${clear.map((k) => `${k.name} (${k.verdict === "above" ? "better" : "worse"})`).join(", ")}.` : ""),
        h("div.fin-head", h("span", "Keeper"), h("span", "Conceded ● against xGOT faced │ · shaded: 95% of what those shots would score"), h("span", "Prevented"), h("span", "Faced")),
        h("ol.fin-rows", K.map((k) => h("li",
          h("button.fin-who", { type: "button", onclick: () => onPick?.(k.player_id) }, k.team_id ? chip(k.team_id) : null, h("b", k.name), h("small", `${k.faced} on target`)),
          strip(k, { lo: k.lo, hi: k.hi, expect: k.xgot, actual: k.conceded, good: k.verdict === "above" ? true : k.verdict === "below" ? false : null }),
          h(`b.fin-diff.${k.prevented >= 0 ? "up" : "down"}`, signed(k.prevented, 1)),
          h("span.fin-place", k.faced)))),
        note("Goals prevented: the xGOT of every shot on target he faced (how likely each was to go in, once its placement is known) minus the goals he let in. A ball left of the band is a keeper stopping more than luck allows."));
    }
  };
  draw();
  return h("section.block", sign(null, "Finisher or lucky?"),
    h("p.sec-lede", "A striker ten goals above his xG might be a great finisher or a man on a hot run. His own shots say which: replay each one at its xG and see how far his goals sit from what chance alone would give."),
    h("div.gs-tools", seg), h("div.card.fin", body));
}

// ---------------------------------------------------------------- players: match-winners

export function winnersSection(IDX, M, onPick) {
  const W = M?.seasons?.[IDX.current]?.winners;
  if (!W?.players?.length) return null;
  const P = W.players, top = Math.max(...P.map((p) => p.points), 0.1);
  const big = P.reduce((a, p) => (p.best.value > a.best.value ? p : a));
  const rows = h("ol.mw-rows", P.map((p) => h("li", { vars: { "--c": clubColour(p.team_id) } },
    h("button.fin-who", { type: "button", onclick: () => onPick?.(p.player_id) }, chip(p.team_id), h("b", p.name), h("small", `${p.goals} goal${p.goals === 1 ? "" : "s"} · ${num(p.points / p.goals, 2)} points each`)),
    h("span.mw-string", { role: "img", "aria-label": `${p.name}: goals worth ${p.values.join(", ")} points` },
      h("span.mw-fill", { style: { width: `${(p.points / top) * 100}%` } },
        p.values.map((v) => h(`i${v >= 1 ? ".big" : ""}`, { style: { flexGrow: Math.max(v, 0.02) }, title: `${num(v, 2)} points` })))),
    h("b.mw-pts.dig", { "data-sign": "up" }, num(p.points, 1)),
    h("a.mw-best", { href: `#m/${p.best.page}`, title: "His most valuable goal" }, h("b", `${p.best.t}'`), ` v ${team(p.best.opp).short}`, h("small", `+${num(p.best.value, 2)}`)))));
  growOnSight(rows, ".mw-fill");
  return h("section.block", sign(null, "Match-winners"),
    h("p.sec-lede", `Not every goal is worth the same. Each one here is priced by what it did to its side's expected points the moment it went in: a late winner in a level game is worth about two, the fifth in a rout next to nothing. This season's average goal is worth ${num(W.per_goal, 2)}. The most valuable so far: ${big.name}, ${big.best.t}' against ${team(big.best.opp).short}, +${num(big.best.value, 2)}.`),
    h("div.card.mw",
      h("div.mw-head", h("span", "Scorer"), h("span", "Each bead a goal, as wide as the points it added"), h("span", "Points"), h("span", "Biggest goal")),
      rows),
    note("Expected points come from the in-game win probabilities on each match page (pre-match forecast, score, clock, red cards). Penalties count; own goals have no scorer and are left out. Gold beads added a point or more."));
}
