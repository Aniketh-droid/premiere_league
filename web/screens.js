// The analysis screens: forecast terminal, season race, tactical radar, player DNA, manager's desk.
import { state, h, json, team, chip, crest, clubColour, distinctColours, inkOn, pct, num, signed, date, fullDate, icon, sign, note, fairOdds, seasonShort, ball } from "./core.js";
import * as C from "./charts.js";
import { bumpSection } from "./home.js";
import { openPop } from "./pop.js";
import { scrollToEl, flip, moving } from "./motion.js";
import { margins, routesCard, finishingSection, winnersSection } from "./margins.js";

const page = (...kids) => h("div.page.screen", ...kids);
const screenHead = (num, title, lede) => h("header.screen-head", sign(num, title, { level: "h1" }), lede ? h("p.sec-lede", lede) : null);

// ================================================================ 02 forecast terminal

export async function renderForecast(main) {
  const [F, IDX] = [await json("data/forecast.json"), state.IDX];
  const rounds = [...new Set(F.fixtures.map((f) => f.round))].sort((a, b) => a - b);
  let showRounds = 2, roundSel = "", clubSel = "";
  const open = new Set();
  const priced = F.fixtures.filter((f) => f.market).length;

  const arrow = (v) => (v > 0.005 ? h("span.t-up", icon("up"), pct(v, 1)) : v < -0.005 ? h("span.t-down", icon("down"), pct(-v, 1)) : h("span.t-flat", "no change"));
  const fixturesBody = h("tbody");
  function drawFixtures() {
    const list = F.fixtures.filter((f) => (roundSel ? String(f.round) === roundSel : rounds.indexOf(f.round) < showRounds) && (!clubSel || String(f.home) === clubSel || String(f.away) === clubSel));
    if (!list.length) return fixturesBody.replaceChildren(h("tr", h("td", { colspan: 12 }, "No fixtures match these filters.")));
    fixturesBody.replaceChildren(...list.map((f, i) => {
      const edge = f.market ? f.pred.map((p, k) => p - f.market.probs[k]) : null;
      const bigEdge = edge ? edge.reduce((a, v, k) => (Math.abs(v) > Math.abs(a.v) ? { v, k } : a), { v: 0, k: 0 }) : null;
      const newRound = i === 0 || list[i - 1].round !== f.round;
      return [
        newRound ? h("tr.t-round", h("td", { colspan: 12 }, `Round ${f.round}`)) : null,
        h("tr.t-row", { tabindex: 0, "aria-expanded": open.has(f.page), onclick: () => { open.has(f.page) ? open.delete(f.page) : open.add(f.page); drawFixtures(); },
          onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open.has(f.page) ? open.delete(f.page) : open.add(f.page); drawFixtures(); } } },
          h("td.t-dim", icon("chev", `t-chev${open.has(f.page) ? " open" : ""}`), date(f.date, true)),
          h("td", h("span.t-fix", h("span", team(f.home).code), h("span.t-dim", "v"), h("span", team(f.away).code))),
          f.pred.map((p, k) => h(`td.t-num${p === Math.max(...f.pred) ? ".t-hi" : ""}`, pct(p))),
          h("td.t-num.t-dim.hide-s", f.pred.map(fairOdds).join(" / ")),
          priced ? h("td.t-num.hide-s", f.market ? f.market.probs.map((p) => pct(p)).join(" / ") : h("span.t-dim", "no price yet")) : null,
          priced ? h("td.t-num.hide-s", bigEdge && Math.abs(bigEdge.v) >= 0.005 ? h(bigEdge.v > 0 ? "span.t-up" : "span.t-down", `${["H", "D", "A"][bigEdge.k]} ${signed(bigEdge.v * 100, 1)}`) : h("span.t-dim", "–")) : null,
          h("td.t-num", `${num(f.xg[0], 2)}–${num(f.xg[1], 2)}`),
          h("td.t-num.hide-s", `${f.top[0].h}-${f.top[0].a} ${pct(f.top[0].p)}`),
          h("td.t-num.hide-s", pct(f.markets["over_2.5"])),
          h("td.t-num.hide-s", pct(f.markets.btts))),
        open.has(f.page) ? h("tr.t-open", h("td", { colspan: 12 }, h("div.t-explain",
          h("div", h("span.t-dim", "Model"), h("b", `${team(f.home).short} ${pct(f.pred[0])} · draw ${pct(f.pred[1])} · ${team(f.away).short} ${pct(f.pred[2])}`)),
          h("div", h("span.t-dim", "Expected goals"), h("b", `${num(f.xg[0], 2)} – ${num(f.xg[1], 2)}`)),
          h("div", h("span.t-dim", "Likeliest scores"), h("b", f.top.map((t) => `${t.h}-${t.a} ${pct(t.p)}`).join(" · "))),
          h("div", h("span.t-dim", "Goals"), h("b", `over 2.5 ${pct(f.markets["over_2.5"])} · both score ${pct(f.markets.btts)} · clean sheets ${pct(f.markets.home_clean_sheet)} / ${pct(f.markets.away_clean_sheet)}`)),
          h("div", h("span.t-dim", "Fair odds"), h("b", f.pred.map(fairOdds).join(" / ")), h("span.t-dim", " (1 ÷ the model's probability: what a price would be with no bookmaker margin; not a bookmaker's price)")),
          f.logged ? h("div", h("span.t-dim", `Since first logged, ${date(f.logged.made_at, true)}`), h("b", f.pred.map((x, k) => `${["H", "D", "A"][k]} ${signed((x - f.logged.probs[k]) * 100, 1)}`).join(" · ")),
            h("span.t-dim", " points of probability; the model is refitted as new results arrive and when line-ups are confirmed")) : null,
          h("div", h("span.t-dim", "Market"), h("b", f.market ? f.market.probs.map((x) => pct(x)).join(" / ") : "not posted yet")),
          h("div", h("button.t-btn", { type: "button", onclick: (e) => { e.stopPropagation(); openPop(f.page); } }, "Quick look"), " ", h("a.t-link", { href: `#m/${f.page}` }, "Open the match preview: team news, scorers, cards →"))))) : null,
      ];
    }).flat().filter(Boolean));
  }
  drawFixtures();
  const more = h("button.t-btn", { type: "button", onclick: () => { showRounds = showRounds >= rounds.length ? 2 : rounds.length; more.textContent = showRounds >= rounds.length ? "Next two rounds only" : `All ${rounds.length} rounds`; drawFixtures(); } }, `All ${rounds.length} rounds`);

  const prices = Object.entries(F.prices).map(([t, v]) => ({ t: +t, ...v })).sort((a, b) => b.title - a.title || b.top4 - a.top4 || a.releg - b.releg);
  const bt = IDX.model.backtest, P = IDX.model.backtest_pooled, E = IDX.model.explain, L = IDX.live;
  const movers = prices.filter((p) => p.prev).map((p) => ({ ...p, move: Math.max(Math.abs(p.title - p.prev.title), Math.abs(p.top4 - p.prev.top4), Math.abs(p.releg - p.prev.releg)) }))
    .sort((a, b) => b.move - a.move).slice(0, 8);

  main.replaceChildren(h("div.terminal",
    h("div.t-bar",
      h("span.t-brand", "FT"), h("h1.t-title", "Forecast terminal"),
      h("span.t-dim", `after round ${F.as_of_round} · ${F.fixtures.length} fixtures priced by the model · times UK`),
      h("span.t-clock", `built ${state.IDX.generated.replace("T", " ").slice(0, 16)}`)),
    h("div.t-ticker", { role: "region", "aria-label": "Biggest moves in season prices since the last round", tabindex: 0 },
      h("span.t-ticker-label", "Top movers"),
      h("div.t-ticker-track", movers.map((p) => {
        const k = [["title", "title"], ["top4", "top 4"], ["releg", "drop"]].sort((x, y) => Math.abs(p[y[0]] - p.prev[y[0]]) - Math.abs(p[x[0]] - p.prev[x[0]]))[0];
        return h("span.t-tick", h("b", team(p.t).code), h("span", k[1]), h("span.t-hi", pct(p[k[0]])), arrow(p[k[0]] - p.prev[k[0]]));
      }))),
    (() => {
      const r0 = Math.min(...F.fixtures.map((f) => f.round)), cur = F.fixtures.filter((f) => f.round === r0);
      const fav = [...cur].sort((x, y) => Math.max(y.pred[0], y.pred[2]) - Math.max(x.pred[0], x.pred[2]))[0];
      const close = [...cur].sort((x, y) => Math.max(...x.pred) - Math.max(...y.pred))[0];
      const goals = [...cur].sort((x, y) => (y.xg[0] + y.xg[1]) - (x.xg[0] + x.xg[1]))[0];
      const call = (k, f, line) => h("button.t-call", { type: "button", onclick: () => openPop(f.page) }, h("span.t-code", k), h("b", `${team(f.home).code} v ${team(f.away).code}`), h("span", line), h("span.t-dim", "open ↗"));
      return h("div.t-calls", h("span.t-calls-l", `Round ${r0}: the loudest calls`),
        call("FAV", fav, `${team(fav.pred[0] >= fav.pred[2] ? fav.home : fav.away).short} ${pct(Math.max(fav.pred[0], fav.pred[2]))}`),
        call("CLS", close, `${pct(close.pred[0])} · ${pct(close.pred[1])} · ${pct(close.pred[2])}`),
        call("GLS", goals, `${num(goals.xg[0] + goals.xg[1], 2)} xG expected`));
    })(),
    h("div.t-grid",
      h("section.t-panel.wide",
        h("div.t-filters",
          h("label", h("span", "Round"), h("select", { onchange: (e) => { roundSel = e.target.value; drawFixtures(); } }, h("option", { value: "" }, "Next two"), rounds.map((r) => h("option", { value: r }, `Round ${r}`)))),
          h("label", h("span", "Club"), h("select", { onchange: (e) => { clubSel = e.target.value; drawFixtures(); } }, h("option", { value: "" }, "All clubs"),
            [...new Set(F.fixtures.map((f) => f.home))].sort((a, b) => team(a).name.localeCompare(team(b).name)).map((t) => h("option", { value: t }, team(t).name))))),
        h("h2.t-head", h("span.t-code", "FIX"), "Upcoming forecasts", h("span.t-status", "made before kick-off"), h("span.t-dim", priced ? "model H / D / A, fair odds, market, edge, xG, likeliest score, over 2.5, both score" : "model H / D / A, fair odds, xG, likeliest score, over 2.5, both score · kick-offs UK time"), more),
        h("div.t-scroll", h("table.t-table",
          h("thead", h("tr", ["Kick-off", "Fixture", "H", "D", "A"].map((x) => h("th", x)), h("th.hide-s", "Fair odds"), priced ? h("th.hide-s", "Market") : null, priced ? h("th.hide-s", "Edge") : null, h("th", "xG"), h("th.hide-s", "Top score"), h("th.hide-s", "O2.5"), h("th.hide-s", "BTTS"))),
          fixturesBody)),
        h("p.t-note", priced ? "Edge: the model minus the market's margin-free price, on the outcome where they disagree most." : "Market: no bookmaker prices are posted for these fixtures yet (football-data.co.uk carries them a few days before each round). Market and edge columns appear here once they are.")),
      h("section.t-panel",
        h("h2.t-head", h("span.t-code", "PRX"), "Season prices", h("span.t-status", "simulation"), h("span.t-dim", "change since the last round")),
        h("div.t-scroll", h("table.t-table",
          h("thead", h("tr", h("th", "Club"), h("th", "Pts"), h("th", "xPts"), h("th", "Title"), h("th", ""), h("th", "Top 4"), h("th", ""), h("th", "Drop"), h("th", ""))),
          h("tbody", prices.map((p) => h("tr",
            h("td", h("span.t-fix", h("span.t-sw", { vars: { "--c": clubColour(p.t) } }), team(p.t).short)),
            h("td.t-num", p.pts), h("td.t-num.t-dim", num(p.xpts, 0)),
            h("td.t-num", pct(p.title)), h("td.t-num", p.prev ? arrow(p.title - p.prev.title) : ""),
            h("td.t-num", pct(p.top4)), h("td.t-num", p.prev ? arrow(p.top4 - p.prev.top4) : ""),
            h("td.t-num", pct(p.releg)), h("td.t-num", p.prev ? arrow(-(p.releg - p.prev.releg)) : "")))))),
        h("p.t-note", `Drop arrows point up when the danger falls. From 5,000 simulations of the rest of ${IDX.current}: the same figures as the home page and the season race.`)),
      h("section.t-panel",
        h("h2.t-head", h("span.t-code", "REC"), "Track record", h("span.t-status", "backtest"), h("span.t-dim", "ranked probability score, lower is better")),
        h("div.t-scroll", h("table.t-table",
          h("caption.t-cap", "Gap = model minus market, with its 95% interval: an interval that includes zero means the difference is within noise."),
          h("thead", h("tr", h("th", "Season"), h("th", "Games"), h("th", "Model"), h("th", "Market"), h("th", "Naive"), h("th", "Gap"))),
          h("tbody", Object.entries(bt).map(([s, b]) => h("tr",
            h("td", seasonShort(s)), h("td.t-num", b.n), h("td.t-num.t-hi", b.model_rps.toFixed(4)), h("td.t-num", b.market_rps?.toFixed(4) ?? "–"), h("td.t-num.t-dim", b.naive_rps.toFixed(4)),
            h("td.t-num", b.vs_market != null ? h(b.vs_market > 0 ? "span.t-down" : "span.t-up", `${signed(b.vs_market, 4)} ±${(b.vs_market_ci ?? 0).toFixed(4)}`) : "–"))),
            h("tr.t-total", h("td", "All"), h("td.t-num", P.n), h("td.t-num.t-hi", P.model_rps.toFixed(4)), h("td.t-num", P.market_rps.toFixed(4)), h("td.t-num.t-dim", P.naive_rps.toFixed(4)), h("td.t-num", h("span.t-down", `${signed(P.vs_market, 4)} ±${P.vs_market_ci.toFixed(4)}`)))))),
        h("p.t-note", `Every match predicted from earlier matches only. Over ${P.n.toLocaleString("en-GB")} matches the model is ${pct(P.vs_market / P.market_rps, 1)} behind Pinnacle's closing odds, the sharpest public forecast, and ${pct((P.naive_rps - P.model_rps) / P.naive_rps)} better than guessing the league's average result.`),
        L ? h("div.t-live",
          h("h3.t-sub", h("span.t-code", "LOG"), "Live forecasts"),
          h("p", `${L.entries} forecasts logged since ${fullDate(L.since)}. Each entry stores the hash of the one before it, so changing any past forecast would break every hash after it: the chain proves the forecasts were made when they say and not edited since. Chain intact: ${L.chain_ok ? "yes" : "no"}. ${L.stages.early.scored ? `${L.stages.early.scored} scored so far.` : "None of the logged matches has kicked off yet, so none is scored."}`),
          (() => {
            const rows = [...(L.log || L.recent || [])].reverse();
            const body = h("tbody");
            let all = false;
            const cap = h("p.t-note");
            const btn = h("button.t-btn", { type: "button", onclick: () => { all = !all; draw(); } });
            const draw = () => {
              const list = all ? rows : rows.slice(0, 8);
              cap.textContent = all ? `All ${rows.length} entries, newest first.` : `The ${list.length} most recent of ${rows.length} entries.`;
              btn.textContent = all ? "Show the latest 8" : `Show all ${rows.length}`;
              body.replaceChildren(...list.map((r) => h("tr", h("td.t-dim", date(r.kickoff, true)), h("td", h("span.t-fix", team(r.home).code, h("span.t-dim", "v"), team(r.away).code)),
                h("td.t-dim", r.stage || ""), h("td.t-num", r.probs.map((x) => pct(x)).join(" / ")), h("td.t-dim", date(r.made_at, true)), h("td.t-hash", r.hash))));
            };
            draw();
            return rows.length ? [h("div.t-logbar", cap, rows.length > 8 ? btn : null),
              h("div.t-scroll", h("table.t-table", h("thead", h("tr", h("th", "Kick-off"), h("th", "Fixture"), h("th", "Stage"), h("th", "H / D / A"), h("th", "Logged"), h("th", "Hash"))), body))] : null;
          })()) : null),
      E ? h("section.t-panel",
        h("h2.t-head", h("span.t-code", "EXP"), "What decides results", h("span.t-status", "backtest"), h("span.t-dim", "learned from match statistics")),
        h("p.t-text", `A regression from the gap in every match statistic to the final margin (goals left out), tested season by season on ${E.n.toLocaleString("en-GB")} matches: it explains ${pct(E.r2)} of the variation in goal difference against ${pct(E.r2_xg_only)} for xG alone, and points to the right result ${pct(E.acc)} of the time (xG alone: ${pct(E.acc_xg_only)}).${E.gbm ? ` Gradient boosting did worse (${pct(E.gbm.r2)}), so the linear model stays, and every match's attribution is exact.` : ""}`),
        h("ol.t-bars", Object.entries(E.importance).map(([f, v]) => h("li", h("span", f), h("span.t-bar-track", h("i", { style: { width: `${(v / Object.values(E.importance)[0]) * 100}%` } })), h("b", pct(v)))))) : null,
      h("section.t-panel",
        h("h2.t-head", h("span.t-code", "MDL"), "The model"),
        h("p.t-text", `Two models, blended. The club model rates every club's attack and defence (Dixon-Coles), learning each match ${Math.round((1 - IDX.model.xg_weight) * 100)}% from its score and ${Math.round(IDX.model.xg_weight * 100)}% from its expected goals, with home advantage worth ${IDX.model.home_adv.toFixed(2)} on the log scale. The player model rates every player by the xG his side creates and allows while he's on the pitch, adjusted for team-mates and opponents, and prices the eleven who start. Forecasts are 70% club model, 30% player model: the blend beats either alone.`),
        h("p.t-text.t-dim", `Trained on all ${IDX.model.trained_on.toLocaleString("en-GB")} finished Premier League matches since 2021/22. The backtest above scores ${P.n.toLocaleString("en-GB")} of them, from 2022/23 on, each predicted only from the matches before it. Out of sample on four other leagues with the same settings it sits 2.3–3.2% behind their markets.`),
        h("a.t-link", { href: "#data" }, "Calibration curves, coverage and sources on the data desk →")))));
}

// ================================================================ 03 season race

const METRICS = [["title", "Title"], ["top4", "Top four"], ["releg", "Relegation"]];

export async function renderRace(main, rest) {
  const R = await json("data/race.json");
  const IDX = state.IDX;
  let season = rest[0] ? rest[0].replace("-", "/") : IDX.current;
  if (!R[season]) season = IDX.current;
  let metric = rest[1] || "title";
  let focus = null;                   // the club the table and readout follow
  let picks = [];                     // up to three clubs to compare
  let round = null;
  let ptsMode = "pts";

  const chartHost = h("div.race-chart");
  const legend = h("ol.race-legend");
  const table = h("div.race-table");
  const outcome = h("div.race-outcome");
  const headSeason = h("span.race-season"), badge = h("span.badge"), chartTitle = h("h3.card-title.race-title"), readout = h("p.race-readout", { "aria-live": "polite" });
  const lede = h("p.sec-lede"), bigRound = h("div.race-now"), movers = h("div.race-movers");
  const ptsSeg = h("div.seg.small", [["pts", "Points so far"], ["xpts", "Projected points"]].map(([k, l]) => h("button", { type: "button", "data-v": k, onclick: () => { ptsMode = k; paintRound(); } }, l)));
  const slider = h("input.rp-range", { type: "range", min: 0, step: 1, "aria-label": "Round" });
  const roundLabel = h("b.split-min");
  const seasonSeg = h("div.seg", Object.keys(R).sort().reverse().map((s) => h("button", { type: "button", "data-v": s, onclick: () => { season = s; round = null; focus = null; draw(); } }, s)));
  const metricSeg = h("div.seg", METRICS.map(([k, l]) => h("button", { type: "button", "data-v": k, onclick: () => { metric = k; draw(); } }, l)));
  let chart;

  function draw() {
    history.replaceState(null, "", `#race/${season.replace("/", "-")}/${metric}`);
    for (const b of seasonSeg.children) b.setAttribute("aria-pressed", b.dataset.v === season);
    for (const b of metricSeg.children) b.setAttribute("aria-pressed", b.dataset.v === metric);
    const S = R[season];
    const last = S.rounds[S.rounds.length - 1];
    if (round == null || round > last.round) round = last.round;
    const live = season === IDX.current;
    headSeason.textContent = season;
    lede.textContent = live
      ? `Title, top-four and relegation chances after every round of ${season}, each re-simulated 5,000 times from only what was known then. Switch to a completed season to replay it in full.`
      : `A replay of ${season}: the chances as the model saw them after every round, each re-simulated 5,000 times from only what was known then. Where it was right early, and where it wasn't.`;
    badge.textContent = live ? `Live · after round ${last.round}` : "Replay · season complete";
    badge.dataset.live = live ? "" : null;
    if (!live) badge.removeAttribute("data-live");
    chartTitle.textContent = `Chance of ${metric === "title" ? "winning the title" : metric === "top4" ? "finishing in the top four" : "relegation"}, after each round`;
    slider.max = last.round; slider.value = round;
    const teams = S.teams.map(String);
    const peak = (t) => Math.max(...S.rounds.map((p) => p.teams[t][metric]));
    const shown = teams.filter((t) => peak(t) >= 0.03).sort((a, b) => last.teams[b][metric] - last.teams[a][metric]);
    const cols = distinctColours(shown);
    chart = C.lineChart(chartHost, shown.map((t) => ({ id: t, colour: cols.get(t), points: S.rounds.map((p) => [p.round, p.teams[t][metric]]) })),
      { xMax: Math.max(38, last.round), xLabel: (v) => (v ? `R${v}` : "Start"), draw: true, onHover: (id) => { picks = picks.includes(id) ? picks.filter((x) => x !== id) : [...picks.slice(-2), id]; paintFocus(); } });
    legend.replaceChildren(...shown.map((t) => h("li", h("button", { type: "button", "data-t": t, onclick: () => {
      if (picks.includes(t)) picks = picks.filter((x) => x !== t); else picks = [...picks.slice(-2), t];
      focus = picks[picks.length - 1] || null; paintFocus(); } },
      h("i.sw", { vars: { "--c": cols.get(t) } }), chip(+t), h("span", team(+t).short), h("b", pct(last.teams[t][metric]))))));
    const F = S.final;
    outcome.replaceChildren(...(F ? [
      h("div.oc", h("small", "Champions"), h("b", chip(F.champion), team(F.champion).short)),
      h("div.oc", h("small", "Top four"), h("b", F.top4.map((t) => chip(t)))),
      h("div.oc", h("small", "Relegated"), h("b", F.relegated.map((t) => chip(t)))),
      h("p.note", `Replay: after round 10 the model gave ${team(F.champion).short} ${pct(S.rounds.find((p) => p.round === 10)?.teams[F.champion].title ?? 0)} to win it; by round 25, ${pct(S.rounds.find((p) => p.round === 25)?.teams[F.champion].title ?? 0)}.`)]
      : [h("p.note", `${season} is under way: ${last.played} of 380 matches played. The lines are what the model believed after each round, not hindsight.`)]));
    paintRound();
    paintFocus();
  }
  function paintRound() {
    const S = R[season];
    const snap = S.rounds.find((p) => p.round === round) || S.rounds[S.rounds.length - 1];
    roundLabel.textContent = round ? `after round ${round}` : "before a ball was kicked";
    const lead = Object.entries(snap.teams).sort((a, b) => b[1][metric] - a[1][metric])[0];
    readout.textContent = `${season}, ${round ? `after round ${round}` : "before the season"}: ${picks.length ? picks.map((t) => `${team(+t).name} ${pct(snap.teams[t][metric])}`).join(", ") : `${team(+lead[0]).name} most likely at ${pct(lead[1][metric])}`}. ${S.n_sims.toLocaleString("en-GB")} simulated seasons at each round.`;
    chart?.cursor(round);
    const rows = Object.entries(snap.teams).sort((a, b) => b[1][metric] - a[1][metric] || (metric === "releg" ? a[1].pts - b[1].pts : b[1].pts - a[1].pts)).slice(0, 10);
    for (const b of ptsSeg.children) b.setAttribute("aria-pressed", b.dataset.v === ptsMode);
    const mLabel = METRICS.find((x) => x[0] === metric)[1];
    flip(table, () => table.replaceChildren(h("table.mini", h("thead", h("tr", h("th", "Club"), h("th", ptsMode === "pts" ? "Points so far" : "Projected points"), h("th", `${mLabel} chance`))),
      h("tbody", rows.map(([t, v]) => h(`tr${picks.includes(t) ? ".on" : ""}`, { "data-flip-id": t }, h("td", chip(+t), " ", team(+t).short), h("td", ptsMode === "pts" ? v.pts : num(v.xpts, 0)), h("td", pct(v[metric]))))))), { selector: "tr[data-flip-id]", duration: 0.45 });
    bigRound.replaceChildren(h("b", round ? `After round ${round}` : "Before a ball was kicked"), h("span", `${season} · ${snap.played} of 380 matches played`));
    // what moved most at this round, and the result behind it
    const prevSnap = S.rounds[S.rounds.indexOf(snap) - 1];
    if (prevSnap && round) {
      const res = (t) => {
        const g = state.IDX.matches.find((m) => m.season === season && m.round === round && (m.home === +t || m.away === +t) && m.status === "finished");
        if (!g) return "";
        const home = g.home === +t, gf = home ? g.hg : g.ag, ga = home ? g.ag : g.hg;
        return ` after ${gf > ga ? "beating" : gf === ga ? "drawing with" : "losing to"} ${team(home ? g.away : g.home).short} ${gf}–${ga}`;
      };
      const mv = Object.keys(snap.teams).map((t) => ({ t, d: snap.teams[t][metric] - prevSnap.teams[t][metric] })).filter((x) => Math.abs(x.d) >= 0.02)
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
      movers.replaceChildren(h("h4.sub-title", `Biggest moves in round ${round}`), mv.length
        ? h("ul.bullets", mv.map((x) => h("li", `${team(+x.t).name} ${x.d > 0 ? "up" : "down"} ${Math.abs(x.d * 100).toFixed(0)} points to ${pct(snap.teams[x.t][metric])}${res(x.t)}.`)))
        : h("p.note", "No club's chance moved by more than two points this round."));
    } else movers.replaceChildren();
  }
  function paintFocus() {
    chart?.highlight(picks);
    for (const b of legend.querySelectorAll("button")) b.setAttribute("aria-pressed", picks.includes(b.dataset.t));
    paintRound();
  }
  slider.addEventListener("input", () => { round = +slider.value; paintRound(); });

  const cases = IDX.season?.cases;
  const caseCol = (list, title) => list?.length ? h("div.card", h("h3.card-title", title),
    h("ol.cases", list.map((c) => h("li", h("div.case-head", chip(c.team_id), h("b", team(c.team_id).short), h("span", pct(c.p))), h("ul.bullets", c.why.map((w) => h("li", w))))))) : null;

  main.replaceChildren(page(
    h("header.screen-head", sign("03", h("span", "Season race ", headSeason), { level: "h1" }), h("p.race-status", badge), lede),
    h("div.controls", seasonSeg, metricSeg),
    h("div.race", h("div.race-main", h("div.race-top", chartTitle, bigRound), chartHost, h("div.split", h("span", "Round"), slider, roundLabel), readout, movers),
      h("div.race-side", h("p.side-label", "Tap up to three clubs to compare their lines"), legend, h("div.side-head", ptsSeg), table)),
    outcome,
    season === IDX.current ? bumpSection(IDX, R) : null,
    cases ? h("section.block", sign(null, "Why this season's odds look like this"), h("div.two", caseCol(cases.title, "The title"), caseCol(cases.relegation, "The drop"))) : null,
    patternStrips(IDX)));
  draw();
}

// ================================================================ 04 tactical radar

const STYLE_AXES = ["possession", "directness", "width"];
const nth = (k) => (k == null ? "–" : `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th"}`);
const AXIS_UNIT = { possession: "% of the ball", directness: "% of passes", width: "per game", penetration: "per game", creation: "xG per game",
  shot_quality: "xG per shot", set_pieces: "xG per game", ball_winning: "per game", solidity: "xG against per game" };
const BASELINES = { avg: ["league", "League-average club"], top4: ["top4", "Average top-four side"] };
const AXIS_DEF = {
  possession: "share of the ball", directness: "long balls as a share of passes", width: "accurate crosses",
  penetration: "touches in the opposition box", creation: "xG created", shot_quality: "xG per shot, penalties out",
  set_pieces: "xG from set pieces", ball_winning: "recoveries", solidity: "xG conceded, reversed: higher concedes less",
};

// words for each end of an axis: [low, high]
const AXIS_ENDS = {
  possession: ["Cedes the ball", "Keeps the ball"], directness: ["Plays short", "Goes long"], width: ["Few crosses", "Crosses a lot"],
  penetration: ["Rarely in the box", "Lives in the box"], creation: ["Creates little", "Creates plenty"], shot_quality: ["Speculative shots", "Clear chances"],
  set_pieces: ["Little from set pieces", "Set-piece threat"], ball_winning: ["Rarely wins it back", "Wins it back often"], solidity: ["Concedes plenty", "Concedes little"],
};

/** A one- or two-word name for a side's way of playing, from its percentiles. A reading, labelled as one. */
function archetype(x) {
  const P = x.possession ?? 50, D = x.directness ?? 50, W = x.width ?? 50, CR = x.creation ?? 50, BW = x.ball_winning ?? 50, SOL = x.solidity ?? 50, SP = x.set_pieces ?? 50;
  if (P >= 70 && D <= 40) return ["Possession and control", "They keep the ball and build through short passes."];
  if (P >= 60 && CR >= 60) return ["Front foot", "They have more of the ball than most and turn it into chances."];
  if (D >= 65 && P <= 45) return ["Direct", "They go long early rather than build through the thirds."];
  if (P <= 35 && BW >= 60) return ["Press and break", "They give up the ball, win it back high and break."];
  if (P <= 35 && SOL >= 55) return ["Low block", "They give up the ball but keep chances against them down."];
  if (P <= 35) return ["Chasing the ball", "They spend long spells without it and concede chances."];
  if (SP >= 75) return ["Set-piece side", "Dead balls are a main source of their chances."];
  if (W >= 75) return ["Wide and crossing", "They work the ball wide and deliver from the flanks."];
  return ["Balanced", "No extreme on any axis: a side that adapts to the game."];
}

/** The latest round in tactics: what most sides did, who went their own way, and any decision out of the ordinary. */
function roundSection(T) {
  const R = T.round;
  if (!R) return null;
  const top = R.common[0];
  const maxShare = Math.max(...R.common.map((c) => Math.max(c.share, c.season_share)));
  const item = (x) => h("a.rnd-item", { href: x.page ? `#m/${x.page}` : null, vars: { "--c": clubColour(x.team_id), "--ink": inkOn(clubColour(x.team_id)) } },
    h("span.rnd-slab", crest(x.team_id, 34)),
    h("span.rnd-body", h("b", `${team(x.team_id).short} ${x.what}`), h("small", x.detail)),
    h(`span.rnd-res.${x.result === "won" ? "w" : x.result === "drew" ? "d" : "l"}`, h("b", x.result === "won" ? "W" : x.result === "drew" ? "D" : "L"), `${x.score} ${team(x.opp).code}`));
  return h("section.block", sign("04.1", `Round ${R.round} in tactics`),
    h("div.rnd-grid",
      h("div.card.rnd-common", h("h3.card-title", "Common practice"),
        h("p.rnd-lead", h("b", top.formation), ` was the shape of the round: ${top.sides} of ${R.sides} sides, against ${pct(top.season_share)} of line-ups before it. ${R.back_three ? `${R.back_three} side${R.back_three === 1 ? "" : "s"} lined up with three or five at the back.` : "Nobody played a back three."}`),
        h("ol.rnd-forms", R.common.map((c) => h("li", h("span.rf-name", c.formation), h("span.rf-track", h("i", { style: { width: `${(c.share / maxShare) * 100}%` } }), h("i.season", { style: { left: `${(c.season_share / maxShare) * 100}%` } })), h("b", c.sides)))),
        h("p.note", "Bars: sides this round. Tick: the share of line-ups before it this season.")),
      R.rogue.length ? h("div.card.rnd-rogue", h("h3.card-title", "Went rogue", h("small", "a shape or style far from their own norm")), h("div.rnd-list", R.rogue.map(item))) : null,
      R.surprises.length ? h("div.card.rnd-surprise", h("h3.card-title", "Out of the ordinary", h("small", "decisions the data flags")), h("div.rnd-list", R.surprises.map(item))) : null),
    note("Rogue: a formation used in at most one game in eight before this round, or possession 15 points or more from the side's own recent norm. Out of the ordinary: a change before 35', two or more changes at half-time, or five or more changes to the starting XI. Only what happened is listed."));
}

/** The nine axes, explained for the whole league: what each measures, how much it separates the clubs,
 *  how closely it goes with points (every club-season in the data), and which one each club leans on. */
function axesExplained(T, IDX) {
  const S = T.seasons[IDX.current], n = Object.keys(S.teams).length;
  const rows = Object.keys(T.seasons).flatMap((sn) => Object.entries(T.seasons[sn].teams).map(([t, x]) => {
    const r = IDX.tables[sn]?.find((q) => String(q.team_id) === t);
    return r?.played ? { x, ppg: r.points / r.played } : null;
  }).filter(Boolean));
  const corr = (k, inv) => {
    const v = rows.filter((r) => r.x.raw[k] != null), xs = v.map((r) => (inv ? -1 : 1) * r.x.raw[k]), ys = v.map((r) => r.ppg);
    const m = (a) => a.reduce((p, q) => p + q, 0) / a.length, mx = m(xs), my = m(ys);
    const c = xs.reduce((p, x, i) => p + (x - mx) * (ys[i] - my), 0), sx = Math.sqrt(xs.reduce((p, x) => p + (x - mx) ** 2, 0)), sy = Math.sqrt(ys.reduce((p, y) => p + (y - my) ** 2, 0));
    return sx && sy ? c / (sx * sy) : 0;
  };
  const lean = {};
  for (const x of Object.values(S.teams)) { const k = T.axes.map((a) => a.key).reduce((p, q) => ((x.axes[q] ?? 0) > (x.axes[p] ?? 0) ? q : p)); lean[k] = (lean[k] || 0) + 1; }
  const A = T.axes.map((ax) => {
    const vals = Object.entries(S.teams).map(([t, x]) => [+t, x.raw[ax.key]]).filter(([, v]) => v != null).sort((p, q) => p[1] - q[1]);
    const avg = S.baselines.league.raw[ax.key], lo = vals[0], hi = vals[vals.length - 1];
    const best = ax.inverted ? lo : hi, worst = ax.inverted ? hi : lo;
    return { ...ax, r: corr(ax.key, ax.inverted), avg, best, worst, ratio: worst[1] ? best[1] / worst[1] : null, lean: lean[ax.key] || 0, style: STYLE_AXES.includes(ax.key) };
  }).sort((p, q) => Math.abs(q.r) - Math.abs(p.r));
  const word = (r) => (Math.abs(r) >= 0.6 ? "strongly" : Math.abs(r) >= 0.35 ? "clearly" : Math.abs(r) >= 0.15 ? "slightly" : "hardly");
  const fmt = (k, v) => (v == null ? "–" : k === "possession" || k === "directness" ? `${v.toFixed(1)}%` : k === "shot_quality" ? v.toFixed(3) : k === "penetration" || k === "ball_winning" ? v.toFixed(1) : v.toFixed(2));
  const top = A[0], spread = [...A].sort((p, q) => (q.ratio ?? 0) - (p.ratio ?? 0))[0], fav = [...A].sort((p, q) => q.lean - p.lean)[0];
  return h("section.block#axes", sign(null, "The nine axes, explained"),
    h("p.sec-lede", "Every club is read on the same nine axes. Three describe a style, where neither end is better (how much of the ball, how direct, how wide); six describe output, where more is better. Here is what each one measures, how far apart the league is on it, and how closely it has gone with points."),
    h("div.ax-heads",
      h("div.ax-head", h("small", "Goes with points most"), h("b", top.label), h("span", `r = ${top.r.toFixed(2)} across ${rows.length} club-seasons: the clubs that ${top.inverted ? "concede less" : "do more of it"} ${top.r > 0 ? "win" : "lose"} more`)),
      h("div.ax-head", h("small", "Separates the league most"), h("b", spread.label), h("span", `${team(spread.best[0]).short} ${fmt(spread.key, spread.best[1])} against ${team(spread.worst[0]).short} ${fmt(spread.key, spread.worst[1])} ${AXIS_UNIT[spread.key]}`)),
      h("div.ax-head", h("small", "Where most clubs make their mark"), h("b", fav.label), h("span", `the strongest axis for ${fav.lean} of ${n} clubs this season`))),
    h("ol.ax-rows", A.map((ax) => h("li.ax-row",
      h("div.ax-name", h("b", ax.label), h(`span.ax-tag.${ax.style ? "style" : "output"}`, ax.style ? "style" : "output")),
      h("p.ax-what", `${AXIS_DEF[ax.key][0].toUpperCase()}${AXIS_DEF[ax.key].slice(1)}, ${AXIS_UNIT[ax.key]}. League average ${fmt(ax.key, ax.avg)}; ${ax.inverted ? "best" : "most"} ${team(ax.best[0]).short} ${fmt(ax.key, ax.best[1])}, ${ax.inverted ? "worst" : "least"} ${team(ax.worst[0]).short} ${fmt(ax.key, ax.worst[1])}.`),
      h("div.ax-r", { role: "img", "aria-label": `${ax.label} ${word(ax.r)} goes with points: r ${ax.r.toFixed(2)}` },
        h("span.ax-r-track", h("i.ax-r-zero"), h(`i.ax-r-bar.${ax.r >= 0 ? "up" : "down"}`, { style: { [ax.r >= 0 ? "left" : "right"]: "50%", width: `${Math.abs(ax.r) * 50}%` } })),
        h("small", `${word(ax.r)} goes with points · r ${signed(ax.r, 2)}`)),
      h("span.ax-lean", h("b", ax.lean), h("small", ax.lean === 1 ? "club leans on it" : "clubs lean on it"))))),
    note(`r is the correlation between each axis and points a game over every club-season in this data (${Object.keys(T.seasons).join(" and ")}, so far): 1 would mean the axis alone sorts the table, 0 that it tells you nothing. It shows what has gone with winning, not what causes it: chances created go with points partly because good sides create more. "Lean on" counts the clubs whose highest percentile is that axis. Recomputed after every round.`));
}

export async function renderTactics(main, rest, { club = null } = {}) {
  const [T, Mg] = await Promise.all([json("data/tactics.json"), margins().catch(() => null)]);
  const IDX = state.IDX;
  let season = IDX.current;
  const S0 = T.seasons[season];
  const ids = () => Object.keys(T.seasons[season].teams);
  const leader = String(IDX.tables[IDX.current]?.[0]?.team_id);
  // a club's own tactics page has its dossier; the league's has the league
  if (!club && rest[0] && S0.teams[rest[0]]) return location.replace(`#club/${rest[0]}/tactics`);
  let a = club && S0.teams[String(club)] ? String(club) : S0.teams[leader] ? leader : ids()[0], b = "avg";
  let sx = "possession", sy = "creation", hot = null;
  const dossier = h("section.dossier"), readHost = h("div.tac-read"), big = h("div.radar-host.big"), spec = h("div.spec");
  const heatHost = h("div.terr"), scatterHost = h("div.scatter-wrap");
  const routesHost = h("div.routes-host");
  const selA = h("select", { "aria-label": "Club", onchange: (e) => { a = e.target.value; draw(); } });
  const cmpStrip = h("div.cmp-strip", { role: "group", "aria-label": "Compare with" });
  const seasonSeg = h("div.seg", Object.keys(T.seasons).sort().reverse().map((s) => h("button", { type: "button", "data-v": s, onclick: () => { season = s; if (!T.seasons[s].teams[a]) a = ids()[0]; if (b && !BASELINES[b] && !T.seasons[s].teams[b]) b = "avg"; draw(); } }, s)));
  const axisOf = (k) => T.axes.find((x) => x.key === k);
  const fmt = (k, v) => (v == null ? "–" : k === "possession" || k === "directness" ? `${v.toFixed(1)}%` : k === "shot_quality" ? v.toFixed(3) : k === "penetration" || k === "ball_winning" ? v.toFixed(1) : v.toFixed(2));
  const pick = (t) => { location.hash = `#club/${t}/tactics`; };

  function draw() {
    if (!club) return drawScatter(T.seasons[season]);
    if (b && !BASELINES[b] && !T.seasons[season].teams[b]) b = "avg";
    for (const x of seasonSeg.children) x.setAttribute("aria-pressed", x.dataset.v === season);
    const S = T.seasons[season], A = S.teams[a];
    const opts = ids().sort((x, y) => team(+x).name.localeCompare(team(+y).name));
    selA.replaceChildren(...opts.map((t) => h("option", { value: t, selected: t === a }, team(+t).name)));
    const setB = (v) => { b = v; draw(); };
    cmpStrip.replaceChildren(
      h("span.cmp-label", "Compare with"),
      h("div.cmp-bench", [["avg", "League average"], ["top4", "Top-four average"], ["", "Nothing"]].map(([k, l]) =>
        h("button.cmp-b", { type: "button", "aria-pressed": (b || "") === k, onclick: () => setB(k || null) }, k ? h("i.sw.dash") : null, l))),
      h("a.btn.ghost.cmp-vs", { href: `#versus/clubs/${a}/${ids().find((t) => t !== a && String(IDX.tables[season]?.[0]?.team_id) === t) || ids().find((t) => t !== a)}` }, "Against another club", icon("arrow")));
    const isBase = b && BASELINES[b];
    const ent = (t) => (BASELINES[t] ? { name: BASELINES[t][1], short: b === "avg" ? "Average club" : "Top-four average", d: S.baselines[BASELINES[t][0]] } : { name: team(+t).name, short: team(+t).short, d: S.teams[t] });
    const cm = distinctColours([a, b && !isBase ? b : null].filter(Boolean));
    const ca = cm.get(a), cb = isBase ? "#ffffff" : b ? cm.get(b) : null;
    // ranks among the season's clubs on the raw value (1 = most; for solidity, 1 = concedes least)
    const rank = (k, t = a) => { const v = S.teams[t].raw[k]; if (v == null) return null; const all = Object.values(S.teams).map((x) => x.raw[k]).filter((x) => x != null);
      return 1 + all.filter((x) => (axisOf(k).inverted ? x < v : x > v)).length; };
    const n = ids().length;
    const table = IDX.tables[season] || [], pos = table.findIndex((r) => String(r.team_id) === a), row = table[pos];
    const results = IDX.matches.filter((m) => m.season === season && m.status === "finished" && (String(m.home) === a || String(m.away) === a)).sort((x, y) => x.date.localeCompare(y.date)).slice(-5);
    const [arch, archWhy] = archetype(A.axes);
    const ink = inkOn(ca);

    // ------------------------------------------------ the dossier header
    dossier.replaceChildren(
      h("div.dossier-slab", { vars: { "--c": ca, "--ink": ink } },
        crest(+a, 128, "dossier-crest"),
        h("span.dossier-pos", row ? h("b", nth(pos + 1)) : null, row ? "in the table" : "")),
      h("div.dossier-main",
        h("p.dossier-arch", h("span.arch-plate", arch), h("span.arch-note", "style label, read from the nine axes")),
        h("h2.dossier-name", team(+a).name),
        h("p.dossier-id", `${archWhy} ${A.identity}`),
        h("div.dossier-form", h("span.df-label", "Last five"),
          results.length ? results.map((m) => { const home = String(m.home) === a, gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg, r = gf > ga ? "W" : gf === ga ? "D" : "L";
            return h(`a.df-chip.f${r}`, { href: `#m/${m.page}`, title: `${team(m.home).short} ${m.hg}–${m.ag} ${team(m.away).short}` }, h("b", r), h("span", `${gf}–${ga} ${home ? "v" : "at"} ${team(home ? m.away : m.home).code}`)); })
            : h("span.df-none", "No results yet")),
      ),
      h("dl.dossier-figs",
        row ? [h("div.dossier-fig", h("dt", "Points"), h("dd", h("b", row.points), h("small", `from ${row.played}`)))] : [],
        h("div.dossier-fig", h("dt", "xG for"), h("dd", h("b", fmt("creation", A.raw.creation)), h("small", `${nth(rank("creation"))} of ${n}`))),
        h("div.dossier-fig", h("dt", "xG against"), h("dd", h("b", fmt("solidity", A.raw.solidity)), h("small", `${nth(rank("solidity"))} of ${n}`))),
        h("div.dossier-fig", h("dt", "Possession"), h("dd", h("b", fmt("possession", A.raw.possession)), h("small", `${nth(rank("possession"))} of ${n}`)))),
      A.games < 8 ? h("p.dossier-warn", `${A.games} games so far: early-season shapes move a lot from one match to the next.`) : null);

    // ------------------------------------------------ the read: words first
    const OUT = T.axes.map((x) => x.key).filter((k) => !STYLE_AXES.includes(k));
    const strengths = OUT.filter((k) => (A.axes[k] ?? 0) >= 60).sort((x, y) => A.axes[y] - A.axes[x]).slice(0, 3);
    const weak = OUT.filter((k) => A.axes[k] != null && A.axes[k] <= 40).sort((x, y) => A.axes[x] - A.axes[y]).slice(0, 3);
    const L = S.baselines.league.raw, nm = team(+a).short;
    const cmpW = (k) => { const v = A.raw[k], l = L[k]; if (v == null || l == null) return ""; const r = v / l; return r > 1.12 ? "well above" : r > 1.03 ? "above" : r < 0.88 ? "well below" : r < 0.97 ? "below" : "about"; };
    const paras = [
      `${team(+a).name} have ${fmt("possession", A.raw.possession)} of the ball on average (${nth(rank("possession"))} of ${n}) and create ${fmt("creation", A.raw.creation)} xG a game, ${cmpW("creation")} the league's ${fmt("creation", L.creation)}.`,
      `${A.raw.directness != null ? `${fmt("directness", A.raw.directness)} of their accurate passes are long balls, ${A.axes.directness >= 60 ? "more direct than most" : A.axes.directness <= 40 ? "a short-passing side" : "close to the league's mix"}` : ""}${A.raw.width != null ? `; they complete ${fmt("width", A.raw.width)} crosses a game (${nth(rank("width"))} of ${n})` : ""}.`,
      `In attack they get ${fmt("penetration", A.raw.penetration)} touches in the opposition box a game and their shots are worth ${fmt("shot_quality", A.raw.shot_quality)} xG each, ${A.axes.shot_quality >= 60 ? "so they work the ball into good positions before shooting" : A.axes.shot_quality <= 40 ? "so a lot of their shooting is from distance" : "an ordinary quality of chance"}. Set pieces bring ${fmt("set_pieces", A.raw.set_pieces)} xG a game.`,
      `Without the ball they win it back ${fmt("ball_winning", A.raw.ball_winning)} times a game (${nth(rank("ball_winning"))}) and allow ${fmt("solidity", A.raw.solidity)} xG a game, the ${nth(rank("solidity"))} lowest in the league.`,
    ];
    if (b) {
      const diffs = T.axes.map((x) => ({ k: x.key, d: (A.axes[x.key] ?? 50) - (ent(b).d.axes[x.key] ?? 50) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 2);
      paras.push(`Against ${isBase ? `the ${ent(b).name.toLowerCase()}` : ent(b).name}, the biggest differences are ${diffs.map(({ k, d }) => `${axisOf(k).label.toLowerCase()} (${d > 0 ? "more" : "less"}, ${Math.abs(d)} percentile points)`).join(" and ")}.`);
    }
    const trait = (k, good) => h("li", h("b", axisOf(k).label), h("span", `${fmt(k, A.raw[k])} ${AXIS_UNIT[k]}`), h(`em.${good ? "up" : "down"}`, `${nth(rank(k))} of ${n}`));
    routesHost.replaceChildren(routesCard(Mg, season, a) || note("No shot data for this club and season."));
    readHost.replaceChildren(
      h("div.read-text", h("h3.card-title", "How they play"), paras.map((t) => h("p", t))),
      h("div.read-lists",
        h("div.dossier-card", h("h3.card-title", "Strengths"), strengths.length ? h("ul.traits", strengths.map((k) => trait(k, true))) : h("p.note", "Nothing in the top 40% yet.")),
        h("div.dossier-card", h("h3.card-title", "Weak spots"), weak.length ? h("ul.traits", weak.map((k) => trait(k, false))) : h("p.note", "Nothing in the bottom 40%."))));

    // ------------------------------------------------ radar + spectrum
    const axesL = T.axes.map((ax) => ({ ...ax, group: STYLE_AXES.includes(ax.key) ? "style" : "output", suffix: ax.inverted ? " ↺" : "" }));
    const series = [{ label: team(+a).short, colour: ca, values: T.axes.map((ax) => A.axes[ax.key]) },
      ...(b ? [{ label: ent(b).short, colour: cb, dash: !!isBase, values: T.axes.map((ax) => ent(b).d.axes[ax.key]) }] : [])];
    C.radar(big, axesL, series, { size: 420, morph: true });
    const lit = (k) => { big.querySelectorAll("[data-axis]").forEach((el) => el.classList.toggle("lit", el.dataset.axis === k)); big.classList.toggle("lighting", !!k); };
    spec.replaceChildren(
      h("div.spec-legend", h("span", h("i.sw", { vars: { "--c": ca } }), team(+a).short), b ? h("span", isBase ? h("i.sw.dash") : h("i.sw", { vars: { "--c": cb } }), ent(b).short) : null, h("span", h("i.sw.dot"), "the rest of the league · point at one to name it")),
      ...[["Style", "neither end is better", STYLE_AXES], ["Output", "the right-hand end is better", OUT]].flatMap(([grp, dir, keys]) => [
        h("h4.spec-group", grp, h("small", ` · ${dir}`)),
        ...keys.map((k) => {
          const vals = Object.entries(S.teams).map(([t, x]) => [t, x.raw[k]]).filter(([, v]) => v != null);
          const lo = Math.min(...vals.map((v) => v[1])), hi = Math.max(...vals.map((v) => v[1]));
          const inv = axisOf(k).inverted;
          const X = (v) => { const f = hi > lo ? (v - lo) / (hi - lo) : 0.5; return `${(inv ? 1 - f : f) * 100}%`; };
          const bv = b ? ent(b).d.raw[k] : null;
          return h("div.spec-row", { "data-k": k, onpointerenter: () => lit(k), onpointerleave: () => lit(null) },
            h("div.spec-head", h("b", axisOf(k).label), h("span.spec-def", `${AXIS_DEF[k]} · ${AXIS_UNIT[k]}`), h("span.spec-val", fmt(k, A.raw[k]), h("small", `${nth(rank(k))} of ${n}`))),
            h("div.spec-track",
              h("span.spec-end.lo", AXIS_ENDS[k][0]), h("span.spec-end.hi", AXIS_ENDS[k][1]),
              h("div.spec-line",
                vals.filter(([t]) => t !== a && t !== b).map(([t, v]) => h("span.spec-dot", { style: { left: X(v) }, vars: { "--c": clubColour(+t) }, "data-code": team(+t).code, title: `${team(+t).name}: ${fmt(k, v)}` })),
                bv != null ? (isBase ? h("span.spec-mark.b.base", { style: { left: X(bv) }, title: `${ent(b).name}: ${fmt(k, bv)}` })
                  : h("span.spec-mark.b.club", { style: { left: X(bv) }, vars: { "--c": cb, "--ink": inkOn(cb) } }, crest(+b, 26))) : null,
                h("span.spec-mark.a", { style: { left: X(A.raw[k]) }, vars: { "--c": ca, "--ink": ink } }, crest(+a, 34)))));
        })]));
    if (moving()) window.gsap.from(spec.querySelectorAll(".spec-mark"), { left: "50%", duration: 0.9, ease: "expo.out", stagger: 0.02 });

    // ------------------------------------------------ territory
    const H = S.heat, th = H?.teams?.[a];
    if (th) {
      const read = h("p.heat-read");
      const zm = h("div.zm-host");
      C.zoneMap(zm, { a: th.grid, b: H.league, ca, names: [team(+a).short, "Average club"], label: `${team(+a).name}: share of touches by zone against the average club`,
        onZone: (z) => read.replaceChildren(...(z ? [h("b", z.where), ` · ${pct(z.a, 1)} of ${team(+a).short}'s touches, ${pct(z.b, 1)} for the average club`] : ["Point at a zone to read it."])) });
      read.replaceChildren("Point at a zone to read it.");
      const share = (g, f) => { let t = 0, x = 0; g.forEach((r, i) => r.forEach((v, j) => { t += v; if (f(i, j)) x += v; })); return t ? x / t : 0; };
      const C3 = th.grid[0].length / 3, R = th.grid.length;
      const parts = [["Own third", (i, j) => j < C3], ["Middle third", (i, j) => j >= C3 && j < 2 * C3], ["Final third", (i, j) => j >= 2 * C3], ["Down the flanks", (i) => i < R * 0.3 || i >= R * 0.7]];
      heatHost.replaceChildren(
        h("p.sec-lede", `Where ${team(+a).short} have the ball. The pitch is cut into eighteen zones; each shows the share of all their touches that happen there, attacking left to right. The colour is how far that is from the average club: ${team(+a).short}'s colour where they are there more, grey where less.`),
        h("div.terr-grid",
          h("div.card", h("h3.card-title", "Their touches, zone by zone", h("small", `${th.matches} matches with touch maps · small figure: points above or below the average club`)), zm, read),
          h("div.card.terr-split", h("h3.card-title", "Share of their touches"),
            h("ul.split-bars", parts.map(([l, f]) => { const v = share(th.grid, f), lv = share(H.league, f);
              return h("li", h("span.sb-label", l), h("span.sb-track", h("i", { style: { width: `${v * 100}%` }, vars: { "--c": ca } }), h("i.avg", { style: { left: `${lv * 100}%` } })),
                h("b", pct(v)), h("small", `avg ${pct(lv)}`)); })),
            note("Dashed tick: the league-average club."))));
      if (moving()) window.gsap.from(heatHost.querySelectorAll(".split-bars i:not(.avg)"), { width: 0, duration: 1, ease: "expo.out", stagger: 0.08 });
    } else heatHost.replaceChildren(note("FotMob has not published touch maps for enough of this club's matches this season."));

  }

  // ------------------------------------------------ the league on two axes
  const selX = h("select", { "aria-label": "Across", onchange: (e) => { sx = e.target.value; drawScatter(T.seasons[season]); } });
  const selY = h("select", { "aria-label": "Up", onchange: (e) => { sy = e.target.value; drawScatter(T.seasons[season]); } });
  const plot = h("div.scatter", { role: "group", "aria-label": "Every club on two axes" });
  function drawScatter(S) {
    for (const [sel, v] of [[selX, sx], [selY, sy]]) sel.replaceChildren(...T.axes.map((x) => h("option", { value: x.key, selected: x.key === v }, x.label)));
    const pt = (t) => [S.teams[t].axes[sx] ?? 50, S.teams[t].axes[sy] ?? 50];
    const avg = S.baselines.league.axes, top = S.baselines.top4.axes;
    const existing = new Map([...plot.querySelectorAll(".sc-pt")].map((el) => [el.dataset.t, el]));
    if (!plot.querySelector(".sc-frame")) plot.append(h("div.sc-frame",
      h("span.sc-q.tl"), h("span.sc-q.tr"), h("span.sc-q.bl"), h("span.sc-q.br"), h("span.sc-avg.x"), h("span.sc-avg.y"), h("span.sc-top")));
    const fr = plot.querySelector(".sc-frame");
    const q = (k, hiX, hiY) => `${AXIS_ENDS[sy][hiY ? 1 : 0]}, ${AXIS_ENDS[sx][hiX ? 1 : 0].toLowerCase()}`;
    fr.querySelector(".tl").textContent = q(0, false, true); fr.querySelector(".tr").textContent = q(0, true, true);
    fr.querySelector(".bl").textContent = q(0, false, false); fr.querySelector(".br").textContent = q(0, true, false);
    const G = window.gsap, anim = moving();
    const place = (el, x, y) => (anim ? G.to(el, { left: `${x}%`, bottom: `${y}%`, duration: 0.9, ease: "expo.out" }) : Object.assign(el.style, { left: `${x}%`, bottom: `${y}%` }));
    place(fr.querySelector(".sc-avg.x"), avg[sx] ?? 50, 0); place(fr.querySelector(".sc-avg.y"), 0, avg[sy] ?? 50);
    place(fr.querySelector(".sc-top"), top[sx] ?? 50, top[sy] ?? 50);
    fr.querySelector(".sc-top").setAttribute("title", "Average top-four side");
    for (const t of Object.keys(S.teams)) {
      let el = existing.get(t);
      if (!el) {
        el = h("button.sc-pt", { type: "button", "data-t": t, vars: { "--c": clubColour(+t), "--ink": inkOn(clubColour(+t)) }, onclick: () => pick(t) }, chip(+t));
        fr.append(el);
        const [x, y] = pt(t); Object.assign(el.style, { left: `${x}%`, bottom: `${y}%` });
      }
      existing.delete(t);
      const [x, y] = pt(t);
      el.setAttribute("aria-label", `${team(+t).name}: ${axisOf(sx).label} ${nth(x)} percentile, ${axisOf(sy).label} ${nth(y)} percentile`);
      el.toggleAttribute("aria-current", t === a);
      el.classList.toggle("cmp", t === b);
      place(el, x, y);
    }
    existing.forEach((el) => el.remove());
    scatterHost.querySelector(".sc-x-label").textContent = `${axisOf(sx).label} →`;
    scatterHost.querySelector(".sc-y-label").textContent = `${axisOf(sy).label} →`;
  }
  scatterHost.append(
    h("div.controls", h("label.sel", h("span", "Across"), selX), h("label.sel", h("span", "Up"), selY),
      h("div.seg.sc-presets", [["possession", "creation", "Ball v chances"], ["directness", "possession", "Long v keep"], ["ball_winning", "solidity", "Win it v keep it out"], ["penetration", "shot_quality", "Box v quality"]].map(([x, y, l]) =>
        h("button", { type: "button", onclick: () => { sx = x; sy = y; drawScatter(T.seasons[season]); } }, l)))),
    h("div.scatter-host", h("span.sc-y-label"), plot, h("span.sc-x-label")),
    note("Each club's percentile on the two axes chosen, this season. Dashed lines: the league average; ringed cross: the average top-four side. Tap a club to open its dossier."));

  main.replaceChildren(club ? page(
    h("div.controls.dossier-controls", seasonSeg, cmpStrip),
    dossier,
    readHost,
    h("section.block", sign(null, "Nine axes"),
      h("div.tac", big, spec),
      h("p.radar-key", h("span.k-style", "Style axes"), " neither end is better · ", h("span.k-output", "Output axes"), " more is better · ↺ turned round so higher means conceding less"),
      h("p.note", "Each axis is ranked after allowing for the opponents faced: 55% of the ball against Manchester City counts for more than 55% against a side that sits deep. The numbers in the read are as played. ",
        h("a", { href: "#tactics" }, "What each axis measures, and which ones go with points"), ".")),
    h("section.block", sign(null, "Routes to goal"), h("p.sec-lede", "Where the chances come from, and where they are given away: open play, the counter, corners, other set pieces and penalties."), routesHost),
    h("section.block", sign(null, "Territory"), heatHost)) : page(
    screenHead(null, "Tactics", "How the league plays: what the latest round looked like, what each of the nine axes measures and which ones have gone with points, the whole league on any two axes you choose, and who is best at what. Every club's own dossier is on its page."),
    roundSection(T),
    axesExplained(T, IDX),
    h("section.block", sign(null, "The league on two axes"), scatterHost),
    unitsStrips(IDX)));
  draw();
}

function unitsStrips(IDX) {
  const U = IDX.season?.units;
  if (!U) return null;
  const by = Object.fromEntries(U.units.map((u) => [u.team_id, u]));
  const val = (b, t) => { const v = by[t]?.[b.key]; return v == null ? "" : b.key === "xg_share" ? pct(v) : Number.isInteger(v) ? v : v.toFixed(2); };
  return h("section.block", sign("04.4", "Who's best at what"),
    h("ol.ranks", U.boards.map((b) => h("li.rank-strip",
      h("div.rank-title", h("b", b.title), h("small", b.unit)),
      b.teams.map((t, i) => h(`div.rank-cell${i === 0 ? ".first" : ""}`, { vars: { "--c": clubColour(t), "--ink": inkOn(clubColour(t)) } },
        h("span.rank-slab", crest(t, 34)), h("span.rank-team", team(t).short), h("b.rank-val", val(b, t)))),
      h("p.rank-note", b.note)))));
}

function patternStrips(IDX) {
  const S = IDX.season;
  if (!S?.patterns?.length) return null;
  return h("section.block", sign("03.1", "What repeats since 2021"),
    h("ol.almanac", S.patterns.map((p) => h("li.alm-strip", h("b.alm-fig", p.figure), h("div.alm-body", h("h3.alm-title", p.title), h("p", p.text))))),
    S.stars?.length ? h("div.card.stars",
      h("h3.card-title", "One-player teams"),
      h("ol", S.stars.map((x) => h("li",
        chip(x.team_id), h("b.star-share", pct(x.share)),
        h("span", h("a", { href: `#players/${x.player_id}` }, x.name), ` carries ${pct(x.share)} of ${team(x.team_id).short}'s xG and xA.`,
          x.stand_in ? h("span.dim", x.stand_in.sim >= 0.4 ? ` Closest profile in the squad: ${x.stand_in.name}, ${pct(x.stand_in.sim)} alike.` : " Nobody else in the squad plays like him.") : null))))) : null);
}

// ================================================================ 05 players: cards, scouting reports, DNA

const ROLE_CODE = { striker: "ST", creator: "CF", playmaker: "CAM", "deep midfielder": "CDM", "ball-winner": "CM", "centre-back": "CB", "full-back": "FB", "shot-stopper": "GK", "sweeper-keeper": "SK" };

const POS_LONG = { FWD: "Forward", MID: "Midfielder", DEF: "Defender", GK: "Goalkeeper" };
const BAND = (o) => (o >= 88 ? "Elite" : o >= 80 ? "Top" : o >= 70 ? "First XI" : "Squad");
const POS_WORD = { FWD: "forwards", MID: "midfielders", DEF: "defenders", GK: "goalkeepers" };
const GLYPH_KEYS = ["finishing", "creativity", "progression", "security", "involvement", "defending", "aerial"];
const GLYPH_KEYS_OUT = GLYPH_KEYS;
const GK_GLYPH = ["stopping", "reflexes", "command", "sweeping", "distribution", "passing", "reliability"];

/** The player's DNA as a seven-point glyph: his own shape, drawn in his club's colour. */
function glyph(dna, colour, size = 120) {
  const GLYPH_KEYS = "stopping" in dna ? GK_GLYPH : GLYPH_KEYS_OUT;
  const R = 44, cx = 50, cy = 50, n = GLYPH_KEYS.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const ring = (v) => GLYPH_KEYS.map((_, i) => pt(i, v).map((x) => x.toFixed(1)).join(",")).join(" ");
  const shape = GLYPH_KEYS.map((k, i) => pt(i, Math.max(0.08, (dna[k] ?? 0) / 100)).map((x) => x.toFixed(1)).join(",")).join(" ");
  const spokes = GLYPH_KEYS.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="50" y1="50" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join("");
  const tips = GLYPH_KEYS.map((k, i) => { const [x, y] = pt(i, Math.max(0.08, (dna[k] ?? 0) / 100)); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2"/>`; }).join("");
  const span = document.createElement("span");
  span.className = "glyph";
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><g class="g-grid"><polygon points="${ring(1)}"/><polygon points="${ring(0.66)}"/><polygon points="${ring(0.33)}"/>${spokes}</g>`
    + `<polygon class="g-shape" points="${shape}" style="fill:${colour};stroke:${colour}"/><g class="g-tips" style="fill:${colour}">${tips}</g></svg>`;
  return span;
}

const TIER = (o) => (o >= 88 ? "elite" : o >= 80 ? "gold" : o >= 68 ? "silver" : "bronze");
const SILHOUETTE = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="36" r="20"/><path d="M14 100c2-24 17-38 36-38s34 14 36 38z"/></svg>';

/** The player card, FIFA-style: a shield in a gold, silver or bronze finish (black and gold for the elite),
 *  his rating and role, his photo, his name on a banner and six attributes. Flippable cards turn over
 *  to his DNA: the glyph, the seven strands and a way into the full scouting report. */
function playerCard(p, { size = "", onclick, selected = false, flip = false, onOpen } = {}) {
  const t = team(p.team_id);
  const c = clubColour(p.team_id);
  const C_ = p.card;
  const DNA = p.pos === "GK" ? GK_DNA_LABELS : DNA_LABELS;
  const code = ROLE_CODE[C_.role] || p.pos;
  const label = `${p.name}, card rating ${C_.overall}, ${BAND(C_.overall)}, rated as a ${C_.role}, number ${C_.rank} of ${C_.of} ${POS_WORD[p.pos] || "players"}, ${t.name}`;
  const photo = h("img.fc-photo", { src: `img/players/${p.player_id}.png`, alt: "", loading: "lazy", decoding: "async",
    onerror: (e) => { e.target.replaceWith(h("span.fc-photo.none", { html: SILHOUETTE })); } });
  const surname = p.name.split(" ").length > 1 && p.name.length > 15 ? p.name.split(" ").slice(1).join(" ") : p.name;
  const front = [
    h("span.fc-sheen", { "aria-hidden": "true" }),
    h("div.fc-top",
      h("b.fc-ovr", C_.overall),
      h("span.fc-pos", code),
      h("span.fc-club", crest(p.team_id, 40))),
    photo,
    h("div.fc-name", h("b", surname)),
    h("ol.fc-attrs", C_.attrs.map((a) => h("li", h("b", a.value), h("span", a.key)))),
    size === "mini" ? null : h("p.fc-foot", `${BAND(C_.overall)} · #${C_.rank} ${POS_WORD[p.pos] || ""}`),
  ];
  const cls = `.pcard.fcard.t-${TIER(C_.overall)}${size ? "." + size : ""}${flip ? ".can-flip" : ""}`;
  if (!flip) {
    return onclick
      ? h(`button${cls}`, { type: "button", onclick, "aria-pressed": selected, "aria-label": label, vars: { "--c": c } }, h("span.fc-face.fc-front", ...front))
      : h(`div${cls}`, { role: "img", "aria-label": label, vars: { "--c": c } }, h("span.fc-face.fc-front", ...front));
  }
  const card = h(`div${cls}`, { vars: { "--c": c }, "data-selected": selected ? "" : null });
  const turn = (to) => {
    card.classList.toggle("flipped", to);
    frontBtn.setAttribute("aria-expanded", String(to));
    (to ? card.querySelector(".fc-back .fc-open, .fc-back .fc-turn") : frontBtn)?.focus({ preventScroll: true });
  };
  const frontBtn = h("button.fc-face.fc-front", { type: "button", "aria-expanded": "false", "aria-label": `${label}. Turn the card over for his DNA`, onclick: () => turn(true) }, ...front);
  const back = h("div.fc-face.fc-back", { role: "group", "aria-label": `${p.name}: DNA` },
    h("div.fc-back-head", h("b", p.name), h("span", `${p.style} · #${C_.rank} of ${C_.of} ${POS_WORD[p.pos] || ""}`)),
    h("div.fc-glyph", glyph(p.dna, c, size === "big" ? 170 : 116)),
    h("ol.fc-strands", DNA.map(([k, l]) => h("li", h("span", l), h("span.fc-bar", h("i", { style: { width: `${p.dna[k] ?? 0}%` } })), h("b", p.dna[k] ?? "–")))),
    h("p.fc-rank", `#${C_.rank} of ${C_.of} ${POS_WORD[p.pos] || ""} · ${p.age ? `${p.age} yrs · ` : ""}${Math.round(p.minutes / 90)} full games`),
    h("div.fc-actions",
      onOpen ? h("button.fc-open", { type: "button", onclick: onOpen }, "Scouting report", icon("arrow")) : null,
      h("button.fc-turn", { type: "button", "aria-label": "Turn the card back over", onclick: () => turn(false) }, icon("back"))));
  card.append(h("div.fc-inner", frontBtn, back));
  return card;
}
const DNA_LABELS = [["finishing", "Finishing"], ["creativity", "Creativity"], ["progression", "Progression"], ["security", "Ball security"], ["involvement", "Involvement"], ["defending", "Defending"], ["aerial", "Aerial"]];
const GK_DNA_LABELS = [["stopping", "Shot-stopping"], ["reflexes", "Reflexes"], ["command", "Command"], ["sweeping", "Sweeping"], ["distribution", "Distribution"], ["passing", "Passing"], ["reliability", "Error-free"]];

// ---------------------------------------------------------------- player detail panels

const ROLE_SPOT = { GK: [0.05, 0.5], CB: [0.18, 0.5], FB: [0.24, 0.14], WB: [0.38, 0.1], DM: [0.33, 0.62], CM: [0.5, 0.4], WM: [0.56, 0.86], AM: [0.66, 0.6], W: [0.76, 0.16], ST: [0.86, 0.5] };
const shareWord = (v) => `one in ${Math.round(1 / Math.max(v, 0.01))}`;
const onPlayers = (open, id, byId) => (e) => { if (!byId || byId.has(String(id))) { e.preventDefault(); open(id); } };

/** Where he plays: his touch map (or his share of the side's touches, zone by zone), match by match, and how he passes. */
function wherePlays(me, P, open) {
  const host = h("div.heat"), read = h("p.heat-read", "Point at the pitch to read a zone."), legend = h("div.heat-legend");
  const ctrl = me.control;
  let mode = "touch";
  const modes = h("div.seg.sm", [["touch", "His touches"], ["share", "His share of the side's"]].map(([k, l]) =>
    h("button", { type: "button", "data-v": k, disabled: k === "share" && !ctrl, onclick: () => { mode = k; drawMap(); } }, l)));
  function drawMap() {
    for (const b of modes.children) b.setAttribute("aria-pressed", b.dataset.v === mode);
    legend.replaceChildren(h("span", mode === "share" ? "0%" : "fewer"), h("i.ramp"), h("span", mode === "share" ? "45%+ of the side's touches in that zone" : "more of his touches"));
    if (mode === "touch" && me.heat) C.heatSmooth(host, me.heat.grid, { ramp: "inferno", label: `${me.name}: where he touches the ball`,
      onCell: (z) => read.replaceChildren(...(z ? [h("b", z.third), ` · ${z.v ? `${z.v}% as busy as his busiest zone` : "he barely touches the ball here"}`] : ["Point at the pitch to read a zone."])) });
    else if (ctrl) C.heatSmooth(host, ctrl.grid, { ramp: "inferno", max: 45, label: `${me.name}: his share of his side's touches by zone`,
      onCell: (z) => read.replaceChildren(...(z ? [h("b", z.third), ` · he takes ${z.v}% of ${team(me.team_id).short}'s touches here`] : ["Point at the pitch to read a zone."])) });
  }
  if (!me.heat && !ctrl) return h("div.card.pd-heat", h("h3.card-title", "Where he plays"), note("FotMob has not published touch maps for enough of his matches (three or more needed)."));
  requestAnimationFrame(drawMap);
  const zs = ctrl?.matches || [];
  const avgZone = zs.length ? zs.reduce((a, z) => a + z.zone_share, 0) / zs.length : null;
  const zoneMode = zs.length ? Object.entries(zs.reduce((a, z) => ((a[z.zone.join(", ")] = (a[z.zone.join(", ")] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0][0] : null;
  const maxShare = Math.max(0.2, ...zs.map((z) => z.share));
  const gk = me.pos === "GK", p9 = me.per90;
  const passes = gk ? p9.gk_passes : p9.passes, fwd = gk ? p9.gk_long : p9.final_third;
  const other = Math.max(0, (passes || 0) - (fwd || 0));
  return h("div.card.pd-heat",
    h("div.ph-head", h("h3.card-title", "Where he plays", h("small", me.heat ? `${me.heat.matches} matches with touch maps · ${me.heat.touches_pg} touches a game` : "")), modes),
    h("div.ph-grid",
      h("div", host, legend, read),
      h("div.ph-side",
        ctrl ? h("div.ph-figs",
          h("div", h("small", "Share of his side's touches"), h("b", pct(ctrl.share)), h("span", `about ${shareWord(ctrl.share)} of every touch ${team(me.team_id).short} take while he plays`)),
          avgZone != null ? h("div", h("small", "In his own zone"), h("b", pct(avgZone)), h("span", `of the side's touches in ${zoneMode}, his usual patch`)) : null) : null,
        zs.length ? [h("h4.sub-title", "Match by match", h("small", " · his share of the side's touches")),
          h("ol.ctrl-strip", zs.map((z) => h("li", h("a", { href: z.page ? `#m/${z.page}` : null, title: `${z.home ? "v" : "at"} ${team(z.opp).name}, ${fullDate(z.date)}: ${pct(z.share)} of the side's touches, ${pct(z.zone_share)} in his zone (${z.zone.join(", ")})` },
            h("span.cs-bar", h("i", { style: { height: `${(z.share / maxShare) * 100}%` } })), h("b", pct(z.share)), h("small", `${z.home ? "v" : "@"} ${team(z.opp).code}`)))))] : null,
        passes ? [h("h4.sub-title", gk ? "Distribution" : "How he passes", h("small", ` · ${num(passes, 0)} completed a game`)),
          h("div.pass-split", { role: "img", "aria-label": `${num(fwd, 1)} ${gk ? "long" : "into the final third"}, ${num(other, 1)} other` },
            h("span.ps-fwd", { style: { flexGrow: fwd || 0.01 } }, h("b", num(fwd, 1)), gk ? " long" : " forward into the final third"),
            h("span.ps-oth", { style: { flexGrow: other || 0.01 } }, h("b", num(other, 1)), gk ? " short" : " other")),
          gk ? null : h("p.pass-figs", h("span", h("b", num(p9.line_breaking, 1)), " line-breaking"), h("span", h("b", num(p9.long_balls, 1)), " accurate long balls"), h("span", h("b", p9.pass_pct != null ? `${num(p9.pass_pct, 0)}%` : "–"), " pass accuracy")),
          note(gk ? "Accurate long balls against all completed passes, per 90." : "Per 90 minutes. FotMob doesn't separate backward from sideways passes: 'other' is every completed pass that didn't go into the final third.")] : null)));
}

/** Where he plays best: each role he has started in, with how much of the game his side controlled against what the opponent predicted. */
function rolesCard(me, P, cme) {
  const R = me.roles;
  if (!R?.roles?.length) return null;
  const rs = R.roles.filter((r) => r.starts >= 1);
  const best = R.best, maxStarts = Math.max(...rs.map((r) => r.starts));
  const pitch = h("div.role-pitch");
  const svg = C.s("svg", { viewBox: "-3 -3 111 74", class: "pitch mini-pitch", role: "img", "aria-label": `${me.name}'s starting roles: ${rs.map((r) => `${r.name} ${r.starts}`).join(", ")}` });
  C.s("rect", { x: -3, y: -3, width: 111, height: 74, class: "turf-bg" }, svg);
  const g = C.s("g", { class: "lines" }, svg);
  C.s("rect", { x: 0, y: 0, width: 105, height: 68 }, g); C.s("line", { x1: 52.5, y1: 0, x2: 52.5, y2: 68 }, g); C.s("circle", { cx: 52.5, cy: 34, r: 9.15 }, g);
  // wide roles go on the flank his touches favour (y grows towards the right touchline, attacking left to right)
  const G = me.heat?.grid, tot = G ? G.flat().reduce((a, v) => a + v, 0) : 0;
  const flank = tot ? G.reduce((a, row, i) => a + row.reduce((b, v) => b + v, 0) * ((i + 0.5) / G.length), 0) / tot : 0.5;
  for (const r of rs) {
    let [x, y] = ROLE_SPOT[r.role] || [0.5, 0.5];
    if (["FB", "WB", "W", "WM"].includes(r.role) && flank > 0.5) y = 1 - y;
    const rad = 2.5 + 4.5 * Math.sqrt(r.starts / maxStarts);
    C.s("circle", { cx: x * 105, cy: y * 68, r: rad, fill: cme, "fill-opacity": 0.85, stroke: r.role === best ? "#ffd21f" : "none", "stroke-width": 1.4 }, svg);
    const t = C.s("text", { x: x * 105, y: y * 68 + rad + 4.5, class: "rp-label", "text-anchor": "middle" }, svg); t.textContent = `${r.role} ${r.starts}`;
  }
  pitch.append(svg);
  const lo = 0.3, hi = 0.8, X = (v) => `${((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * 100}%`;
  const bestR = rs.find((r) => r.role === best);
  const others = rs.filter((r) => r.role !== best && r.starts >= 3 && r.over != null);
  const say = bestR && others.length ? `Best used as ${bestR.name.toLowerCase()}: his side took ${pct(bestR.xg_share)} of the chances there against ${pct(bestR.expected)} expected from the opponents faced (${signed(bestR.over * 100, 1)} points), ${others.map((o) => `against ${signed(o.over * 100, 1)} as ${o.name.toLowerCase()}`).join(" and ")}.`
    : rs.length === 1 || !best ? `${rs.filter((r) => r.starts >= 3).length === 1 ? "Almost every start in one role" : "Starts spread across roles"}: ${rs[0].name.toLowerCase()}, ${rs[0].starts} starts, where his side took ${pct(rs[0].xg_share)} of the chances against ${pct(rs[0].expected)} expected from the opponents faced.` : "";
  return h("div.card.roles-card",
    h("h3.card-title", "Where he plays best", h("small", "starts since 2025/26, by role in the formation")),
    h("div.roles-grid", pitch,
      h("div",
        say ? h("p.roles-say", say) : null,
        h("ol.role-rows", rs.map((r) => h(`li${r.role === best ? ".best" : ""}`,
          h("div.rr-name", h("b", r.name), h("small", `${r.starts} start${r.starts === 1 ? "" : "s"} · ${r.formations.join(", ")}`)),
          r.xg_share != null && r.starts >= 3 ? h("div.rr-track", { role: "img", "aria-label": `side's share of chances ${pct(r.xg_share)} against ${pct(r.expected)} expected` },
            h("i.exp", { style: { left: X(r.expected) } }), h("i.act", { style: { left: X(r.xg_share) }, vars: { "--c": r.over >= 0 ? "var(--up)" : "var(--down)" } }),
            h("i.span", { style: { left: X(Math.min(r.expected, r.xg_share)), width: `calc(${X(Math.max(r.expected, r.xg_share))} - ${X(Math.min(r.expected, r.xg_share))})` }, vars: { "--c": r.over >= 0 ? "var(--up)" : "var(--down)" } })) : h("div"),
          r.starts >= 3 ? h(`b.rr-over.${r.over >= 0.005 ? "up" : r.over <= -0.005 ? "down" : "flat"}`, r.over != null ? signed(r.over * 100, 1) : "–") : h("small.rr-over.flat", "too few"),
          h("small.rr-extra", [r.poss != null ? `${num(r.poss, 0)}% ball` : null, `${r.ppg.toFixed(2)} pts/g`, r.touch_share != null ? `${pct(r.touch_share)} of touches` : null].filter(Boolean).join(" · ")))))),
      ),
    note("The bar runs from the share of the chances (xG) his side was expected to take against the opponents he faced in that role (tick) to what it took (dot). Opponents are weighed by their season xG for and against, so control against strong sides counts for more. Roles are read from the formation and the slot FotMob drew him in; a best role needs two roles with three starts or more."));
}

/** The team-mates he works best with. */
function partnersCard(me, byId, open) {
  const ps = me.partners || [];
  if (!ps.length) return null;
  const max = Math.max(0.3, ...ps.map((x) => Math.abs(x.chemistry)));
  return h("div.card.partners-card",
    h("h3.card-title", "Partnerships", h("small", "team-mates, 450+ minutes together this season and last")),
    h("ol.partner-rows", ps.map((x) => {
      const thin = x.apart[0] < 270 || x.apart[1] < 270;
      return h("li",
        h("a.pr-who", { href: `#players/${x.id}`, onclick: onPlayers(open, x.id, byId) }, h("b", x.name), h("small", `${x.minutes.toLocaleString("en-GB")} minutes together${x.goal_links ? ` · ${x.goal_links} goal${x.goal_links === 1 ? "" : "s"} between them` : ""}`)),
        h("span.pr-track", h("i", { style: { [x.chemistry >= 0 ? "left" : "right"]: "50%", width: `${(Math.abs(x.chemistry) / max) * 50}%` }, vars: { "--c": x.chemistry >= 0 ? "var(--up)" : "var(--down)" } })),
        h(`b.pr-val.${x.chemistry >= 0 ? "up" : "down"}`, signed(x.chemistry, 2)),
        h("small.pr-detail", `Together the side's xG difference is ${signed(x.xgd_with, 2)} a game and momentum ${signed(x.mom_lift, 1)} beyond what each adds alone${thin ? " · thin evidence: little time apart" : ""}`));
    })),
    note("Chemistry is what the pair adds beyond each player's own effect: the side's xG difference per 90 with both on, minus with only one of them, plus with neither, shrunk towards zero until they have played plenty together. FotMob publishes no pass-by-pass data, so passes between the two can't be counted; goals one made for the other are."));
}

/** An award race that reads as a forecast: who's on course for what, how sure, and why. */
function awardRace(list, title, unit, byId, open) {
  if (!list?.length) return null;
  const top5 = list.slice(0, 5), lead = top5[0];
  const step = Math.max(...top5.map((x) => x.high)) > 30 ? 10 : 5;
  const max = Math.ceil(Math.max(...top5.map((x) => x.high)) / step) * step;
  const X = (v) => `${(v / max) * 100}%`;
  const ticks = []; for (let v = 0; v <= max; v += step) ticks.push(v);
  const rest = Math.max(0, 1 - top5.reduce((a, r) => a + r.p_win, 0));
  const cols = distinctColours(top5.map((r) => r.team_id));
  const lanes = h("ol.race-lanes", top5.map((r, i) => h("li",
    h("span.rl-rank", i + 1),
    h("a.rl-who", { href: `#players/${r.player_id}`, onclick: onPlayers(open, r.player_id, byId) }, h("b", r.name), h("span", chip(r.team_id), team(r.team_id).short)),
    h("div.rl-track", { role: "img", "aria-label": `${r.name}: ${r.now} now, on course for ${Math.round(r.projected)}, likely ${r.low} to ${r.high}` },
      h("i.rl-range", { style: { left: X(r.low), width: X(r.high - r.low) } }),
      h("i.rl-now", { style: { width: X(r.now) }, vars: { "--c": cols.get(String(r.team_id)) } }, h("span", r.now)),
      h("span.rl-proj", { style: { left: X(r.projected) }, "data-from": X(r.now), "data-to": X(r.projected) }, ball("rl-ball"), h("b", Math.round(r.projected)))),
    h("span.rl-p", h("b", pct(r.p_win)), h("small", "to win it")))));
  return h("div.card.race-card",
    h("h3.card-title", title),
    h("p.race-lead", h("b", lead.name), ` is on course for `, h("b.big", Math.round(lead.projected)), ` ${unit} and wins it in `, h("b.big", pct(lead.p_win)), ` of 20,000 simulated seasons.`),
    lead.why ? h("p.race-why", `Why: ${lead.why}.`) : null,
    h("div.race-odds", { role: "img", "aria-label": `Chance of finishing top: ${top5.map((r) => `${r.name} ${pct(r.p_win)}`).join(", ")}, anyone else ${pct(rest)}` },
      top5.filter((r) => r.p_win >= 0.01).map((r) => h("span", { style: { flexGrow: r.p_win }, vars: { "--c": cols.get(String(r.team_id)), "--ink": inkOn(cols.get(String(r.team_id))) } }, r.p_win >= 0.08 ? `${r.name.split(" ").slice(-1)[0]} ${pct(r.p_win)}` : "")),
      rest >= 0.01 ? h("span.rest", { style: { flexGrow: rest } }, rest >= 0.08 ? `Others ${pct(rest)}` : "") : null),
    h("div.rl-axis", ticks.map((v) => h("span", { style: { left: X(v) } }, v))),
    lanes,
    h("p.note", `Solid: ${unit} so far. Shaded: the likely range by May. The ball: where he's on course to finish.`));
}

/** Hot and cold as one board: each player's normal output and where he is now, on one scale. */
function formBoard(F, byId, open) {
  const rows = [...F.rising, ...F.fading];
  const max = Math.ceil(Math.max(...rows.map((f) => Math.max(f.recent, f.base))) * 10) / 10 + 0.1;
  const X = (v) => `${(v / max) * 100}%`;
  const row = (f, up) => h("li", { class: up ? "up" : "down" },
    h("a.fb-who", { href: `#players/${f.player_id}`, onclick: onPlayers(open, f.player_id, byId) }, chip(f.team_id), h("b", f.name)),
    h("div.fb-track", { role: "img", "aria-label": `${f.name}: ${f.recent.toFixed(2)} xG + xA per 90 over the last five, normally ${f.base.toFixed(2)}` },
      h("i.fb-base", { style: { left: X(f.base) } }),
      h("i.fb-arrow", { style: { left: X(Math.min(f.base, f.recent)), width: `calc(${X(Math.abs(f.recent - f.base))})` } }),
      h("i.fb-now", { style: { left: X(f.recent) }, "data-from": X(f.base) })),
    h("div.fb-games", { "aria-hidden": "true" }, f.spark.slice(-5).map((v) => h("i", { style: { height: `${Math.min(100, (v / max) * 100)}%` } }))),
    h("span.fb-nums", h("b", f.recent.toFixed(2)), h("small", `normally ${f.base.toFixed(2)}`)),
    h("span.fb-z", `${f.z > 0 ? "+" : ""}${f.z.toFixed(1)}σ`));
  return h("div.card.form-board",
    h("div.fb-head", h("span", "Player"), h("span", "xG + xA per 90: normal ○ → last five ●"), h("span", "Last five games"), h("span", "Now"), h("span", "Unusual")),
    h("h4.fb-group.up", icon("up"), "Rising"), h("ol.fb-rows", F.rising.map((f) => row(f, true))),
    h("h4.fb-group.down", icon("down"), "Fading"), h("ol.fb-rows", F.fading.map((f) => row(f, false))));
}

/** The league's partnerships: the duos who add most together, and who combines for goals. */
function duosSection(P, byId, open) {
  const D = P.duos;
  if (!D?.chemistry?.length) return null;
  let club = "";
  const host = h("ol.duo-list");
  const all = D.chemistry;
  const clubs = [...new Set(all.map((x) => x.team_id))];
  const sel = h("select", { "aria-label": "Club", onchange: (e) => { club = e.target.value; draw(); } }, h("option", { value: "" }, "All clubs"), clubs.map((t) => h("option", { value: t }, team(t).name)));
  const max = Math.max(...all.map((x) => x.chemistry));
  const who = (id, name) => h("a", { href: `#players/${id}`, onclick: onPlayers(open, id, byId) }, name);
  function draw() {
    const list = all.filter((x) => !club || String(x.team_id) === club);
    host.replaceChildren(...list.map((x, i) => h("li.duo", { vars: { "--c": clubColour(x.team_id), "--ink": inkOn(clubColour(x.team_id)) } },
      h("span.duo-slab", crest(x.team_id, 36)),
      h("span.duo-names", who(x.a, x.a_name), h("i", "+"), who(x.b, x.b_name)),
      h("span.duo-bar", h("i", { style: { width: `${(x.chemistry / max) * 100}%` } })),
      h("b.duo-val", signed(x.chemistry, 2)),
      h("small.duo-meta", `${x.minutes.toLocaleString("en-GB")} min together · xG diff ${signed(x.xgd_with, 2)}/90 · momentum ${signed(x.mom_lift, 1)}${x.goal_links ? ` · ${x.goal_links} goal${x.goal_links === 1 ? "" : "s"} combined` : ""}`))));
  }
  draw();
  return h("section.block", sign("05.3", "Partnerships"),
    h("div.duo-grid",
      h("div", h("div.controls", h("label.sel", h("span", "Club"), sel), h("p.gallery-count", `${D.n} pairs with ${D.min_minutes}+ minutes together this season`)), host),
      D.goals?.length ? h("div.card", h("h3.card-title", "Goal combinations"),
        h("ol.combo-list", D.goals.map((x) => h("li", chip(x.team_id), h("span", who(x.a, x.a_name), " and ", who(x.b, x.b_name)), h("b", x.goal_links), h("small", "goals")))),
        note("Goals in which one assisted the other, either way round, since 2025/26.")) : null),
    note("Chemistry: the side's xG difference per 90 with both on, beyond what each adds alone (both on, minus only one, plus neither), shrunk towards zero until the pair has played plenty together. Momentum is FotMob's minute-by-minute pressure, read the same way."));
}

// what each DNA strand is made of: the mean of these per-90 percentiles, inside his position group
const DNA_WHAT = {
  finishing: "Getting shots away: xG, shots and touches in the opposition box.", creativity: "Making chances for others: xA, chances created and crosses.",
  progression: "Moving the ball up the pitch: passes into the final third, line-breaking passes and long balls.", security: "Keeping the ball: pass accuracy and how rarely he is dispossessed (fewer is better).",
  involvement: "How much of the game goes through him: touches, passes and fouls won.", defending: "Winning the ball: tackles, interceptions and recoveries.",
  aerial: "Defending the air and the box: aerial duels won, clearances and blocks.",
  stopping: "Goals prevented against the xGOT faced, and save percentage.", reflexes: "Diving saves and saves from inside the box.", command: "Crosses claimed and punched.",
  sweeping: "Coming off his line to clear behind the defence.", distribution: "Accurate long balls.", passing: "Pass accuracy and how much he passes in the build-up.", reliability: "Errors leading to shots, turned round: higher means fewer.",
};

export async function renderPlayers(main, rest, { club: clubId = null } = {}) {
  const [P, Mg] = await Promise.all([json("data/players.json"), margins().catch(() => null)]);
  const IDX = state.IDX;
  const byId = new Map(P.players.map((p) => [String(p.player_id), p]));
  const rated = [...P.players].sort((a, b) => b.card.overall - a.card.overall || a.card.rank - b.card.rank);
  let pid = rest[0] && byId.has(rest[0]) ? rest[0] : String((clubId ? rated.find((p) => p.team_id === clubId) : null)?.player_id ?? rated[0].player_id);
  let pos = "ALL", sort = "rating", club = clubId ? String(clubId) : "", minMin = 0;
  let showAll = !!clubId;
  let cmp = null;
  const gallery = h("div.gallery"), detail = h("div.detail", { id: "player-detail" });
  const input = h("input.search", { type: "search", placeholder: "Find a player: Saka, Rice, Haaland…", "aria-label": "Find a player", autocomplete: "off" });
  const results = h("ul.search-results");
  const norm = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const open = (id) => { pid = String(id); cmp = null; drawDetail(); drawGallery(); scrollToEl(document.getElementById("player-detail")); };
  input.addEventListener("input", () => {
    const q = norm(input.value.trim());
    if (q.length < 2) return results.replaceChildren();
    results.replaceChildren(...P.players.filter((p) => norm(p.name).includes(q)).slice(0, 8).map((p) =>
      h("li", h("button", { type: "button", onclick: () => { input.value = ""; results.replaceChildren(); open(p.player_id); } },
        h("b.sr-ovr", p.card.overall), chip(p.team_id), h("b", p.name), h("span", p.style)))));
  });
  const seg = h("div.seg", [["ALL", "All"], ["FWD", "Forwards"], ["MID", "Midfielders"], ["DEF", "Defenders"], ["GK", "Keepers"]].map(([k, l]) =>
    h("button", { type: "button", "data-v": k, onclick: () => { pos = k; drawGallery(true); } }, l)));

  const SORTS = { rating: (p) => -p.card.overall * 1000 + p.card.rank, minutes: (p) => -p.minutes, form: (p) => -(p.form?.z ?? -99),
    output: (p) => -((p.per90.xg || 0) + (p.per90.xa || 0)) };
  const sortSel = h("select", { "aria-label": "Sort players", onchange: (e) => { sort = e.target.value; drawGallery(true); } },
    [["rating", "Card rating"], ["minutes", "Minutes played"], ["form", "Current form"], ["output", "xG + xA per 90"]].map(([v, l]) => h("option", { value: v }, l)));
  const clubs = [...new Set(P.players.map((p) => p.team_id))].sort((a, b) => team(a).name.localeCompare(team(b).name));
  const clubSel = h("select", { "aria-label": "Filter by club", onchange: (e) => { club = e.target.value; drawGallery(true); } },
    h("option", { value: "" }, "All clubs"), clubs.map((t) => h("option", { value: t }, team(t).name)));
  const minSel = h("select", { "aria-label": "Minimum minutes", onchange: (e) => { minMin = +e.target.value; drawGallery(true); } },
    [[0, "720+ (everyone listed)"], [1200, "1,200+"], [1800, "1,800+"], [2500, "2,500+"]].map(([v, l]) => h("option", { value: v }, l)));
  const chipsEl = h("div.active-filters");
  const countEl = h("p.gallery-count");
  const moreBtn = h("button.btn.ghost", { type: "button", onclick: () => { showAll = !showAll; drawGallery(); } });

  function drawGallery(animate = false) {
    for (const b of seg.children) b.setAttribute("aria-pressed", b.dataset.v === pos);
    const all = P.players.filter((p) => (pos === "ALL" || p.pos === pos) && (!club || String(p.team_id) === club) && p.minutes >= minMin).sort((a, b) => SORTS[sort](a) - SORTS[sort](b));
    const active = [pos !== "ALL" && [POS_WORD[pos], () => { pos = "ALL"; }], club && [team(+club).name, () => { club = ""; clubSel.value = ""; }],
      minMin && [`${minMin.toLocaleString("en-GB")}+ minutes`, () => { minMin = 0; minSel.value = "0"; }], sort !== "rating" && [`sorted by ${sortSel.selectedOptions[0].textContent.toLowerCase()}`, () => { sort = "rating"; sortSel.value = "rating"; }]].filter(Boolean);
    chipsEl.replaceChildren(...(active.length ? [...active.map(([l, undo]) => h("button.fchip", { type: "button", onclick: () => { undo(); drawGallery(true); }, "aria-label": `Remove filter: ${l}` }, l, icon("close"))),
      h("button.btn.ghost.reset", { type: "button", onclick: () => { pos = "ALL"; club = ""; minMin = 0; sort = "rating"; clubSel.value = ""; minSel.value = "0"; sortSel.value = "rating"; drawGallery(true); } }, "Reset all")] : []));
    const list = showAll ? all : all.slice(0, 12);
    countEl.textContent = `${all.length} ${all.length === 1 ? "player" : "players"}${pos !== "ALL" ? ` · ${POS_WORD[pos]}` : ""}${club ? ` · ${team(+club).name}` : ""} · sorted by ${sortSel.selectedOptions[0].textContent.toLowerCase()}`;
    moreBtn.textContent = showAll ? "Show the top 12" : `Show all ${all.length}`;
    moreBtn.hidden = all.length <= 12;
    const fill = () => gallery.replaceChildren(...list.map((p, i) => {
      const c = playerCard(p, { flip: true, onOpen: () => open(p.player_id), selected: String(p.player_id) === pid });
      c.dataset.flipId = p.player_id;
      if (animate && !moving()) { c.classList.add("deal"); c.style.setProperty("--i", i); }
      return c;
    }));
    animate && gallery.children.length ? flip(gallery, fill, { selector: ".pcard", duration: 0.6 }) : fill();   // survivors glide, newcomers rise
  }

  const label = Object.fromEntries([...P.stats, ...(P.gk?.stats || [])].map((s) => [s.key, s.label]));
  const GK_GROUPS = [["Shot-stopping", ["prevented", "save_pct", "saves", "xgot", "diving", "box_saves"]], ["Box and sweeping", ["claims", "punches", "sweeper"]],
    ["Distribution", ["gk_long", "gk_passes", "gk_pass_pct"]], ["Errors", ["errors"]]];
  const GROUPS = [["Shooting", ["xg", "shots", "box_touches"]], ["Creating", ["xa", "chances", "crosses"]],
    ["On the ball", ["touches", "passes", "pass_pct", "final_third", "line_breaking", "long_balls", "was_fouled", "dispossessed"]],
    ["Defending", ["tackles", "interceptions", "recoveries", "clearances", "blocks"]], ["Duels", ["ground_duels", "aerials"]]];
  const posName = POS_WORD;

  function drawDetail() {
    history.replaceState(null, "", clubId ? `#club/${clubId}/players/${pid}` : `#players/${pid}`);
    const me = byId.get(pid);
    let other = cmp ? byId.get(cmp) : null;
    if (other && (other.pos === "GK") !== (me.pos === "GK")) { cmp = null; other = null; }
    const cm = distinctColours(other ? [me.team_id, other.team_id === me.team_id ? -1 : other.team_id] : [me.team_id]);
    const cme = cm.get(String(me.team_id));
    const cot = other ? (other.team_id === me.team_id ? "#ffd21f" : cm.get(String(other.team_id))) : null;
    const radarHost = h("div.radar-host");
    const DNA = me.pos === "GK" ? P.gk.dna : P.dna;
    const peers = P.players.filter((q) => q.pos === me.pos).sort((a, b) => b.card.overall - a.card.overall);
    const elite = peers.slice(0, Math.max(3, Math.round(peers.length * 0.1)));
    const eliteDna = Object.fromEntries(DNA.map((x) => [x.key, Math.round(elite.reduce((a, q) => a + (q.dna[x.key] || 0), 0) / elite.length)]));
    C.radar(radarHost, DNA, [
      { label: `Average ${POS_LONG[me.pos]?.toLowerCase() || "player"}`, colour: "rgba(255,255,255,0.45)", dash: true, values: DNA.map(() => 50) },
      { label: `Top 10% of ${POS_WORD[me.pos]}`, colour: "#ffd21f", dash: true, values: DNA.map((x) => eliteDna[x.key]) },
      { label: me.name, colour: cme, values: DNA.map((x) => me.dna[x.key]) },
      ...(other ? [{ label: other.name, colour: cot, values: DNA.map((x) => other.dna[x.key]) }] : [])], { size: 380 });

    const formHost = h("div.form-line.wide");
    if (me.form) requestAnimationFrame(() => C.formLine(formHost, me.form.spark, { colour: me.form.status === "fading" ? "#ff5a67" : me.form.status === "rising" ? "#2fd27a" : "#ffd21f", base: me.form.base, label: `${me.name}: xG + xA per 90, last ten games` }));
    const mini = (x) => {
      const o = byId.get(String(x.player_id));
      if (!o) return null;
      return h("div.mini-wrap",
        playerCard(o, { size: "mini", onclick: () => { cmp = cmp === String(o.player_id) ? null : String(o.player_id); drawDetail(); }, selected: cmp === String(o.player_id) }),
        h("p.mini-why", `${Math.round(x.sim * 100)}% alike${x.because?.length ? ` · both strong on ${x.because.slice(0, 2).join(" and ").toLowerCase().replace("xg", "xG").replace("xa", "xA")}` : ""}`));
    };
    detail.replaceChildren(
      h("div.pd-top",
        h("div.pd-card", playerCard(me, { size: "big", flip: true })),
        h("div.pd-report",
          h("p.pd-verdict", me.report.verdict),
          h("h2.pd-name", me.name),
          h("p.pd-meta", chip(me.team_id), `${team(me.team_id).name} · ${me.minutes.toLocaleString("en-GB")} minutes in ${me.apps} games since ${P.seasons[0]}`),
          h("div.pd-text", me.report.text.map((t) => h("p", t))),
          h("div.why-rating",
            h("h3.card-title", `Why ${me.card.overall}: rated as a ${me.card.role}`),
            h("ol.wr-list", Object.entries(me.card.weights || {}).sort((a, b) => b[1] - a[1]).map(([k, w]) => {
              const lab = DNA.find((d) => d.key === k)?.label || k;
              const v = me.dna[k] ?? 0;
              return h("li", h("span", lab), h("span.wr-w", `${Math.round(w * 100)}% weight`), h("span.pct-track", h("i", { style: { width: `${v}%` } })), h("b", v));
            })),
            h("p.note", `In this role's blend he ranks ${me.card.rank} of ${me.card.of} ${POS_WORD[me.pos] || "players"}; that standing sets the ${me.card.overall}.`)),
          h("ol.dna-strands", DNA.map((x) => h("li", h("span", x.label), h("span.strand-bar", h("i", { style: { width: `${me.dna[x.key] ?? 0}%` }, vars: { "--c": cme } }),
            other ? h("i.cmp", { style: { width: `${other.dna[x.key] ?? 0}%` }, vars: { "--c": cot } }) : null),
            h("b", me.dna[x.key] ?? "–"), other ? h("b.cmp", { vars: { "--c": cot } }, other.dna[x.key] ?? "–") : null))),
          h("p.note", other ? `Overlaid: ${other.name}. Tap his card again to clear.` : `Each strand is a percentile among the league's ${posName[me.pos] || "players"}, per 90 minutes.`))),
      other ? h("div.card.compare",
        h("h3.card-title", `${me.name} and ${other.name}, side by side`),
        h("table.mini.cmp-table", h("thead", h("tr", h("th", ""), h("th", me.name), h("th", other.name), h("th", "Shared strength"))),
          h("tbody",
            h("tr", h("th", { scope: "row" }, "Card rating"), h("td", `${me.card.overall} (${me.card.role})`), h("td", `${other.card.overall} (${other.card.role})`), h("td", "")),
            h("tr", h("th", { scope: "row" }, "Minutes since 2025/26"), h("td", me.minutes.toLocaleString("en-GB")), h("td", other.minutes.toLocaleString("en-GB")), h("td", "")),
            me.age || other.age ? h("tr", h("th", { scope: "row" }, "Age"), h("td", me.age ?? "not available"), h("td", other.age ?? "not available"), h("td", "")) : null,
            DNA.map((x) => { const a = me.dna[x.key], b2 = other.dna[x.key]; return h("tr", h("th", { scope: "row" }, x.label), h("td", a), h("td", b2), h("td", a >= 60 && b2 >= 60 ? "both strong" : a <= 30 && b2 <= 30 ? "both light" : "")); }))),
        note("Likeness weighs all twenty per-90 numbers at once; the strands both players share at 60 or above are what drive it most.")) : null,
      h("div.pd-grid",
        h("div.card", h("h3.card-title", "DNA", h("small", "dashed: average and top-10% of his position")), radarHost,
          h("dl.dna-what", DNA.map((x) => [h("dt", x.label, h("b", me.dna[x.key] ?? "–")), h("dd", DNA_WHAT[x.key] || "")])),
          note(`A player's DNA is his shape, not his quality: each strand is a percentile among ${POS_WORD[me.pos] || "players"} (50 is the middle of the group), per 90 minutes. A centre-back is not meant to score high on finishing.`)),
        h("div.card", h("h3.card-title", "Plays most like", h("small", `other ${POS_WORD[me.pos]}, like for like`)), h("div.minis", me.like.slice(0, 4).map(mini)),
          me.squad_like?.length ? [h("h4.sub-title", "Closest in his own squad"), h("div.minis", me.squad_like.slice(0, 2).map(mini))] : null)),
      h("a.btn.pd-cmp", { href: `#versus/players/${me.player_id}/${me.like?.[0]?.player_id ?? ""}` }, `${me.name.split(" ").slice(-1)[0]} head to head`, icon("arrow")),
      wherePlays(me, P, open),
      rolesCard(me, P, cme),
      partnersCard(me, byId, open),
      me.form ? h("div.card.pd-form", h("h3.card-title", `Form: ${me.form.status}`), formHost,
        h("p.note", `${me.form.recent.toFixed(2)} xG + xA per 90 in his last five, against ${me.form.base.toFixed(2)} normally (the dashed rule).`)) : null,
      h("details.card.pct-card", h("summary.card-title", me.pos === "GK" ? "The full profile: 13 numbers" : "The full profile: 21 numbers"),
        h("div.pct-groups", (me.pos === "GK" ? GK_GROUPS : GROUPS).map(([g, keys]) => h("div.pct-group", h("h4.sub-title", g), h("ol", keys.filter((k) => me.pct[k] != null).map((k) => h("li.pct-row",
          h("span", label[k], k === "dispossessed" || k === "errors" ? h("small", " (fewer is better)") : null),
          h("span.pct-track", h("i", { style: { width: `${me.pct[k]}%` }, "data-band": me.pct[k] >= 80 ? "top" : me.pct[k] <= 20 ? "low" : null })),
          h("b", me.pct[k]))))))),
        note("Percentiles among players in the same position group with 720+ minutes since 2025/26, per 90 minutes.")));
  }

  // the league's boards, one at a time: the Golden Boot, form, finishing, match-winners, partnerships
  const A = IDX.season?.awards, F = IDX.season?.form, pick = (id) => (byId.has(String(id)) ? open(id) : null);
  const BOARDS = clubId ? [] : [
    ["awards", "Award races", () => A && h("section.block", sign(null, "Award races"), h("div.two", awardRace(A.goals, "Golden Boot", "goals", byId, open), awardRace(A.assists, "Top assists", "assists", byId, open)))],
    ["form", "Hot and cold", () => F && h("section.block", sign(null, "Hot and cold"), formBoard(F, byId, open),
      note(`xG + xA per 90 over each player's last ${F.window} games against his own normal output since 2021. "Unusual" counts how far out of his normal range the spell is, in standard deviations of his own five-game spells: beyond 2 is rare. It reads form, not fitness.`))],
    ["finish", "Finisher or lucky?", () => finishingSection(Mg, pick)],
    ["winners", "Match-winners", () => winnersSection(state.IDX, Mg, pick)],
    ["duos", "Partnerships", () => duosSection(P, byId, open)],
  ].filter(([, , f]) => f());
  let board = BOARDS[0]?.[0];
  const boardTabs = h("div.board-tabs", { role: "tablist", "aria-label": "The league's player boards" });
  const boardHost = h("div.board-host");
  const drawBoard = () => {
    boardTabs.replaceChildren(...BOARDS.map(([k, l]) => h("button.board-tab", { type: "button", role: "tab", "aria-selected": k === board, onclick: () => { board = k; drawBoard(); } }, l)));
    boardHost.replaceChildren(BOARDS.find(([k]) => k === board)[2]());
  };
  if (BOARDS.length) drawBoard();
  const finder = h("div.players-top",
    h("div",
      h("div.controls", h("div.search-wrap", icon("search"), input, results), seg),
      h("div.controls.sub", h("label.sel", h("span", "Sort"), sortSel), clubId ? null : h("label.sel", h("span", "Club"), clubSel), h("label.sel", h("span", "Minutes"), minSel), countEl),
      chipsEl),
    h("aside.how",
      h("h3.card-title", "How the card rating works"),
      h("ol.how-steps",
        h("li", h("b", "Who is in it"), `Every player with ${P.min_minutes}+ Premier League minutes since ${P.seasons[0]} who has played this season: ${P.players.length} players, ${P.gk?.count ?? 0} of them goalkeepers.`),
        h("li", h("b", "What it measures"), "Seven strands of per-90 output (finishing, creativity, progression, ball security, involvement, defending, aerial), each a percentile against his own position group. Keepers have their own seven: shot-stopping, reflexes, command of the box, sweeping, distribution, passing and avoiding errors."),
        h("li", h("b", "How it becomes one number"), `The strands are blended for each role in his position (a striker and a creator weigh them differently) and he is rated in the role where he ranks highest. His standing in that role is scaled from ${P.card_scale[0]}, the lowest in his position, to ${P.card_scale[1]}, the highest.`),
        h("li", h("b", "What it is not"), "It is Full Time's own rating, not FIFA's, and not FotMob's 0–10 match ratings, which appear on match pages. The meters on each card are the raw percentiles."))));
  main.replaceChildren(page(
    clubId ? null : screenHead(null, "Players", "The league's players: who leads the races, who is in form, who finishes better than his chances, whose goals win points and which team-mates make each other better. Below, every player with 720 minutes or more since last season, rated within his position."),
    BOARDS.length ? h("section.block.boards", boardTabs, boardHost) : null,
    h("section.block", sign(null, clubId ? `${team(clubId).short}'s squad` : "Every player"), finder, gallery, h("div.gallery-more", moreBtn)),
    detail));
  drawGallery(true);
  drawDetail();
  if (rest[0]) requestAnimationFrame(() => document.getElementById("player-detail")?.scrollIntoView({ block: "start" }));
}

// ================================================================ 06 manager's desk

export async function renderManagers(main, rest, { club = null } = {}) {
  const D = await json("data/desk.json");
  const list = D.managers;
  // inside a club: that club's manager's desk. On the league's own page: every manager, side by side.
  let cid = club ? String(list.find((m) => m.team_id === club)?.coach_id ?? "") : null;
  if (club && !cid) { main.replaceChildren(page(note("No manager in this data for this club yet."))); return; }
  const goDesk = (m) => { location.hash = `#club/${m.team_id}/manager`; };
  const desk = h("div.desk");
  const roster = h("ol.roster");
  let established = true, shapeSel = null;
  const pageOf = Object.fromEntries(state.IDX.matches.map((m) => [m.id, m.page]));
  const estToggle = h("label.toggle", h("input", { type: "checkbox", checked: true, onchange: (e) => { established = e.target.checked; drawRoster(); } }), h("span", "Established only (15+ games)"));
  const dot = h("div.dotplot");

  function drawRoster() {
    roster.replaceChildren(...list.filter((m) => !established || m.games >= 15 || String(m.coach_id) === cid).sort((a, b) => b.ppg - a.ppg).map((m) => h("li", h("button", { type: "button", "aria-pressed": String(m.coach_id) === cid, onclick: () => goDesk(m) },
      chip(m.team_id), h("b", m.name), h("span.r-ppg", m.ppg.toFixed(2)), h("small", `${m.games} games`, m.games < 15 ? h("span.small-sample", "small sample") : null)))));
  }
  function drawDots() {
    const ms = list.filter((m) => m.first_sub != null && m.games >= 15);
    const vals = ms.map((m) => m.first_sub).concat(D.league.first_sub);
    const lo = Math.floor(Math.min(...vals) - 1.5), hi = Math.ceil(Math.max(...vals) + 1.5);
    const X = (v) => ((v - lo) / (hi - lo)) * 100;
    const track = h("div.dp-track");
    const readout = h("p.dp-read");
    const say = (m) => readout.replaceChildren(...(m ? [chip(m.team_id), h("b", m.name), ` · first change at ${m.first_sub.toFixed(1)}' on average, ${Math.abs(m.first_sub - D.league.first_sub).toFixed(1)} minutes ${m.first_sub >= D.league.first_sub ? "later" : "earlier"} than the league`]
      : [`League average ${D.league.first_sub.toFixed(1)}'. Point at a club to read it; tap to open that manager's desk.`]));
    say(null);
    const step = hi - lo > 16 ? 2 : 1;
    const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    dot.replaceChildren(
      h("h3.card-title", "When they make the first change", h("small", `established managers, 15+ games · scale ${lo}' to ${hi}'`)),
      track,
      h("div.dp-scale", ticks.map((v) => h("span", { style: { left: `${X(v)}%` } }, `${v}'`))),
      readout,
      note("Average minute of each established manager's first substitution (15+ games). Earlier changes sit left."));
    requestAnimationFrame(() => {
      // a swarm: plates stack upwards where they would overlap, so every club stays readable
      const W = track.clientWidth || 800, plate = 44 / W * 100, rows = [];
      const placed = [...ms].sort((a, b) => a.first_sub - b.first_sub).map((m) => {
        const x = X(m.first_sub);
        let r = 0; while ((rows[r] ?? -99) > x - plate) r++;
        rows[r] = x;
        return [m, x, r];
      });
      track.style.height = `${Math.max(3, rows.length) * 30 + 34}px`;
      track.replaceChildren(
        h("span.dp-league", { style: { left: `${X(D.league.first_sub)}%` } }, h("small", `league ${D.league.first_sub.toFixed(1)}'`)),
        ...placed.map(([m, x, r]) => h("button.dp-plate", { type: "button", style: { left: `${x}%`, bottom: `${8 + r * 30}px` }, vars: { "--c": clubColour(m.team_id), "--ink": inkOn(clubColour(m.team_id)) },
          "aria-pressed": String(m.coach_id) === cid, "aria-label": `${m.name}: first change at ${m.first_sub.toFixed(1)} minutes on average`,
          onpointerenter: () => say(m), onpointerleave: () => say(null), onfocus: () => say(m), onblur: () => say(null), onclick: () => goDesk(m) }, chip(m.team_id))));
      if (moving()) window.gsap.from(track.querySelectorAll(".dp-plate"), { left: `${X(D.league.first_sub)}%`, opacity: 0, duration: 0.9, ease: "expo.out", stagger: 0.03 });
    });
  }

  /** One formation from the inside: where each slot is drawn, where its players actually had the ball, and who played there. */
  function shapePitch(m, sh, c) {
    const det = sh.detail;
    const host = h("div.shape-pitch");
    const svg = C.s("svg", { viewBox: "-3 -3 111 74", class: "pitch mini-pitch", role: "img", "aria-label": `${sh.formation}: ${det.slots.map((x) => `${x.role} ${x.players[0]?.name}`).join(", ")}` });
    C.s("rect", { x: -3, y: -3, width: 111, height: 74, class: "turf-bg" }, svg);
    const g = C.s("g", { class: "lines" }, svg);
    C.s("rect", { x: 0, y: 0, width: 105, height: 68 }, g); C.s("line", { x1: 52.5, y1: 0, x2: 52.5, y2: 68 }, g); C.s("circle", { cx: 52.5, cy: 34, r: 9.15 }, g);
    C.s("rect", { x: 0, y: 13.84, width: 16.5, height: 40.32 }, g); C.s("rect", { x: 88.5, y: 13.84, width: 16.5, height: 40.32 }, g);
    const info = h("p.shape-read", "Point at a slot to see who played there.");
    for (const sl of det.slots) {
      const x0 = sl.x * 105, y0 = sl.y * 68;
      const grp = C.s("g", { class: "slot", tabindex: 0 }, svg);
      if (sl.tx != null) {
        const x1 = sl.tx * 105, y1 = sl.ty * 68;
        C.s("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: "slot-move" }, grp);
        C.s("circle", { cx: x1, cy: y1, r: 2.1, fill: c, class: "slot-touch" }, grp);
      }
      C.s("circle", { cx: x0, cy: y0, r: 3.4, class: "slot-ring" }, grp);
      const t = C.s("text", { x: x0, y: y0 - 5, "text-anchor": "middle", class: "slot-name" }, grp);
      t.textContent = (sl.players[0]?.name || "").split(" ").slice(-1)[0];
      const r = C.s("text", { x: x0, y: y0 + 1.4, "text-anchor": "middle", class: "slot-role" }, grp);
      r.textContent = sl.role;
      const show = () => info.replaceChildren(h("b", `${sl.role} slot`), ` · ${sl.players.map((p) => `${p.name} ${p.n}`).join(", ")}${sl.touch_n ? ` · touches from ${sl.touch_n} matches` : " · no touch maps for this slot"}`);
      grp.addEventListener("pointerenter", show); grp.addEventListener("focus", show);
    }
    host.append(svg);
    return h("div.shape-detail", host,
      h("div.shape-key", h("span", h("i.k-ring"), "where the formation draws him"), h("span", h("i.k-dot", { vars: { "--c": c } }), "where his touches actually were (average)")), info);
  }
  function draw() {
    if (!club) { drawRoster(); drawDots(); return; }
    const m = list.find((x) => String(x.coach_id) === cid);
    const c = clubColour(m.team_id);
    const rank = (k, low = false) => (m.rank?.[k] && m.ranked_among ? h("small.rank", `${low ? m.ranked_among + 1 - m.rank[k] : m.rank[k]} of ${m.ranked_among}`) : null);
    const maxShape = Math.max(...m.shapes.map((s) => s.games), 1);
    const maxTime = Math.max(...m.sub_timing.map((s) => s.share), 0.01);
    desk.replaceChildren(
      h("div.desk-head", { vars: { "--c": c, "--ink": inkOn(c) } },
        h("span.desk-slab", crest(m.team_id, 76)),
        h("div", h("h2.desk-name", m.name), h("p.desk-meta", `${team(m.team_id).name} · current spell from ${fullDate(m.since)}${m.since <= "2021-08-14" ? " (or earlier: the data starts in 2021)" : ""} · ${m.games} Premier League games in this data${m.teams.length > 1 ? ` across ${m.teams.length} clubs` : ""}`)),
        h("div.desk-record", h("b", `${m.w}-${m.d}-${m.l}`), h("small", "won-drawn-lost"))),
      h("div.desk-report", h("h3.card-title", "The desk in words"), m.report.map((t) => h("p", t))),
      h("ul.signature", m.signature.map((s) => h("li", icon("arrow"), h("span", s)))),
      h("div.kpis",
        h("div.kpi", h("small", "Points a game"), h("b", m.ppg.toFixed(2)), rank("ppg")),
        h("div.kpi", h("small", "Home / away"), h("b", `${m.ppg_home?.toFixed(2) ?? "–"} / ${m.ppg_away?.toFixed(2) ?? "–"}`)),
        h("div.kpi", h("small", "xG difference a game"), h("b", signed(m.xgd, 2)), rank("xgd")),
        h("div.kpi", h("small", "First change"), h("b", m.first_sub != null ? `${m.first_sub.toFixed(0)}'` : "–"), rank("first_sub", true)),
        h("div.kpi", h("small", "Goals from the bench"), h("b", m.sub_goals), h("span", `${m.sub_goals_per_10} per 10 games`), rank("sub_goals_per_10")),
        h("div.kpi", h("small", "Behind at half-time"), h("b", m.behind_ht_ppg != null ? m.behind_ht_ppg.toFixed(2) : "–"), h("span", `points a game in ${m.behind_ht} games`), rank("behind_ht_ppg")),
        h("div.kpi", h("small", "After conceding first"), h("b", m.conceded_first_ppg != null ? m.conceded_first_ppg.toFixed(2) : "–"), h("span", `points a game in ${m.conceded_first} games`), rank("conceded_first_ppg"))),
      h("div.three",
        h("div.card", h("h3.card-title", "The shapes he picks", h("small", "tap one to look inside")),
          h("ol.bars-h", m.shapes.map((s) => h("li", h("button.bh-btn", { type: "button", disabled: !s.detail, "aria-pressed": s.formation === shapeSel, onclick: () => { shapeSel = s.formation; draw(); } },
            h("span.bh-label", s.formation), h("span.bh-track", h("i", { style: { width: `${(s.games / maxShape) * 100}%` }, vars: { "--c": c } })), h("b", s.games), h("small", `${s.ppg.toFixed(2)} pts/g`)))))),
        h("div.card", h("h3.card-title", "When his changes come"),
          h("div.hist", m.sub_timing.map((s) => h("div.hist-col", h("span.hist-bar", h("i", { style: { height: `${(s.share / maxTime) * 100}%` }, vars: { "--c": c } })), h("small", s.label), h("b", pct(s.share)))))),
        h("div.card", h("h3.card-title", "The score when he changes it"),
          m.sub_state ? h("div.stack", ["leading", "level", "trailing"].map((k) => h(`span.st.${k}`, { style: { flexGrow: m.sub_state[k] }, title: `${m.sub_state_n?.[k] ?? ""} substitutions` }, pct(m.sub_state[k])))) : note("No substitutions recorded."),
          m.sub_state_n ? h("p.note", `${m.subs_total} substitutions: ${m.sub_state_n.leading} when leading, ${m.sub_state_n.level} level, ${m.sub_state_n.trailing} trailing. The score when a change is made, not the reason for it.`) : null,
          h("div.stack-key", h("span.leading", "Leading"), h("span.level", "Level"), h("span.trailing", "Trailing")),
          h("h4.sub-title", "Last ten games"),
          h("ol.form-results.compact", m.form.map((f) => h(`li.r${f.pts === 3 ? "W" : f.pts === 1 ? "D" : "L"}`,
            (() => {
              const lab = `${f.pts === 3 ? "Won" : f.pts === 1 ? "Drew" : "Lost"} ${f.gf}-${f.ga} ${f.home ? "v" : "at"} ${f.opp ? team(f.opp).name : "opponent"}, ${f.date ? fullDate(f.date) : ""}`;
              const inner = [h("b", f.pts === 3 ? "W" : f.pts === 1 ? "D" : "L"), h("span.score", `${f.gf}-${f.ga}`), h("span.fr-opp", `${f.home ? "v" : "@"} ${f.opp ? team(f.opp).code : ""}`), h("span.fr-date", f.date ? date(f.date) : "")];
              return pageOf[f.match_id] ? h("a", { href: `#m/${pageOf[f.match_id]}`, "aria-label": `${lab}: open the match`, title: lab }, ...inner) : h("span.fr-static", { title: lab }, ...inner);
            })()))),
          h("p.note", "Matches before 2025/26 have no page here; later ones open the match report."))),
      shapeCard(m, c));
  }
  /** Every established manager's change swing with its 95% range: who the games turn towards once he acts. */
  function swingCard() {
    const ms = list.filter((x) => x.change_swing != null && x.games >= 15).sort((a, b) => b.change_swing - a.change_swing);
    if (!ms.length) return null;
    const lim = Math.max(...ms.map((x) => Math.abs(x.change_swing) + x.change_swing_ci));
    const X = (v) => `${50 + (v / lim) * 50}%`;
    const clear = ms.filter((x) => Math.abs(x.change_swing) > x.change_swing_ci);
    return h("div.card.swing", h("h3.card-title", "After he makes a change", h("small", "xG difference a game, against what sides normally do at that score and stage")),
      h("ol.swing-rows", ms.map((x) => h(`li${String(x.coach_id) === cid ? ".on" : ""}`, { vars: { "--c": clubColour(x.team_id) } },
        h("button", { type: "button", onclick: () => goDesk(x) }, chip(x.team_id), h("span", x.name)),
        h("span.swing-track", h("i.swing-zero"),
          h("i.swing-ci", { style: { left: X(x.change_swing - x.change_swing_ci), width: `${(x.change_swing_ci / lim) * 100}%` } }),
          h("i.swing-dot", { style: { left: X(x.change_swing) } })),
        h("b", `${signed(x.change_swing, 2)} ±${x.change_swing_ci.toFixed(2)}`)))),
      h("p.note", `Each side's xG difference per 90 after the first change (made between 30' and 80') minus before it, less the league's average for a first change at the same score and stage, so chasing a game doesn't count as a good change. The line is the 95% range. ${clear.length
        ? `Clear of chance: ${clear.map((x) => x.name).join(", ")}.` : "No current manager is clear of chance: a game's swing varies by about 2 xG either way, and split in half, managers' records barely agree with themselves. What happens after the changes is mostly the game, not the manager."}`));
  }
  function shapeCard(m, c) {
    const sh = m.shapes.find((x) => x.formation === shapeSel && x.detail) || m.shapes.find((x) => x.detail);
    if (!sh) return null;
    shapeSel = sh.formation;
    const moved = (m.movers || []).filter((x) => x.roles.length > 1);
    return h("div.card.shape-card",
      h("h3.card-title", `Inside his ${sh.formation}`, h("small", `${sh.detail.games} games since 2025/26 · ${sh.games} since 2021`)),
      h("div.shape-grid", shapePitch(m, sh, c),
        h("div",
          h("h4.sub-title", "Who played where"),
          h("ol.slot-list", [...sh.detail.slots].sort((a, b) => a.x - b.x || a.y - b.y).map((sl) => h("li", h("b", sl.role), h("span", sl.players.map((p, i) => [i ? ", " : "", h("a", { href: `#players/${p.id}` }, p.name), ` ${p.n}`]))))),
          moved.length ? [h("h4.sub-title", "Players he moves between roles"),
            h("ol.mover-list", moved.slice(0, 6).map((x) => h("li", h("a", { href: `#players/${x.id}` }, x.name), h("span", x.roles.map((r) => h("span.role-chip", `${r.name} ${r.n}`))))))] : null)),
      note("Slots are drawn where FotMob's line-up graphic puts them, attacking left to right. The dots are the average position of that slot's touches in matches with touch maps, so a full-back who bombs on shows a long line forward. A player's page shows how his side fared in each role, with opponents weighed."));
  }
  const scope = note("All figures cover Premier League matches from 2021/22 on only, not a manager's whole career. Ranks ('3rd of 14') compare established current managers with 15 or more games in this data; newer managers are shown but not ranked.");
  main.replaceChildren(club ? page(desk, scope) : page(
    screenHead(null, "Managers", "Every current Premier League manager against the others, from every league match he has managed since 2021/22. Tap one to open his desk on his club's page: his shapes, when and in what state he changes a game, what his bench delivers and how his sides respond to going behind."),
    h("div.mgr-league", h("div.card.roster-card", h("h3.card-title", "Points a game", h("small", "tap a manager for his desk")), estToggle, roster), h("div.card", dot)),
    swingCard(),
    scope));
  draw();
}

// ================================================================ 07 data desk: provenance, calibration, glossary

export const GLOSSARY = [
  ["xG (expected goals)", "The chance a shot is scored, from where and how it was taken (FotMob's model). A side's xG is the sum over its shots.", "More is better for the side shooting."],
  ["xGOT (on target)", "The chance once the shot's placement is known. Only shots on target have one.", "More is better for the shooter; above xG means good placement."],
  ["xA (expected assists)", "The xG of the shots a player's passes set up.", "More is better."],
  ["Clear chance", "Full Time's own count: a shot worth 0.3 xG or more.", "More is better."],
  ["Big chance (FotMob)", "FotMob's analysts' call on a chance a player should reasonably score. Not an xG cut-off, so it can disagree with clear chances.", "More is better."],
  ["Ball-winning", "Recoveries per game, with tackles and duels won in the learned match model.", "More means the side wins the ball back more often; not a quality score on its own."],
  ["Solidity", "xG conceded per game, turned round so that higher on the radar means conceding less.", "Higher is better (it is the one reversed axis)."],
  ["Directness", "Accurate long balls as a share of accurate passes.", "A style, not a quality: neither end is better."],
  ["Possession", "Share of the ball over the match. Recorded for the full match only, not minute by minute.", "A style: control, not chances."],
  ["Percentile", "The share of comparable performances below this one: other players in the same position group, or other team-games that season.", "Higher is more of the thing, not always better (see the reversed axes)."],
  ["RPS (ranked probability score)", "How far a home/draw/away forecast was from what happened, respecting that a draw sits between the two wins.", "Lower is better. Guessing the league's average result every time scores about 0.23."],
  ["Brier score", "Squared distance between the three forecast probabilities and the result.", "Lower is better."],
  ["Card rating", "Full Time's player rating: position percentiles blended for the player's best role, scaled 58–91 within each position.", "Higher is better; compare within a position."],
  ["FotMob rating", "FotMob's 0–10 rating for one player in one match.", "Higher is better; used on match pages only."],
];

function reliabilityChart(host, model, market) {
  const W = 420, H = 420, P = 40;
  const x = (v) => P + v * (W - 2 * P), y = (v) => H - P - v * (H - 2 * P);
  const svg = C.s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "rel-chart",
    "aria-label": `Reliability: ${model.map((b) => `${b.n} forecasts around ${pct(b.pred)} happened ${pct(b.obs)} of the time`).join("; ")}` });
  svg.setAttribute("role", "group");
  for (const g of [0, 0.25, 0.5, 0.75, 1]) {
    C.s("line", { x1: x(0), x2: x(1), y1: y(g), y2: y(g), class: "grid" }, svg);
    const t = C.s("text", { x: P - 8, y: y(g), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, svg); t.textContent = `${g * 100}%`;
    const u = C.s("text", { x: x(g), y: H - P + 18, class: "tick", "text-anchor": "middle" }, svg); u.textContent = `${g * 100}%`;
  }
  C.s("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: "rel-ideal" }, svg);
  const line = (bins, cls) => {
    C.s("path", { d: bins.map((b, i) => `${i ? "L" : "M"}${x(b.pred).toFixed(1)} ${y(b.obs).toFixed(1)}`).join(" "), class: `rel-line ${cls}` }, svg);
    for (const b of bins) {
      const c = C.s("circle", { cx: x(b.pred), cy: y(b.obs), r: Math.max(3, Math.min(9, Math.sqrt(b.n) / 3)), class: `rel-dot ${cls}`, tabindex: 0, role: "img",
        "aria-label": `${cls === "model" ? "Model" : "Market"}: ${b.n.toLocaleString("en-GB")} forecasts between ${pct(b.lo)} and ${pct(b.hi)}, averaging ${pct(b.pred)}; ${pct(b.obs)} happened` }, svg);
      C.s("title", {}, c).textContent = `${cls === "model" ? "Model" : "Market"} · ${b.n.toLocaleString("en-GB")} forecasts · said ${pct(b.pred)} · happened ${pct(b.obs)}`;
    }
  };
  if (market?.length) line(market, "market");
  line(model, "model");
  host.replaceChildren(svg);
}

export async function renderData(main, rest = []) {
  const D = await json("data/provenance.json");
  const IDX = state.IDX;
  const S = D.seasons;
  const seasons = Object.keys(S).sort();
  const Cc = D.calibration;
  const rel = h("div.rel-host");
  requestAnimationFrame(() => reliabilityChart(rel, Cc.model, Cc.market));
  const cov = (v, of) => (v == null ? h("td.cov.na", "not collected")
    : v >= of ? h("td.cov.full", { title: `${v} of ${of}` }, "all")
    : v === 0 ? h("td.cov.none", "not available")
    : h("td.cov.part", `${v} of ${of}`));
  const csv = (name, rows) => {
    const text = rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const BT = IDX.model.backtest;
  main.replaceChildren(page(
    screenHead("07", "Data desk", "Where every number on this site comes from, what each one covers, whether the event records reconcile, and whether the forecasts mean what they say."),
    h("div.asof-block",
      h("div", h("small", "Data through"), h("b", D.data_through ? fullDate(D.data_through) : "–")),
      h("div", h("small", "Site built"), h("b", fullDate(D.built))),
      h("div", h("small", "Event checks"), h("b", `${D.checks.matches - D.checks.flagged} of ${D.checks.matches} reconcile`)),
      h("div", h("small", "Next game"), h("b", IDX.as_of?.next_round ? `Round ${IDX.as_of.next_round}, ${date(IDX.as_of.next_kickoff)}` : "–"))),
    h("section.block", sign("07.1", "Sources"),
      h("div.table-wrap", h("table.data-table",
        h("thead", h("tr", h("th", "Source"), h("th", "Used for"), h("th", "How"), h("th", "Last fetched"))),
        h("tbody", D.sources.map((x) => h("tr", h("th", { scope: "row" }, x.name), h("td", x.use), h("td", x.how), h("td", x.fetched ? date(x.fetched, true) : "hand-entered"))))))),
    h("section.block", sign("07.2", "What each number covers"),
      h("ol.scopes", D.scopes.map((x) => h("li", h("b", x.figure), h("span", x.what))))),
    h("section.block", sign("07.3", "Coverage by season"),
      h("div.table-wrap", h("table.data-table.num",
        h("thead", h("tr", h("th", "Season"), h("th", "Played"), h("th", "xG"), h("th", "Shot maps"), h("th", "Line-ups"), h("th", "Team stats"), h("th", "Player stats"), h("th", "Momentum"), h("th", "Touch maps"), h("th", "On this site"))),
        h("tbody", seasons.map((k) => { const v = S[k]; return h("tr", h("th", { scope: "row" }, k), h("td", v.finished), cov(v.xg, v.finished), cov(v.shots, v.finished), cov(v.lineups, v.finished), cov(v.team_stats, v.finished), cov(v.player_stats, v.finished),
          v.shown ? cov(v.momentum, v.finished) : h("td.cov.na", "no page"), v.shown ? cov(v.touch_maps, v.finished) : h("td.cov.na", "no page"), h("td", v.shown ? "Yes" : "History only")); })))),
      h("p.cov-key", h("span.cov.full", "all"), " every match · ", h("span.cov.part", "n of N"), " some matches · ", h("span.cov.none", "not available"), " the source has none · ", h("span.cov.na", "not collected / no page"), " not gathered for history seasons"),
      note("Momentum and touch maps are counted only for the seasons with match pages. Touch maps exist for most games from 2026/27; FotMob did not publish them for most of 2025/26, and pages say so where they are missing.")),
    h("section.block", sign("07.4", "Event checks"),
      h("p.lede", `Every finished match's events are reconciled before its page is built: goal events against the final score, each scorer on the pitch when he scored, each substitute coming on for a player who was on. ${D.checks.flagged ? `${D.checks.flagged} matches have ${D.checks.issues} unresolved issues; their pages carry a data-check warning.` : `All ${D.checks.matches.toLocaleString("en-GB")} matches reconcile.`} Substitutions are recorded without stoppage time, so a goal and a change in the same added-time minute cannot be put in order; those cases are treated as consistent rather than flagged.`),
      D.checks.examples.length ? h("ul.bullets", D.checks.examples.map((e) => h("li", `${e.match_id}: ${e.issues.join(" ")}`))) : null),
    h("section.block", sign("07.5", "Calibration: do the forecasts mean what they say?"),
      h("div.cal",
        h("div.card", h("h3.card-title", "Reliability", h("small", "every home, draw and away forecast, grouped by probability")), rel,
          h("div.key.rel-key", h("i.model"), "Model", h("i.market"), "Pinnacle closing odds", h("i.ideal"), "Perfect calibration"),
          note("A point on the diagonal means forecasts of that size came true that often. Point size shows how many forecasts fall in the group.")),
        h("div.cal-side",
          h("div.card", h("h3.card-title", "By season", h("small", "Brier score, lower is better")),
            h("table.mini", h("thead", h("tr", h("th", "Season"), h("th", "Games"), h("th", "Model"), h("th", "Market"), h("th", "Naive"))),
              h("tbody", Object.entries(Cc.seasons).map(([k, v]) => h("tr", h("td", seasonShort(k)), h("td", v.n), h("td", h("b", v.model_brier.toFixed(4))), h("td", v.market_brier?.toFixed(4) ?? "–"), h("td", v.naive_brier.toFixed(4))))))),
          h("div.card", h("h3.card-title", "By how sure the model was", h("small", "ranked probability score")),
            h("table.mini", h("thead", h("tr", h("th", "Favourite's chance"), h("th", "Games"), h("th", "Fav. won"), h("th", "Model"), h("th", "Market"))),
              h("tbody", Cc.bands.map((b) => h("tr", h("td", b.band), h("td", b.n), h("td", pct(b.fav_won)), h("td", h("b", b.model_rps.toFixed(3))), h("td", b.market_rps.toFixed(3))))))),
            note("Drift check: if the model's score worsened season on season against the market, the by-season table would show it.")))),
      h("div.dl-row",
        h("button.btn", { type: "button", onclick: () => csv("fulltime-calibration.csv", [["source", "bin_low", "bin_high", "mean_forecast", "observed_rate", "forecasts"],
          ...Cc.model.map((b) => ["model", b.lo, b.hi, b.pred, b.obs, b.n]), ...Cc.market.map((b) => ["market", b.lo, b.hi, b.pred, b.obs, b.n])]) }, "Download calibration CSV"),
        h("button.btn", { type: "button", onclick: () => csv("fulltime-backtest.csv", [["season", "matches", "model_rps", "market_rps", "naive_rps", "model_minus_market", "ci95", "model_brier", "market_brier", "naive_brier"],
          ...Object.entries(BT).map(([k, b]) => [k, b.n, b.model_rps, b.market_rps ?? "", b.naive_rps, b.vs_market ?? "", b.vs_market_ci ?? "", Cc.seasons[k]?.model_brier ?? "", Cc.seasons[k]?.market_brier ?? "", Cc.seasons[k]?.naive_brier ?? ""])]) }, "Download backtest CSV"),
        h("a.btn", { href: "#forecast" }, "Forecast terminal and live log", icon("arrow")))),
    h("section.block#glossary", sign("07.6", "Glossary"),
      h("dl.glossary", GLOSSARY.map(([t, d, dir]) => [h("dt", t), h("dd", h("span", d), h("small", dir))]))));
  if (rest[0]) requestAnimationFrame(() => document.getElementById(rest[0])?.scrollIntoView({ block: "start" }));
}
