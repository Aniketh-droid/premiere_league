// The match page: the flagship. Played matches get what decided it, the story, a minute-by-minute
// replay of the analytical state, and the autopsy (goals, what changed, the counterfactual,
// radar, touches). Upcoming matches get the forecast, team news, scorers and the context.
import { state, h, json, team, chip, crest, pairColours, inkOn, pct, num, signed, nb, date, fullDate, icon, sign, lowerThird, note, fairOdds, ball } from "./core.js";
import * as C from "./charts.js";
import { scrollToEl, scrollTop, moving } from "./motion.js";
import { liveFile, showable, liveView } from "./live.js";

const nth = (k) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th"}`;

let current = null;   // the open match's data, for the autopsy overlay

export async function renderMatch(main, page, sub) {
  const d = await json(`data/matches/${page}.json`);
  const m = d.match;
  if (d.timeline) {                       // running score on each goal, for labels and jumps
    let hg = 0, ag = 0;
    for (const g of [...d.timeline.goals].sort((a, b) => a.t - b.t)) { g.team_id === m.home ? hg++ : ag++; g.score ??= `${hg}-${ag}`; }
  }
  const [hc, ac] = pairColours(m.home, m.away);
  const M = { d, m, hc, ac, col: (id) => (id === m.home ? hc : ac), page };
  current = M;
  document.title = `${team(m.home).short} ${m.status === "finished" ? `${m.hg}–${m.ag}` : "v"} ${team(m.away).short} · Full Time`;
  const L = await liveFile(page);
  if (showable(L)) {                     // a match being played now (or a demo replay): the live view leads
    const rest = d.kind === "played" ? PLAYED : UPCOMING;
    main.replaceChildren(liveView(M, L), h("div.page.match-page",
      h("section.block.live-after", sign(null, d.kind === "played" ? "The full report" : "Before kick-off"),
        note(d.kind === "played" ? "The full analysis of this match, from the exported data." : "The forecast and context as they stood before kick-off. The full report appears once the match is exported after full time.")),
      rest.map(([, , fn]) => fn(M)).filter(Boolean)));
    return;
  }
  if (d.kind === "played") {
    main.replaceChildren(hero(M), matchNav(PLAYED), h("div.page.match-page", PLAYED.map(([, , fn]) => fn(M)).filter(Boolean)));
    if (sub === "autopsy") openAutopsy(M);
  } else {
    main.replaceChildren(hero(M), matchNav(UPCOMING), h("div.page.match-page", UPCOMING.map(([, , fn]) => fn(M)).filter(Boolean)));
  }
}

// ---------------------------------------------------------------- hero: the score bug at full size

function hero(M) {
  const { d, m, hc, ac } = M;
  const played = d.kind === "played";
  const goals = played ? d.timeline.goals : [];
  const scorers = (id) => h("ul.hero-goals", goals.filter((g) => g.team_id === id).map((g) =>
    h("li", `${g.player}${g.penalty ? " (pen)" : ""}${g.own_goal ? " (og)" : ""} ${g.label}`)));
  const pm = d.pre_match;
  const tab = played ? (pm && pm.p_actual < 0.25 ? "SHOCK" : "FULL TIME") : "NEXT · UK TIME";
  const slab = (id, c, side) => h(`a.bug-slab.${side}`, { href: `#club/${id}`, vars: { "--c": c, "--ink": inkOn(c) }, "aria-label": team(id).name }, crest(id, 112, "slab-crest"), h("span.slab-code", team(id).code));
  const core = played
    ? h("div.bug-core", h("span.hero-tab", { "data-tab": tab.toLowerCase().replace(/[^a-z]+/g, "-") }, tab), h("div.hero-score", h("b", m.hg), h("span.hero-dash", "–"), h("b", m.ag)))
    : h("div.bug-core", h("span.hero-tab", { "data-tab": "next" }, tab), h("div.hero-score.next", h("span.hero-when", date(m.date, true))));
  const facts = played
    ? [`Half-time ${m.ht[0]}–${m.ht[1]}`, m.xg?.[0] != null ? `xG ${num(m.xg[0], 2)} – ${num(m.xg[1], 2)}` : null, d.context?.attendance ? `${d.context.attendance.n.toLocaleString("en-GB")} crowd` : null]
    : [`Model: ${pct(d.prediction.home)} · ${pct(d.prediction.draw)} · ${pct(d.prediction.away)}`, `xG ${num(d.prediction.xg_home, 2)} – ${num(d.prediction.xg_away, 2)}`];
  return h("section.hero", { vars: { "--hc": hc, "--ac": ac } },
    h("div.hero-inner",
      h("nav.crumbs", { "aria-label": "Breadcrumb" },
        h("a", { href: "#/results" }, "Matches"), h("span", "›"), h("span", m.season), h("span", "›"), h("span", `Round ${m.round}`), h("span", "›"),
        h("span", { "aria-current": "page" }, `${team(m.home).short} ${played ? `${m.hg}–${m.ag}` : "v"} ${team(m.away).short}`)),
      h("div.hero-meta", h("span", `${fullDate(m.date)}${m.venue ? ` · ${m.venue}` : ""}`),
        played ? (d.checks?.length ? h("span.check.bad", { title: d.checks.join(" ") }, `Data check: ${d.checks.length} event ${d.checks.length === 1 ? "issue" : "issues"}`)
          : h("a.check.ok", { href: "#data", title: "Goals, scorers and substitutions reconcile with the score and line-ups" }, "Events checked")) : h("span.check.fc", "Forecast · made before kick-off")),
      h("div.hero-bug", slab(m.home, hc, "home"), core, slab(m.away, ac, "away")),
      h("div.hero-names",
        h("div.hero-name-col.home", h("span.hero-name", team(m.home).name), played ? scorers(m.home) : null),
        h("div.hero-name-col.away", h("span.hero-name", team(m.away).name), played ? scorers(m.away) : null)),
      h("p.hero-facts", facts.filter(Boolean).map((f) => h("span", f))),
      played && pm ? h("p.hero-summary", summaryLine(M)) : null,
      played && d.checks?.length ? h("p.hero-warn", `This match's event record doesn't fully reconcile: ${d.checks.join(" ")} Figures that depend on those events may be off.`) : null,
      played ? h("div.hero-actions",
        h("button.btn.primary.autopsy-btn", { type: "button", onclick: () => openAutopsy(M) }, icon("scalpel"), "Match autopsy"),
        h("a.btn", { href: "#s-replay", onclick: (e) => jump(e, "s-replay") }, icon("play"), "Replay the match")) : null));
}

function summaryLine(M) {
  const { d, m } = M;
  const pm = d.pre_match;
  const res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
  const winner = res === 0 ? m.home : res === 2 ? m.away : null;
  const def = [...(d.moments || [])].sort((a, b) => b.swing - a.swing)[0];
  const pre = winner ? `${team(winner).short} were given ${pct(pm[res === 0 ? "home" : "away"])} before kick-off` : `the draw was given ${pct(pm.draw)} before kick-off`;
  const xg = m.xg?.[0] != null ? `; on chances it was ${num(m.xg[0], 2)}–${num(m.xg[1], 2)}` : "";
  const turn = def ? `; the turning point was ${def.label}, ${def.player || def.kind}` : "";
  return `${winner ? `${team(winner).name} won` : "A draw"}: ${pre}${xg}${turn}.`;
}

function jump(e, id) {
  e.preventDefault();
  scrollToEl(document.getElementById(id));
}

function matchNav(list) {
  const nav = h("nav.match-nav", { "aria-label": "Match sections" },
    h("div.match-nav-inner", list.map(([id, label]) => h("a", { href: `#s-${id}`, onclick: (e) => jump(e, `s-${id}`), "data-id": id }, label)),
      h("button.mn-top", { type: "button", onclick: () => scrollTop(), "aria-label": "Back to the top of the match" }, icon("up"), "Top")));
  requestAnimationFrame(() => {
    const links = [...nav.querySelectorAll("a")];
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) links.forEach((a) => {
        const on = a.dataset.id === e.target.dataset.sec;
        a.toggleAttribute("aria-current", on);
        // keep the active tab in view by scrolling the strip itself: scrollIntoView here would cancel a smooth page jump
        if (on) { const strip = a.parentElement, l = a.offsetLeft - strip.offsetLeft, r = l + a.offsetWidth;
          if (l < strip.scrollLeft || r > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: l - 24, behavior: "smooth" }); }
      });
    }, { rootMargin: "-30% 0px -65% 0px" });
    document.querySelectorAll(".msec").forEach((s) => io.observe(s));
  });
  return nav;
}

const sec = (id, n, title, ...body) => h("section.msec", { id: `s-${id}`, "data-sec": id }, sign(null, title), ...body);

// ---------------------------------------------------------------- what decided the match

function decidedSec(M) {
  const { d, m } = M;
  const L = d.why?.learned, F = d.why?.factors;
  if (!L && !F) return null;
  const max = Math.max(0.5, ...(L?.bars || []).map((b) => b.goals));
  const gd = (v) => (Math.abs(v) < 0.25 ? "about level" : `${team(v > 0 ? m.home : m.away).short} by ${Math.abs(v).toFixed(1)}`);
  return sec("decided", "01", "What decided the match?",
    F ? h("p.verdict", F.verdict) : null,
    L?.bars?.length ? (() => {
      // the margin, built up step by step in the home side's terms: + is towards the home side, − towards the away side
      const steps = [{ label: "Home advantage", v: L.home_edge, text: `Playing at home is worth about ${L.home_edge.toFixed(2)} goals to ${team(m.home).short} on an average day.`, team_id: m.home }];
      for (const b2 of L.bars) steps.push({ label: b2.factor, v: (b2.team_id === m.home ? 1 : -1) * b2.goals, text: b2.text[0].toUpperCase() + b2.text.slice(1) + ".", team_id: b2.team_id });
      const rest = L.expected_gd - steps.reduce((x, st) => x + st.v, 0);
      if (Math.abs(rest) >= 0.005) steps.push({ label: "Everything else", v: rest, text: "The rest of the match statistics, together.", team_id: rest >= 0 ? m.home : m.away });
      let cum = 0;
      for (const st of steps) { st.from = cum; cum += st.v; st.to = cum; }
      const ends = [0, L.expected_gd, L.actual_gd, ...steps.map((st) => st.to)];
      const lo = Math.min(...ends) - 0.3, hi = Math.max(...ends) + 0.3;
      const X = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
      const W = (a1, b1) => `${(Math.abs(b1 - a1) / (hi - lo)) * 100}%`;
      const goalsWord = (v) => `${Math.abs(v).toFixed(2)} goal${Math.abs(v) >= 0.995 && Math.abs(v) < 1.005 ? "" : "s"}`;
      const who = (v) => team(v >= 0 ? m.home : m.away).short;
      const zero = h("i.wf-zero", { style: { left: X(0) } });
      const rows = steps.map((st) => h("li.wf-row",
        h("div.wf-label", h("b", st.label), h("span", chip(st.team_id, M.col(st.team_id)), `helped ${team(st.team_id).short}`)),
        h("div.wf-track", h("i.wf-bar", { style: { left: X(Math.min(st.from, st.to)), width: W(st.from, st.to) }, vars: { "--c": M.col(st.team_id) }, "data-dir": st.v >= 0 ? "r" : "l" }),
          h("i.wf-link", { style: { left: X(st.to) } })),
        h("b.wf-val", { vars: { "--c": M.col(st.team_id) } }, `${st.v >= 0 ? "+" : "−"}${Math.abs(st.v).toFixed(2)}`),
        h("p.wf-text", st.text)));
      const gap = L.actual_gd - L.expected_gd;
      const card = h("div.card.decided.wf", { vars: { "--zero": X(0) } },
        h("div.wf-axis", h("span", `← towards ${team(m.away).short}`), h("span.wf-unit", "goals of margin, step by step"), h("span", `towards ${team(m.home).short} →`)),
        h("ol.wf-rows", zero, rows,
          h("li.wf-row.wf-total",
            h("div.wf-label", h("b", "The stats say"), h("span", "what the numbers alone predict")),
            h("div.wf-track", h("i.wf-bar.total", { style: { left: X(Math.min(0, L.expected_gd)), width: W(0, L.expected_gd) }, "data-dir": L.expected_gd >= 0 ? "r" : "l" })),
            h("b.wf-val.total", Math.abs(L.expected_gd) < 0.25 ? "Level" : `${who(L.expected_gd)} +${Math.abs(L.expected_gd).toFixed(1)}`),
            h("p.wf-text", Math.abs(L.expected_gd) < 0.25 ? "On the numbers this was a draw." : `On the numbers alone, ${team(L.expected_gd >= 0 ? m.home : m.away).name} by ${goalsWord(L.expected_gd)}.`)),
          h("li.wf-row.wf-actual",
            h("div.wf-label", h("b", "It finished"), h("span", `${m.hg}–${m.ag}`)),
            h("div.wf-track",
              Math.abs(gap) >= 0.3 ? h("i.wf-gap", { style: { left: X(Math.min(L.expected_gd, L.actual_gd)), width: W(L.expected_gd, L.actual_gd) } }, h("span", `${Math.abs(gap).toFixed(1)} unexplained`)) : null,
              h("i.wf-final", { style: { left: X(L.actual_gd) } })),
            h("b.wf-val", L.actual_gd === 0 ? "Level" : `${who(L.actual_gd)} +${Math.abs(L.actual_gd)}`),
            h("p.wf-text", Math.abs(gap) < 0.3 ? "The result and the numbers agree." : `The ${Math.abs(gap).toFixed(1)}-goal gap is what the numbers can't explain: finishing streaks, deflections, keepers beyond the quality of the shots they faced.`))));
      if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const bars = card.querySelectorAll(".wf-bar"), vals = card.querySelectorAll(".wf-val, .wf-link, .wf-gap, .wf-final");
        window.gsap.set(bars, { scaleX: 0, transformOrigin: (i, el) => (el.dataset.dir === "l" ? "right" : "left") });
        window.gsap.set(vals, { opacity: 0 });
        new IntersectionObserver((es, o) => { if (!es[0].isIntersecting) return; o.disconnect();
          window.gsap.timeline().to(bars, { scaleX: 1, duration: 0.6, ease: "expo.out", stagger: 0.28 })
            .to(vals, { opacity: 1, duration: 0.3, stagger: 0.12 }, 0.2); }, { threshold: 0.3 }).observe(card);
      }
      return [card,       note(`A regression from the gap in every match statistic (goals left out) to the final margin, learned from the ${L.trained_on.replace(/^(\d+) matches, (\S+) to (\S+)$/, (_, n, a, b) => `${Number(n).toLocaleString("en-GB")} matches of ${a} to ${b}`)}, the seasons before this one. These factors go with winning; they don't prove cause.`)]; })() : null,
    F?.factors?.length ? h("ul.factor-list", F.factors.map((f) => h("li", icon("arrow"), h("span", f)))) : null);
}

// ---------------------------------------------------------------- match story

function probStrip(p, m, M, label) {
  return h("div.pstrip", { role: "img", "aria-label": `${label}: ${team(m.home).short} ${pct(p[0])}, draw ${pct(p[1])}, ${team(m.away).short} ${pct(p[2])}` },
    h("span.pstrip-label", label),
    h("span.pstrip-bar",
      h("i", { style: { flexGrow: p[0] }, vars: { "--c": M.hc, "--ink": inkOn(M.hc) } }, p[0] > 0.1 ? pct(p[0]) : ""),
      h("i.draw", { style: { flexGrow: p[1] } }, p[1] > 0.1 ? pct(p[1]) : ""),
      h("i", { style: { flexGrow: p[2] }, vars: { "--c": M.ac, "--ink": inkOn(M.ac) } }, p[2] > 0.1 ? pct(p[2]) : "")));
}

function storySec(M) {
  const { d, m } = M;
  const pm = d.pre_match;
  const res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
  const who = ["a home win", "a draw", "an away win"][res];
  const events = [
    ...d.timeline.goals.map((g) => ({ t: g.t, kind: "goal", node: lowerThird(g.label, `${g.player}${g.penalty ? " (pen)" : ""}${g.own_goal ? " (own goal)" : ""}`, `${nb(g.score || "")}${g.assist ? ` · assist ${g.assist}` : ""}`, { colour: M.col(g.team_id) }) })),
    ...d.timeline.cards.filter((c) => c.type !== "yellow").map((c) => ({ t: c.t, kind: "red", node: lowerThird(c.label, `${c.player} sent off`, team(c.team_id).name, { colour: "#ff3b4e" }) })),
    ...(d.why?.turning || []).filter((t) => !t.text.includes("no single trigger")).map((t) => ({ t: t.from, kind: "turn", node: h("p.turn", { vars: { "--c": M.col(t.team_id) } }, h("span.turn-mark"), t.text) })),
  ].sort((a, b) => a.t - b.t);
  const defining = [...(d.moments || [])].sort((a, b) => b.swing - a.swing)[0];
  return sec("story", "02", "Match story",
    h("div.story-grid",
      h("div.story-col",
        pm ? probStrip([pm.home, pm.draw, pm.away], m, M, "Before kick-off") : null,
        pm ? h("p.lede", `The forecast model, fitted on the ${pm.trained_on.toLocaleString("en-GB")} Premier League matches played between August 2021 and the day before this one, gave ${who} a ${pct(pm.p_actual)} chance and expected ${num(pm.xg_home)} goals to ${num(pm.xg_away)}. The exact ${m.hg}–${m.ag} was a 1-in-${Math.max(1, Math.round(1 / pm.score.p))} outcome.`) : null,
        d.xg_verdict ? probStrip([d.xg_verdict.home, d.xg_verdict.draw, d.xg_verdict.away], m, M, "On the chances") : null,
        d.xg_verdict ? h("p.lede", `Replay every shot of the match with its xG as the chance of scoring, and ${team(m.home).short} win ${pct(d.xg_verdict.home)}, ${team(m.away).short} ${pct(d.xg_verdict.away)}, the draw ${pct(d.xg_verdict.draw)}`
          + (d.xg_verdict.xpts ? `: the chances were worth ${d.xg_verdict.xpts[0].toFixed(1)} points to ${d.xg_verdict.xpts[1].toFixed(1)}` : "")
          + (d.xg_verdict.p_score ? `. The ${m.hg}–${m.ag} came up ${pct(d.xg_verdict.p_score)} of the time; the chances' likeliest score was ${d.xg_verdict.top[0].h}–${d.xg_verdict.top[0].a}.` : ".")) : null,
        defining ? h("div.defining", { vars: { "--c": M.col(defining.team_id), "--ink": inkOn(M.col(defining.team_id)) } },
          h("div.defining-tab", h("small", "Defining moment"), h("b", defining.label)),
          h("p", `${defining.kind}: ${defining.player || ""}${defining.score ? `, ${nb(defining.score)}` : ""}. ${team(defining.team_id).short}'s chance of winning went from ${pct(defining.wp_before[defining.team_id === m.home ? 0 : 2])} to ${pct(defining.wp_after[defining.team_id === m.home ? 0 : 2])}.`)) : null,
        (d.insights || []).map((x) => h("div.insight", h("b.insight-fig", { vars: { "--c": x.team_id ? M.col(x.team_id) : "var(--signal)" } }, x.figure), h("div", h("h3", x.title), h("p", x.text))))),
      h("ol.story-feed", events.map((e) => h(`li.ev.${e.kind}`, e.node)))));
}

// ---------------------------------------------------------------- match replay

function replaySec(M) {
  const { d, m } = M;
  const wp = d.win_prob || [];
  const shots = d.deep?.shots || [];
  const mo = d.deep?.momentum || [];
  if (!wp.length) return sec("replay", "03", "Match replay", note("No minute-by-minute data for this match."));
  const end = Math.max(90, wp.length - 1);
  const goals = d.timeline.goals, cards = d.timeline.cards, subs = d.timeline.subs;
  const events = [...goals.map((g) => ({ ...g, kind: "goal" })), ...cards.map((c) => ({ ...c, kind: c.type === "yellow" ? "yellow" : "red" })), ...subs.map((s) => ({ ...s, kind: "sub" }))].sort((a, b) => a.t - b.t);
  const why = d.why?.goals || [];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nm = [team(m.home).short, team(m.away).short];
  const evText = (e) => e.kind === "goal" ? `${e.player}${e.penalty ? " (pen)" : ""}${e.own_goal ? " (og)" : ""}${e.assist ? `, assisted by ${e.assist}` : ""}`
    : e.kind === "sub" ? `${e.in} on for ${e.out}` : `${e.player}`;
  const evTab = (e) => (e.kind === "goal" ? "Goal" : e.kind === "sub" ? "Substitution" : e.kind === "red" ? "Red card" : "Yellow card");

  // ------------------------------------------------ the stage: pitch on the left, the state of the game on the right
  const shotHost = h("div.shotmap"), pitchWrap = h("div.rp-pitch", shotHost);
  const caption = h("div.rp-caption", { "aria-live": "polite" });
  const pop = h("div.shot-pop", { hidden: true });
  pitchWrap.append(caption, pop);
  const clock = h("b.rp-clock", "Full time");
  const scoreEl = h("div.rp-bug");
  const winBar = h("div.rp-win", { role: "img" });
  const statEl = h("ol.rp-stats");
  const topEl = h("p.rp-ontop");
  const lastEl = h("div.rp-last");
  const side = h("div.rp-side", h("div.rp-clockrow", clock, scoreEl), h("div.rp-block", h("small.rp-k", "Chance of winning, now"), winBar),
    h("div.rp-block", h("small.rp-k", "So far"), statEl), topEl, h("div.rp-block", h("small.rp-k", "Latest"), lastEl));

  // ------------------------------------------------ controls
  const range = h("input.rp-range", { type: "range", min: 0, max: end, step: "any", value: end, "aria-label": "Match minute" });
  const playBtn = h("button.rp-play", { type: "button", "aria-label": "Play the replay" }, icon("play"));
  let speed = 1;
  const speedSeg = h("div.seg.sm.rp-speed", { role: "group", "aria-label": "Speed" }, [1, 2, 4].map((v) => h("button", { type: "button", "aria-pressed": v === 1, onclick: (e) => {
    speed = v; for (const b of e.currentTarget.parentElement.children) b.setAttribute("aria-pressed", b === e.currentTarget); } }, `${v}×`)));
  const markers = h("div.rp-markers", events.map((e) => h(`button.rp-mark.${e.kind}`, { type: "button", style: { left: `${(e.t / end) * 100}%` }, vars: { "--c": M.col(e.team_id) },
    title: `${e.label} ${evTab(e)}: ${evText(e)}`, "aria-label": `Jump to ${e.label}, ${evTab(e).toLowerCase()}: ${evText(e)}`, onclick: () => { pause(); seek(Math.max(0, e.t - 1)); } },
    e.kind === "goal" ? ball("rp-mark-ball") : null)));

  // ------------------------------------------------ one chart at a time, all on the same clock
  const wpHost = h("div.chart.wp"), xgHost = h("div.chart.xg"), moHost = h("div.chart.mo"), xiHost = h("div.xi-pitch");
  let xiMin = end;
  const xiRead = h("p.xi-read", "Point at or tap a player for his match so far.");
  const allEv = h("ol.rp-all", events.map((e) => h(`li.${e.kind}`, { vars: { "--c": M.col(e.team_id) }, "data-t": e.t },
    h("button", { type: "button", onclick: () => { pause(); seek(e.t); } }, h("b", e.label), h("span.ev-tab", evTab(e)), h("span", evText(e)), e.kind === "goal" ? h("strong", e.score) : null))));
  const TABS = [["wp", "Chance of winning", h("div", h("p.rp-tabnote", `${nm[0]} from the top, ${nm[1]} from the bottom; the band between is the draw.`), wpHost)],
    ["xg", "Expected goals", h("div", h("p.rp-tabnote", "Every shot's xG, added up as the game goes; dots mark goals."), xgHost)],
    ["mo", "Pressure", h("div", h("p.rp-tabnote", "FotMob's momentum: who was pushing, minute by minute."), mo.length ? moHost : note("No pressure data for this match."))],
    ["xi", "Line-ups", h("div", h("p.rp-tabnote", "Where each player lined up; ringed players came off the bench. Point at or tap a player."), xiHost, xiRead)],
    ["ev", "Every event", allEv]];
  let tab = "wp";
  const tabBar = h("div.rp-tabs", { role: "tablist" }, TABS.map(([k, l]) => h("button.rp-tab", { type: "button", role: "tab", "aria-selected": k === tab, "data-k": k, onclick: () => showTab(k) }, l)));
  const tabBody = h("div.rp-tabbody", TABS.map(([k, , el]) => h("div.rp-pane", { "data-k": k, hidden: k !== tab }, el)));
  function showTab(k) {
    tab = k;
    for (const b of tabBar.children) b.setAttribute("aria-selected", b.dataset.k === k);
    for (const p of tabBody.children) p.hidden = p.dataset.k !== k;
  }

  // ------------------------------------------------ a player on the line-up map: his match up to this minute
  function sayXI(p, id) {
    const w = xiMin, mine = (x) => x.player === p.name;
    const sh = shots.filter((x) => mine(x) && x.t <= w), gl = goals.filter((g) => mine(g) && g.t <= w).length;
    const on = subs.find((x) => x.in === p.name), off = subs.find((x) => x.out === p.name);
    xiRead.replaceChildren(chip(id, M.col(id)), h("b", ` ${p.name}`), p.pos ? ` · ${{ G: "keeper", D: "defender", M: "midfielder", F: "forward" }[p.pos] || p.pos}` : "",
      ` · by ${w}': ${gl ? `${gl} goal${gl > 1 ? "s" : ""}, ` : ""}${sh.length} shot${sh.length === 1 ? "" : "s"} (${sh.reduce((a, x) => a + (x.xg || 0), 0).toFixed(2)} xG)`,
      on ? ` · on at ${on.label}` : "", off && off.t <= w ? ` · off at ${off.label}` : "",
      p.rating ? h("span.xi-rt", ` · match rating ${p.rating.toFixed(1)}`) : "");
  }

  // ------------------------------------------------ state
  let charts = {}, t = end, lastWhole = -1, lastEvT = end;
  const starters = (id) => d.players.filter((p) => p.team_id === id && !p.sub);
  const xiAt = (id, tt) => {
    const ps = starters(id).map((p) => ({ ...p }));
    for (const s of subs.filter((x) => x.team_id === id && x.t <= tt)) {
      const k = ps.findIndex((p) => p.name === s.out);
      if (k >= 0) { const inn = d.players.find((p) => p.name === s.in); ps[k] = { ...(inn || { name: s.in }), pos: ps[k].pos, x: ps[k].x, y: ps[k].y, changed: true }; }
    }
    return ps;
  };
  const momentAt = (tt) => { const near = mo.filter(([mm]) => mm <= tt && mm > tt - 6); return near.length ? near.reduce((a, [, v]) => a + v, 0) / near.length : 0; };
  const stat = (label, a, b, fmt = (v) => v) => {
    const tot = a + b || 1;
    return h("li", h("b", fmt(a)), h("span", h("small", label), h("span.rs-bar", h("i", { style: { width: `${(a / tot) * 100}%` }, vars: { "--c": M.hc } }), h("i", { style: { width: `${(b / tot) * 100}%` }, vars: { "--c": M.ac } }))), h("b", fmt(b)));
  };
  function drawWhole(w) {
    const hg = goals.filter((g) => g.team_id === m.home && g.t <= w).length, ag = goals.filter((g) => g.team_id === m.away && g.t <= w).length;
    scoreEl.replaceChildren(h("span.rp-code", { vars: { "--c": M.hc, "--ink": inkOn(M.hc) } }, team(m.home).code), h("b.rp-score", `${hg}–${ag}`), h("span.rp-code", { vars: { "--c": M.ac, "--ink": inkOn(M.ac) } }, team(m.away).code));
    const x = charts.xg?.at(w) || [0, 0];
    const sh = (id, f = () => true) => shots.filter((s) => s.team_id === id && s.t <= w && f(s)).length;
    statEl.replaceChildren(stat("xG", x[0], x[1], (v) => v.toFixed(2)), stat("Shots", sh(m.home), sh(m.away)),
      stat("On target", sh(m.home, (s) => s.on_target || s.outcome === "Goal"), sh(m.away, (s) => s.on_target || s.outcome === "Goal")));
    const v = momentAt(w);
    topEl.replaceChildren(...(Math.abs(v) < 12 ? [h("i.rp-dot")," Even: neither side on top"] : [h("i.rp-dot", { vars: { "--c": v > 0 ? M.hc : M.ac } }), ` ${v > 0 ? nm[0] : nm[1]} pushing`, h("small", ` · pressure ${Math.round(Math.abs(v))}`)]));
    const prev = events.filter((e) => e.t <= w).pop();
    lastEl.replaceChildren(prev ? h("div.rp-ev-card", { vars: { "--c": M.col(prev.team_id) } }, h("span.rp-ev-tab", `${prev.label} ${evTab(prev)}`), h("span", evText(prev))) : h("span.rp-none", "Kick-off. Nothing has happened yet."));
    for (const li of allEv.children) li.classList.toggle("past", +li.dataset.t <= w);
    if (subs.some((s) => (s.t <= w) !== (s.t <= lastWhole)) || lastWhole < 0) C.lineups(xiHost, [
      { formation: d.formations?.[m.home]?.formation, players: xiAt(m.home, w), colour: M.hc, onPick: (p) => sayXI(p, m.home) },
      { formation: d.formations?.[m.away]?.formation, players: xiAt(m.away, w), colour: M.ac, onPick: (p) => sayXI(p, m.away) }], `Line-ups at ${w} minutes`);
    xiMin = w;
    lastWhole = w;
  }
  function update(tt, animate = false) {
    tt = Math.max(0, Math.min(end, tt));
    const w = Math.floor(tt);
    range.value = tt;
    range.style.setProperty("--rot", `${tt * 14}deg`);
    range.style.setProperty("--fill", `${(tt / end) * 100}%`);
    clock.textContent = tt >= end - 0.01 ? "Full time" : tt < 0.5 ? "Kick-off" : w > 90 ? `90+${w - 90}'` : w === 45 ? "HT" : `${w}'`;
    const p = wp[Math.min(w, wp.length - 1)];
    winBar.setAttribute("aria-label", `${nm[0]} ${pct(p[0])}, draw ${pct(p[1])}, ${nm[1]} ${pct(p[2])}`);
    if (!winBar.children.length) winBar.append(...[["h", M.hc], ["d", null], ["a", M.ac]].map(([k, c]) => h(`span.rw-${k}`, c ? { vars: { "--c": c, "--ink": inkOn(c) } } : {}, h("b"), h("small", k === "h" ? team(m.home).code : k === "a" ? team(m.away).code : "draw"))));
    [...winBar.children].forEach((el, i) => { el.style.flexGrow = Math.max(p[i], 0.001); el.querySelector("b").textContent = p[i] >= 0.06 ? pct(p[i]) : ""; });
    charts.wp?.cursor(tt); charts.xg?.cursor(tt); charts.mo?.cursor(tt); charts.shots?.cursor(w, animate);
    if (w !== lastWhole) drawWhole(w);
  }

  // ------------------------------------------------ captions: each event holds long enough to read
  let capTimer = null;
  function captionFor(e) {
    const goal = e.kind === "goal";
    caption.replaceChildren(h(`div.rp-cap.${e.kind}`, { vars: { "--c": M.col(e.team_id), "--ink": inkOn(M.col(e.team_id)) } },
      h("span.rp-cap-tab", goal ? "GOAL" : evTab(e)), h("span.rp-cap-body", h("b", `${e.label} ${goal ? e.score : ""}`), h("span", evText(e)))));
    caption.classList.add("on");
    if (window.gsap && !reduce) window.gsap.fromTo(caption.firstChild, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.5, ease: "expo.out" });
    clearTimeout(capTimer);
    capTimer = setTimeout(() => caption.classList.remove("on"), goal ? 4200 : 3200);
    if (goal && !reduce) {
      const f = h("div.rp-goalflash", { vars: { "--c": M.col(e.team_id), "--ink": inkOn(M.col(e.team_id)) } }, h("b", "GOAL"), h("span", `${e.player} · ${e.score}`));
      pitchWrap.append(f);
      window.gsap?.timeline({ onComplete: () => f.remove() })
        .fromTo(f, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.4, ease: "expo.out" })
        .to(f, { clipPath: "inset(0 0 0 100%)", duration: 0.45, ease: "expo.in" }, 1.6) ?? setTimeout(() => f.remove(), 2000);
      scoreEl.animate?.([{ transform: "scale(1.12)" }, { transform: "none" }], { duration: 500, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }

  // ------------------------------------------------ the clock: smooth, slows for events, holds on goals
  const SECONDS_PER_MINUTE = 0.42;
  let raf = 0, last = 0, hold = 0, slowUntil = 0, playing = false;
  function frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;   // a frame stamped before play was pressed must not run the clock backwards
    if (hold > 0) hold -= dt;
    else {
      const slow = now < slowUntil ? 0.3 : 1;
      const prev = t;
      t = Math.min(end, t + (dt / SECONDS_PER_MINUTE) * speed * slow);
      for (const e of events) if (e.t > prev && e.t <= t) {
        captionFor(e);
        if (e.kind === "goal") { hold = 2.2; t = e.t; } else slowUntil = now + 1400;
      }
    }
    update(t, true);
    if (t >= end) return pause();
    raf = requestAnimationFrame(frame);
  }
  function play() {
    if (t >= end - 0.01) { t = 0; lastWhole = -1; caption.classList.remove("on"); }
    playing = true; last = performance.now();
    playBtn.replaceChildren(icon("pause")); playBtn.setAttribute("aria-label", "Pause the replay");
    if (reduce) { const step = () => { if (!playing) return; t = Math.min(end, Math.floor(t) + 5); update(t); const e = events.filter((x) => x.t <= t).pop(); if (e) captionFor(e); if (t >= end) pause(); else raf = setTimeout(step, 900); }; step(); return; }
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf); clearTimeout(raf);
    playBtn.replaceChildren(icon("play")); playBtn.setAttribute("aria-label", "Play the replay");
  }
  function seek(tt) { t = Math.max(0, Math.min(end, tt)); update(t); }
  playBtn.addEventListener("click", () => (playing ? pause() : play()));
  range.addEventListener("input", () => { pause(); seek(+range.value); });

  // ------------------------------------------------ the shot card: opens beside the shot
  const OUTCOME_W = { Goal: "Goal", AttemptSaved: "Saved", Miss: "Missed", Post: "Hit the woodwork", Blocked: "Blocked" };
  function openShot(sh, el) {
    const r = el.getBoundingClientRect(), box = pitchWrap.getBoundingClientRect();
    const g = sh.outcome === "Goal" ? why.find((w) => w.t === sh.t && w.team_id === sh.team_id) : null;
    const mouth = h("div.mouth.pop-mouth");
    pop.replaceChildren(
      h("button.pop-x", { type: "button", "aria-label": "Close", onclick: () => { pop.hidden = true; } }, icon("close")),
      h("div.pop-head", chip(sh.team_id, M.col(sh.team_id)), h("b", sh.player || "Unknown player"), h("span", sh.label)),
      h("p.pop-out", h("b", OUTCOME_W[sh.outcome] || (sh.outcome || "Shot")), sh.blocked && sh.outcome !== "Blocked" ? " · blocked" : ""),
      h("dl.pop-dl", h("dt", "Chance (xG)"), h("dd", `${sh.xg.toFixed(2)}`, h("small", ` · scored about ${Math.max(1, Math.round(+sh.xg.toFixed(2) * 100))} times in 100`)),
        h("dt", "Situation"), h("dd", (sh.situation || "").replace(/([a-z])([A-Z])/g, "$1 $2") || "–"),
        h("dt", "On target"), h("dd", sh.on_target || sh.outcome === "Goal" ? "Yes" : "No")),
      g && g.gy != null ? [mouth, h("small.pop-note", "Where it went in")] : null);
    pop.hidden = false;
    const left = Math.min(box.width - 270, Math.max(8, r.left - box.left + r.width / 2 + 14));
    const top = Math.min(box.height - pop.offsetHeight - 8, Math.max(8, r.top - box.top - 20));
    Object.assign(pop.style, { left: `${left - (r.left - box.left > box.width * 0.6 ? 290 : 0)}px`, top: `${top}px` });
    if (g && g.gy != null) C.goalMouth(mouth, g.gy, g.gz, M.col(sh.team_id), { animate: !reduce });
  }
  pitchWrap.addEventListener("click", (e) => { if (!e.target.closest(".shot, .shot-pop")) pop.hidden = true; });

  requestAnimationFrame(() => {
    const evMarks = events.filter((e) => e.kind === "goal" || e.kind === "red").map((e) => ({ t: e.t, kind: e.kind, label: e.label, score: e.score }));
    charts.wp = C.winProb(wpHost, wp, { hc: M.hc, ac: M.ac, end, events: evMarks, names: nm });
    charts.xg = C.xgRace(xgHost, shots, { home: m.home, hc: M.hc, ac: M.ac, end, names: [team(m.home).code, team(m.away).code] });
    if (mo.length) charts.mo = C.momentum(moHost, mo, { hc: M.hc, ac: M.ac, end, names: nm });
    charts.shots = C.shotMap(shotHost, shots, { home: m.home, hc: M.hc, ac: M.ac, codeOf: (id) => team(id).code, cine: true,
      onPick: (sh, text, el, how) => { if (how === "click") openShot(sh, el); } });
    update(end);
  });

  const legend = h("div.shot-legend", { "aria-label": "How to read the shots" },
    h("span", { html: '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>' }, "On target"),
    h("span", { html: '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' }, "Off target or blocked"),
    h("span", { html: '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="4" fill="currentColor"/><circle cx="8" cy="8" r="6.5" fill="none" stroke="#ffd21f" stroke-width="1.6"/></svg>' }, "Goal, with its path to goal"),
    h("span.sl-size", h("i.s1"), h("i.s2"), h("i.s3"), "Bigger = better chance (xG 0.05 · 0.2 · 0.5)"),
    h("span.sl-tip", "Click a shot for its details"));

  return sec("replay", "03", "Match replay",
    h("p.sec-lede", "Press play and watch it unfold: shots land on the pitch as they happen, events hold on screen long enough to read, goals stop the clock. Change the speed, or jump to any moment on the timeline."),
    h("div.replay2",
      h("div.rp-bar", playBtn, speedSeg,
        h("div.rp-track", range, markers, h("div.rp-scale", ["0'", "15'", "30'", "HT", "60'", "75'", "90'"].map((l, i) => h("span", { style: { left: `${(i * 15 / end) * 100}%` } }, l))))),
      h("div.rp-stage2", h("div.rp-pitchcol", pitchWrap, legend), side),
      h("div.rp-charts", tabBar, tabBody)));
}

// ---------------------------------------------------------------- the numbers

function numbersSec(M) {
  const { d, m } = M;
  const R = d.stats.filter((st) => st.home_pct != null && st.away_pct != null);
  const radarHost = h("div.num-radar"), say = h("p.num-say");
  const lit = (k) => {
    radarHost.querySelectorAll("[data-axis]").forEach((el) => el.classList.toggle("lit", el.dataset.axis === k));
    radarHost.classList.toggle("lighting", !!k);
    cards.querySelectorAll(".stat").forEach((el) => el.classList.toggle("lit", el.dataset.k === k));
    const st = R.find((x) => x.key === k);
    say.replaceChildren(...(st ? [h("b", st.label), ` · ${team(m.home).short} ${nth(st.home_pct)} percentile, ${team(m.away).short} ${nth(st.away_pct)}. `, st.meaning || ""]
      : ["Each point is how this match ranks among every team performance in the league: the further out, the more of it. Point at an axis or a number."]));
  };
  if (R.length >= 3) requestAnimationFrame(() => {
    C.radar(radarHost, R.map((st) => ({ key: st.key, label: st.label.replace(" (xG)", "") })),
      [{ label: team(m.home).short, colour: M.hc, values: R.map((st) => st.home_pct) }, { label: team(m.away).short, colour: M.ac, values: R.map((st) => st.away_pct) }], { size: 320, morph: true });
    radarHost.querySelectorAll("text[data-axis]").forEach((el) => { el.addEventListener("pointerenter", () => lit(el.dataset.axis)); el.addEventListener("pointerleave", () => lit(null)); });
    lit(null);
  });
  const cards = h("div.stat-cards", d.stats.map((st) => {
      const tot = (Math.abs(st.home) + Math.abs(st.away)) || 1;
      const fmt = (v) => (st.key.includes("pct") ? `${Math.round(v)}%` : Number.isInteger(v) ? v : v.toFixed(2));
      const better = st.better === "home" ? 0 : st.better === "away" ? 1 : -1;
      return h("div.stat", { "data-k": st.key, onpointerenter: () => lit(st.key), onpointerleave: () => lit(null) },
        h("div.stat-row",
          h(`b.stat-v${better === 0 ? ".lead" : ""}`, fmt(st.home)),
          h("span.stat-label", st.label),
          h(`b.stat-v${better === 1 ? ".lead" : ""}`, fmt(st.away))),
        h("div.stat-bar", h("i", { style: { flexGrow: Math.abs(st.home) / tot }, vars: { "--c": M.hc } }), h("i", { style: { flexGrow: Math.abs(st.away) / tot }, vars: { "--c": M.ac } })),
        st.meaning ? h("p.stat-meaning", st.meaning) : null);
    }));
  return sec("numbers", "04", "The numbers",
    R.length >= 3 ? h("div.num-top", h("div.card.num-shape", h("h3.card-title", "The match in one shape", h("small", "percentile against every league performance")),
      h("div.num-key", h("span", h("i", { vars: { "--c": M.hc } }), team(m.home).short), h("span", h("i", { vars: { "--c": M.ac } }), team(m.away).short)), radarHost, say)) : null,
    cards,
    h("p.note", "Percentiles in each read compare with every team performance in the 2025/26 and 2026/27 seasons. Big chances are FotMob's own judgement, not an xG cut-off; ", h("a", { href: "#data/glossary" }, "every metric is defined on the data desk"), "."));
}

// ---------------------------------------------------------------- players

function playersSec(M) {
  const { d, m } = M;
  if (!d.players?.some((p) => p.rating)) return null;
  const toneFill = (r) => (r >= 8 ? "#2fd27a" : r >= 7 ? "#a6e8c2" : r >= 6 ? "#c9d3ee" : "#ff5a67");
  const host = h("div.rate-pitch");
  const read = h("p.rate-read", "Point at a player for his match in numbers.");
  const line = (p) => [p.goals ? `${p.goals} goal${p.goals > 1 ? "s" : ""}` : null, p.assists ? `${p.assists} assist${p.assists > 1 ? "s" : ""}` : null,
    p.xg ? `${p.xg.toFixed(2)} xG` : null, p.xa ? `${p.xa.toFixed(2)} xA` : null, `${p.minutes}'`].filter(Boolean).join(" · ");
  const say = (p) => read.replaceChildren(...(p ? [chip(p.team_id, M.col(p.team_id)), h("b", ` ${p.name} ${p.rating.toFixed(1)}`), ` · ${line(p)}`,
    p.delta != null ? ` · ${p.delta >= 0 ? "+" : ""}${p.delta.toFixed(1)} on his ${p.avg_rating?.toFixed(1)} average` : ""] : ["Point at a player for his match in numbers."]));
  // no line-up slots in this file (an older export): place each XI by its formation lines instead
  for (const id of [m.home, m.away]) {
    const xi = d.players.filter((p) => p.team_id === id && !p.sub && p.rating);
    if (!xi.length || xi.every((p) => p.x != null)) continue;
    const order = { G: 0, D: 1, M: 2, F: 3 };
    const ps = [...xi].sort((a, b) => (order[a.pos] ?? 2) - (order[b.pos] ?? 2));
    const lines = (d.formations?.[id]?.formation || "4-4-2").split("-").map(Number);
    const rows = [[ps.shift()]]; let k = 0;
    for (const n of lines) { rows.push(ps.slice(k, k + n)); k += n; }
    if (k < ps.length) rows[rows.length - 1].push(...ps.slice(k));
    rows.forEach((row, j) => row.forEach((p, q) => { if (p) { p.x = 0.08 + (j / Math.max(1, rows.length - 1)) * 0.8; p.y = (q + 1) / (row.length + 1); } }));
  }
  const svg = C.pitch(host, `Ratings on the pitch: ${team(m.home).name} and ${team(m.away).name}`, { stripes: true });
  svg.classList.add("rate-svg");
  const layer = C.s("g", { class: "rate-layer" }, svg);
  for (const p of d.players.filter((q) => !q.sub && q.rating && q.x != null)) {
    const home = p.team_id === m.home;
    const X = home ? 3 + p.x * 47 : 102 - p.x * 47, Y = home ? 4 + p.y * 60 : 64 - p.y * 60;
    const g = C.s("g", { class: "rp-node", transform: `translate(${X.toFixed(1)} ${Y.toFixed(1)})`, tabindex: 0, role: "img", "aria-label": `${p.name} ${p.rating.toFixed(1)}, ${line(p)}` }, layer);
    C.s("circle", { r: 2.1, class: "rp-shirt", fill: M.col(p.team_id) }, g);
    // the rating sits on the shirt; a small arrow on its corner says how it compares with his usual
    C.s("rect", { x: -2.9, y: -1.35, width: 5.8, height: 2.7, rx: 0.5, fill: toneFill(p.rating), class: "rp-badge" }, g);
    const rt = C.s("text", { y: 0.1, class: "rp-rating", "text-anchor": "middle", "dominant-baseline": "middle" }, g); rt.textContent = p.rating.toFixed(1);
    if (p.delta != null && Math.abs(p.delta) >= 0.5) C.s("path", { d: p.delta > 0 ? "M2.4 -1.6 l1 -1.6 l1 1.6z" : "M2.4 -3.2 l1 1.6 l1 -1.6z", class: p.delta > 0 ? "rp-up" : "rp-down" }, g);
    const nm = C.s("text", { y: 4.4, class: "rp-name", "text-anchor": "middle" }, g); nm.textContent = C.shortName(p.name);
    for (let i = 0; i < (p.goals || 0); i++) C.s("circle", { cx: -2.4 - i * 1.6, cy: -2.6, r: 0.7, class: "rp-goal" }, g);
    if (p.assists) { const at = C.s("text", { x: -3.6, y: 0.7, class: "rp-assist", "text-anchor": "middle" }, g); at.textContent = "A"; }
    g.addEventListener("pointerenter", () => say(p)); g.addEventListener("focus", () => say(p));
    g.addEventListener("pointerleave", () => say(null)); g.addEventListener("blur", () => say(null));
  }
  const bench = (id) => {
    const subs = d.players.filter((p) => p.team_id === id && p.sub && p.rating);
    const subT = Object.fromEntries((d.timeline?.subs || []).filter((x) => x.team_id === id).map((x) => [x.in, x.t]));
    return h("div.bench", h("span.bench-label", chip(id, M.col(id)), "Bench"),
      subs.length ? subs.map((p) => h("span.bench-p", { tabindex: 0, onpointerenter: () => say(p), onfocus: () => say(p), onpointerleave: () => say(null) },
        h("b.bench-r", { style: { background: toneFill(p.rating) } }, p.rating.toFixed(1)), h("span", C.shortName(p.name)), subT[p.name] != null ? h("small", `${subT[p.name]}'`) : null))
        : h("small.bench-none", "No substitute rated"));
  };
  const rated = [...d.players].filter((p) => p.rating).sort((a, b) => b.rating - a.rating), best = rated[0];
  const avg = (id) => { const x = rated.filter((p) => p.team_id === id && !p.sub); return x.length ? x.reduce((a, p) => a + p.rating, 0) / x.length : null; };
  const depth = h("div.rate-depth",
    h("div.card.rate-how", h("h3.card-title", "How a match rating is made"),
      h("ol.how-steps",
        h("li", h("b", "Everyone starts at 6.0"), "FotMob's rating begins each player at 6.0 and moves it with what he does, action by action."),
        h("li", h("b", "Up"), "Goals and assists, chances made, shots on target, accurate passes into dangerous areas, duels and tackles won, interceptions, saves."),
        h("li", h("b", "Down"), "Errors leading to shots or goals, losing the ball, missed big chances, fouls and cards, goals conceded while on the pitch."),
        h("li", h("b", "How to read it"), "Around 6.5 is an ordinary game, 7 a good one, 8 and above a match-winning one. A substitute's rating covers only his minutes, so short cameos swing more."))),
    h("div.card.rate-top", h("h3.card-title", "Best on the pitch", h("small", `team average: ${team(m.home).short} ${avg(m.home)?.toFixed(2) ?? "–"} · ${team(m.away).short} ${avg(m.away)?.toFixed(2) ?? "–"}`)),
      h("ol.rate-list", rated.slice(0, 5).map((p) => h("li", { vars: { "--c": M.col(p.team_id) } },
        h("b.rate-v", { style: { background: toneFill(p.rating) } }, p.rating.toFixed(1)),
        h("span", h("b", p.name), h("small", line(p))),
        p.delta != null ? h(`small.rate-d.${p.delta >= 0 ? "up" : "down"}`, `${p.delta >= 0 ? "+" : "−"}${Math.abs(p.delta).toFixed(1)} on his usual`) : null)))));
  return sec("players", "05", "Players",
    (d.player_notes || []).length ? h("div.notes", d.player_notes.map((n) => lowerThird(n.title, n.text, null, { colour: n.team_id ? M.col(n.team_id) : null }))) : null,
    h("div.card.rate-card",
      h("div.rate-head", h("h3.card-title", "Ratings on the pitch", h("small", `${team(m.home).short} attack left to right, ${team(m.away).short} right to left`)),
        h("div.rate-key", ["8+", "7–8", "6–7", "under 6"].map((l, i) => h("span", h("i", { style: { background: ["#2fd27a", "#a6e8c2", "#c9d3ee", "#ff5a67"][i] } }), l)),
          h("span", h("i.k-up"), "well above his usual"), h("span", h("i.k-goal"), "goal"), h("span", h("b", "A"), "assist"))),
      host, read, h("div.benches", bench(m.home), bench(m.away))),
    depth,
    note(`FotMob match ratings. Each player sits where FotMob's line-up drew him. Arrows mark a rating at least half a point above or below his own average before this match.${best ? ` Best on the pitch: ${best.name}, ${best.rating.toFixed(1)}.` : ""}`));
}

// ---------------------------------------------------------------- managers

function managersSec(M) {
  const { d, m } = M;
  const side = (id) => {
    const g = d.managers?.[id];
    if (!g) return null;
    return h("div.card.mgr",
      h("h3.card-title", chip(id, M.col(id)), g.coach?.name || "Manager"),
      h("div.mgr-facts",
        h("div", h("small", "First change"), h("b", g.first_change != null ? `${g.first_change}'` : "none")),
        h("div", h("small", "His usual"), h("b", g.coach_avg_first_change != null ? `${g.coach_avg_first_change}'` : "–")),
        h("div", h("small", "League usual"), h("b", g.league_avg_first_change != null ? `${g.league_avg_first_change}'` : "–")),
        h("div", h("small", "Subs used"), h("b", g.subs_used))),
      h("ol.changes", (g.changes || []).map((c) => h("li.change",
        h("div.change-head", h("b", c.label), h(`span.state.${c.state}`, `${c.state} ${nb(c.score)}`), c.direction ? h("span.dir", c.direction) : null),
        h("ul.swaps", c.swaps.map((s) => h("li", h("span.in", icon("up"), s.in), h("span.out", icon("down"), s.out),
          h("small", [s.in_goals ? `${s.in_goals} goal` : null, s.in_assists ? `${s.in_assists} assist` : null, s.in_rating ? `rated ${s.in_rating.toFixed(1)}` : null].filter(Boolean).join(" · "))))),
        (c.reasons || []).length ? h("p.reason", c.reasons.join(" ")) : null,
        c.context?.xpts != null ? h("p.xpts", `Worth ${c.context.xpts.toFixed(2)} expected points at the time.`) : null))),
      g.profile ? note(`${g.coach?.name}'s record: ${g.profile.record?.w}W ${g.profile.record?.d}D ${g.profile.record?.l}L.`) : null);
  };
  return sec("managers", "06", "Managers", h("div.two", side(m.home), side(m.away)),
    h("a.btn", { href: "#managers" }, "Open the manager's desk", icon("arrow")));
}

// ---------------------------------------------------------------- shape

function shapeSec(M) {
  const { d, m } = M;
  const side = (id) => {
    const f = d.formations?.[id];
    if (!f) return null;
    const st = f.story || {};
    return h("div.card.shape",
      h("h3.card-title", chip(id, M.col(id)), h("span.shape-f", f.formation)),
      st.league_now?.share != null ? h("p", `${pct(st.league_now.share)} of league line-ups this season use it (${st.league_now.record ? `${st.league_now.record.ppg.toFixed(2)} points a game` : ""}).`) : null,
      f.vs_opponent_shape ? h("p", `Against this opponent's shape: ${f.vs_opponent_shape.w}W ${f.vs_opponent_shape.d}D ${f.vs_opponent_shape.l}L in ${f.vs_opponent_shape.n} games before this one.`) : null,
      h("table.mini", h("thead", h("tr", ["Shape", "Games", "W-D-L", "Pts/g", "xG for", "xG agst"].map((x) => h("th", x)))),
        h("tbody", (f.team_record || []).map((r) => h(`tr${r.formation === f.formation ? ".on" : ""}`, h("td", r.formation), h("td", r.n), h("td", `${r.w}-${r.d}-${r.l}`), h("td", r.ppg.toFixed(2)), h("td", r.xgf.toFixed(2)), h("td", r.xga.toFixed(2)))))));
  };
  return sec("shape", "07", "Shape", h("div.two", side(m.home), side(m.away)),
    note("Records count only matches before this one."));
}

// ---------------------------------------------------------------- context

function contextSec(M) {
  const { d, m } = M;
  const X = d.context;
  if (!X) return null;
  const club = (id) => {
    const c = X.clubs?.[id];
    if (!c) return null;
    return h("div.card.club", { vars: { "--c": M.col(id) } },
      h("h3.card-title", chip(id, M.col(id)), team(id).name),
      h("dl.facts",
        c.nickname ? [h("dt", "Nickname"), h("dd", c.nickname)] : null,
        c.founded ? [h("dt", "Founded"), h("dd", c.founded)] : null,
        c.ground ? [h("dt", "Ground"), h("dd", `${c.ground.name}${c.ground.capacity ? `, ${c.ground.capacity.toLocaleString("en-GB")}` : ""}`)] : null,
        c.ground_opened ? [h("dt", "Opened"), h("dd", c.ground_opened)] : null));
  };
  const rec = (r, label) => r ? h("div.rec", h("small", label), h("b", `${r.w}W ${r.d}D ${r.l}L`), h("span", `${r.ppg.toFixed(2)} pts/g`)) : null;
  return sec("context", d.kind === "played" ? "08" : "09", "Context",
    X.derby ? h("div.derby", h("b", X.derby.name || "Derby"), h("span", X.derby.note || "A local derby: cards and upsets run higher.")) : null,
    h("div.two", club(m.home), club(m.away)),
    h("div.recs",
      X.distance_km != null ? h("div.rec", h("small", "Away trip"), h("b", `${X.distance_km} km`)) : null,
      X.attendance ? h("div.rec", h("small", "Crowd"), h("b", X.attendance.n.toLocaleString("en-GB")), h("span", `${pct(X.attendance.full)} full`)) : null,
      rec(X.home_at_home, `${team(m.home).short} at home`), rec(X.away_on_road, `${team(m.away).short} away`)),
    (X.h2h || []).length ? h("div.card", h("h3.card-title", "Previous meetings"), h("ol.h2h", X.h2h.map((g) => h("li",
      h("span", date(g.date)), chip(g.home), h("b", `${g.hg ?? g.home_goals_ft}–${g.ag ?? g.away_goals_ft}`), chip(g.away), g.page ? h("a", { href: `#m/${g.page}` }, "Open") : null)))) : null,
    h("p.note", "Club facts are hand-entered and labelled as such; records come from the data."));
}

// ---------------------------------------------------------------- upcoming: forecast and preview

function forecastSec(M) {
  const { d, m } = M;
  const P = d.prediction;
  const grid = P.grid.slice(0, 6).map((r) => r.slice(0, 6));
  const top = Math.max(...grid.flat());
  return sec("forecast", "01", "The forecast",
    h("div.fc-grid",
      h("div.card.fc-main",
        h("div.fc-probs", [[m.home, P.home, M.hc], [null, P.draw, null], [m.away, P.away, M.ac]].map(([id, p, c]) =>
          h("div.fc-prob", { vars: c ? { "--c": c } : {} }, h("small", id ? team(id).short : "Draw"), h("b", pct(p)), h("span", `fair odds ${fairOdds(p)}`)))),
        h("div.fc-bar", h("i", { style: { flexGrow: P.home }, vars: { "--c": M.hc } }), h("i.draw", { style: { flexGrow: P.draw } }), h("i", { style: { flexGrow: P.away }, vars: { "--c": M.ac } })),
        h("div.fc-xg", h("span", h("small", "Expected goals"), h("b", `${num(P.xg_home, 2)} – ${num(P.xg_away, 2)}`))),
        h("div.fc-markets",
          [["Over 2.5 goals", P.markets["over_2.5"]], ["Both teams score", P.markets.btts], [`${team(m.home).short} clean sheet`, P.markets.home_clean_sheet], [`${team(m.away).short} clean sheet`, P.markets.away_clean_sheet]]
            .map(([l, v]) => h("div", h("small", l), h("b", pct(v)))))),
      h("div.card.fc-scores",
        h("h3.card-title", "Every score"),
        h("table.scoregrid", h("thead", h("tr", h("th", { scope: "col" }, h("span.sr", "Home goals down, away across")), grid[0].map((_, j) => h("th", { scope: "col" }, j)))),
          h("tbody", grid.map((row, i) => h("tr", h("th", { scope: "row" }, i), row.map((p, j) => h(`td${i === j ? ".diag" : ""}`, { vars: { "--a": (0.04 + 0.66 * (p / top)).toFixed(3) }, "data-hot": p / top > 0.55 ? "" : null, title: `${i}–${j}: ${pct(p, 1)}` }, p >= 0.01 ? pct(p) : "")))))),
        h("p.note", `${team(m.home).short} goals down the side, ${team(m.away).short} across the top.`),
        (() => {
          const best = (f) => { let b = null; P.grid.forEach((r, i) => r.forEach((p, j) => { if (f(i, j) && (!b || p > b.p)) b = { h: i, a: j, p }; })); return b; };
          const hw = best((i, j) => i > j), dr = best((i, j) => i === j), aw = best((i, j) => i < j);
          return h("div.fc-likely",
            h("h4.sub-title", "The likeliest score of each result"),
            h("ol", [[team(m.home).short, hw, P.home, M.hc], ["Draw", dr, P.draw, null], [team(m.away).short, aw, P.away, M.ac]].map(([l, x, po, c]) => h("li", { vars: c ? { "--c": c } : {} },
              h("small", l === "Draw" ? "If it's a draw" : `If ${l} win`), h("b", `${x.h}–${x.a}`), h("span", `${pct(x.p)} · the result ${pct(po)}`)))),
            h("p.note", `Why the single likeliest score is so often ${P.top_scores[0].h}–${P.top_scores[0].a}: a draw puts its chance on a handful of scores (0–0, 1–1, 2–2), while a win is spread across many (1–0, 2–0, 2–1, 3–1…). So even a strong favourite's best individual score can trail 1–1, though the favourite's win as a whole is far likelier.`));
        })())),
    note("The model: club attack and defence ratings with home advantage, blended 70/30 with a player model that prices the expected XIs; fitted on every Premier League match since 2021 up to today."));
}

function newsSec(M) {
  const { d, m } = M;
  const N = d.preview?.news;
  if (!N) return null;
  const col = (id) => h("div.card", h("h3.card-title", chip(id, M.col(id)), team(id).short),
    (N[id] || []).length ? h("ul.news", N[id].map((x) => h(`li${x.impact > 0.05 ? ".big" : x.impact > 0 ? ".some" : ""}`, h("span.news-mark"), h("span", x.text))))
      : h("p.note", "No reported absences."));
  return sec("news", "02", "Team news", h("div.two", col(m.home), col(m.away)),
    note("Absences from FotMob's team news. The cost of each comes from the player model, counted only for regular starters: a filled mark is a real loss."));
}

function scorersSec(M) {
  const { d, m } = M;
  const S = d.preview?.scorers, K = d.preview?.cards;
  if (!S) return null;
  const rows = (list, key, why) => h("ol.scorer-probs", list.map((r) => h("li",
    h("div.sp-head", h("b", r.name), h("span.sp-bar", h("i", { style: { width: `${Math.min(1, r[key]) * 100}%` } })), h("b.sp-p", pct(r[key]))),
    h("p.sp-why", r[why] || r.reason))));
  const col = (id) => h("div.card",
    h("h3.card-title", chip(id, M.col(id)), `${team(id).short} to score`),
    (S[id] || []).length ? rows(S[id], "p_goal", "reason") : note("Not enough recent data."),
    (S[`${id}_creators`] || []).length ? [h("h4.sub-title", "To assist"), rows(S[`${id}_creators`], "p_assist", "assist_reason")] : null);
  return sec("scorers", "03", "Who might score, who might be booked",
    h("div.two", col(m.home), col(m.away)),
    K ? h("div.card.cards-box",
      h("h3.card-title", `About ${K.expected} yellow cards expected · ${pct(K.p_over_3_5)} chance of four or more`),
      h("ul.bullets", K.why.map((w) => h("li", w))),
      K.at_risk?.length ? h("ul.at-risk", K.at_risk.map((r) => h("li", h("b", r.name), h("span", `${pct(r.p)} to be booked: ${r.reason}.`)))) : null) : null,
    note("Anytime chances: each player's share of his team's recent open-play chances and his minutes, applied to the team's expected goals for this fixture. Injured and suspended players are left out."));
}

function trendsSec(M) {
  const { d } = M;
  const T = d.preview?.trends;
  if (!T?.length) return null;
  return sec("trends", "04", "Trends to watch",
    h("ul.trends", T.map((t) => h("li", t.team_id ? chip(t.team_id, M.col(t.team_id)) : h("span.chip.neutral", "H2H"), h("span", t.text)))));
}

function formSec(M) {
  const { d, m } = M;
  const S = d.sides;
  if (!S) return null;
  const col = (id) => {
    const s = S[id];
    if (!s) return null;
    return h("div.card",
      h("h3.card-title", chip(id, M.col(id)), `${team(id).short}: last five`),
      h("ol.form-results", (s.form || []).map((f) => h(`li.r${f.res}`, h("b", f.res), h("span", `${f.venue === "H" ? "v" : "at"} ${team(f.opp).short}`), h("span.score", nb(f.score))))),
      s.coach ? h("p.note", `${s.coach.name}${s.profile?.record ? `: ${s.profile.record.w}W ${s.profile.record.d}D ${s.profile.record.l}L, ${s.profile.record.ppg.toFixed(2)} points a game` : ""}.`) : null);
  };
  const U = d.usual_matchup;
  return sec("form", "05", "Form and shape",
    h("div.two", col(m.home), col(m.away)),
    U?.record ? h("p.lede", `${team(m.home).short}'s usual ${U.home} against a ${U.away}: ${U.record.w}W ${U.record.d}D ${U.record.l}L in ${U.record.n} league games before now.`) : null);
}

function projectionSec(M) {
  const { d, m } = M;
  const P = d.projection;
  if (!P) return null;
  const tbl = state.IDX.tables[state.IDX.current] || [];
  const ladder = (id, arr, c) => {
    if (!arr) return null;
    const top = Math.max(...arr), best = arr.indexOf(top), now = tbl.findIndex((r) => r.team_id === id);
    let acc = 0, lo = 0, hi = arr.length - 1;
    for (let i = 0; i < arr.length; i++) { acc += arr[i]; if (acc >= 0.1) { lo = i; break; } }
    acc = 0; for (let i = arr.length - 1; i >= 0; i--) { acc += arr[i]; if (acc >= 0.1) { hi = i; break; } }
    return h("div.pj-row", { vars: { "--c": c } },
      h("div.pj-head", chip(id, c), h("b", team(id).short),
        h("span", `most likely ${nth(best + 1)} (${pct(top)}) · 8 in 10 between ${nth(lo + 1)} and ${nth(hi + 1)}${now >= 0 ? ` · ${nth(now + 1)} now` : ""}`)),
      h("ol.pj-track", { vars: { "--n": arr.length } }, arr.map((p, i) => h(`li${i === best ? ".best" : ""}${i === now ? ".now" : ""}${i >= lo && i <= hi ? ".in" : ""}${i < 4 ? ".ucl" : i >= arr.length - 3 ? ".rel" : ""}`,
        { vars: { "--a": (p / top).toFixed(3) }, title: `${nth(i + 1)}: ${pct(p)}` }, h("small", i + 1)))));
  };
  const settled = Math.max(...(P.home_pos_dist || [0])) > 0.999 && Math.max(...(P.away_pos_dist || [0])) > 0.999;
  if (settled) return sec("projection", "06", "Where they'll stand",
    h("p.lede", `No games are left before this one, so they meet as they stand: ${team(m.home).short} ${nth(P.home_pos_dist.indexOf(Math.max(...P.home_pos_dist)) + 1)}, ${team(m.away).short} ${nth(P.away_pos_dist.indexOf(Math.max(...P.away_pos_dist)) + 1)}. Fixtures further ahead show the range of places each side could arrive in.`));
  return sec("projection", "06", "Where they'll stand",
    h("div.card.pj", h("p.pj-lede", `Where each side is likely to be in the table when they meet (the start of round ${P.round}), after the games still to come before it. Brighter is likelier; the underline holds 8 outcomes in 10; the ring is where they are now.`),
      ladder(m.home, P.home_pos_dist, M.hc), ladder(m.away, P.away_pos_dist, M.ac),
      h("div.pj-zones", h("span.ucl", "Champions League"), h("span.rel", "Relegation"))));
}

function upcomingManagers(M) {
  const { d, m } = M;
  const S = d.shape_stories;
  if (!S) return null;
  const col = (id) => {
    const s = S[id];
    if (!s) return null;
    return h("div.card.shape",
      h("h3.card-title", chip(id, M.col(id)), h("span.shape-f", s.formation || "–")),
      s.league_now?.share != null ? h("p", `${pct(s.league_now.share)} of league line-ups use it this season, averaging ${s.league_now.record?.ppg?.toFixed(2)} points a game.`) : null,
      s.coach_record ? h("p", `The manager's record with it: ${s.coach_record.w}W ${s.coach_record.d}D ${s.coach_record.l}L, ${s.coach_record.ppg.toFixed(2)} points a game.`) : null);
  };
  return sec("shape", "07", "Expected shapes", h("div.two", col(m.home), col(m.away)),
    h("div.controls", [m.home, m.away].map((id) => h("a.btn", { href: `#club/${id}/manager` }, `${team(id).short}'s manager`, icon("arrow")))));
}

// ---------------------------------------------------------------- the autopsy (full-screen deep dive)

function openAutopsy(M) {
  const { d, m } = M;
  const close = () => { ov.remove(); document.body.classList.remove("locked"); history.replaceState(null, "", `#m/${M.page}`); };
  const tabs = [["goals", "How the goals came", goalsPane], ["changed", "What changed?", changedPane], ["counter", "The counterfactual", counterPane],
    ["radar", "Tactical radar", radarPane], ["touch", "Where they played", touchPane]];
  const body = h("div.ap-body");
  const nav = h("div.ap-tabs", { role: "tablist" }, tabs.map(([id, label]) => h("button.ap-tab", { type: "button", role: "tab", "data-id": id, onclick: () => show(id) }, label)));
  function show(id) {
    for (const b of nav.children) b.setAttribute("aria-selected", b.dataset.id === id);
    const [, , fn] = tabs.find((t) => t[0] === id);
    body.replaceChildren(fn(M));
    body.scrollTop = 0;
  }
  const ov = h("div.autopsy", { role: "dialog", "aria-modal": "true", "aria-label": "Match autopsy" },
    h("div.ap-head",
      h("div.ap-title", h("span.ap-tag", icon("scalpel"), "Match autopsy"),
        h("span.ap-bug", chip(m.home, M.hc), h("b", `${m.hg}–${m.ag}`), chip(m.away, M.ac))),
      h("button.ap-close", { type: "button", onclick: close, "aria-label": "Close the autopsy" }, icon("close"))),
    nav, body);
  ov.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.body.appendChild(ov);
  document.body.classList.add("locked");
  history.replaceState(null, "", `#m/${M.page}/autopsy`);
  show("goals");
  ov.querySelector(".ap-close").focus();
}

function goalsPane(M) {
  const { d, m } = M;
  const G = d.why?.goals || [];
  if (!G.length) return h("div.ap-pane", note(m.hg + m.ag ? "No goal detail was published for this match." : "A goalless game: the replay and What changed? show where it was won and lost."));
  return h("div.ap-pane", h("ol.goal-cards", G.map((g, gi) => {
    const mouth = h("div.mouth"), spot = h("div.spot");
    requestAnimationFrame(() => {
      if (!g.own_goal) C.goalMouth(mouth, g.gy, g.gz, M.col(g.team_id), { animate: !matchMedia("(prefers-reduced-motion: reduce)").matches, i: gi });
      if (g.sx != null) {
        const home = g.team_id === m.home;
        C.shotMap(spot, [{ t: g.t, label: g.label, team_id: g.team_id, player: g.player, xg: g.xg || 0.1, outcome: "Goal", x: g.sx, y: g.sy, on_target: true }],
          { home: m.home, hc: M.hc, ac: M.ac, codeOf: (id) => team(id).code });
      }
    });
    const tags = [g.situation, g.body, g.distance != null ? `${g.distance} m out` : null, g.xg != null ? `xG ${g.xg.toFixed(2)}` : null, g.xgot != null ? `on target ${g.xgot.toFixed(2)}` : null].filter(Boolean);
    return h("li.goal-card", { vars: { "--c": M.col(g.team_id), "--ink": inkOn(M.col(g.team_id)) } },
      h("div.goal-top", h("b.goal-min", g.label), h("span.goal-who", g.player), h("b.goal-score", nb(g.score || ""))),
      h("div.goal-media", spot, g.own_goal ? h("p.note", "Own goal: no shot to trace.") : mouth),
      h("ul.goal-tags", tags.map((t) => h("li", t))),
      h("p.goal-text", g.text));
  })), note("xG: how often a shot like that is scored. On target (xGOT): the chance once the placement is known. The frame shows where the ball crossed the line from the shooter's view."));
}

function changedPane(M) {
  const { d, m } = M;
  const shots = d.deep?.shots || [], mo = d.deep?.momentum || [], wp = d.win_prob || [];
  const end = Math.max(90, wp.length - 1);
  const subs = d.timeline.subs, goals = d.timeline.goals;
  const firstSub = subs.length ? subs[0].t : 60;
  const out = h("div.changed-out");
  const range = h("input.rp-range", { type: "range", min: 5, max: end - 5, step: 1, value: firstSub, "aria-label": "Split the match at minute" });
  const readout = h("b.split-min");
  const quick = h("div.rp-jumps", [...subs.map((s) => ({ t: s.t, label: `${s.label} ${s.in} on`, id: s.team_id })), ...goals.map((g) => ({ t: g.t, label: `${g.label} goal ${nb(g.score || "")}`, id: g.team_id }))]
    .sort((a, b) => a.t - b.t).map((e) => h("button.rp-jump", { type: "button", vars: { "--c": M.col(e.id) }, onclick: () => { range.value = e.t; draw(); } }, e.label)));
  function stats(id, a, b) {
    const mins = Math.max(1, b - a);
    const S = shots.filter((s) => s.team_id === id && s.t > a && s.t <= b);
    const xg = S.reduce((x, s) => x + s.xg, 0);
    const moS = mo.filter(([t]) => t > a && t <= b);
    const press = moS.length ? moS.reduce((x, [, v]) => x + (id === m.home ? Math.max(0, v) : Math.max(0, -v)), 0) / moS.length : null;
    return { xg90: (xg / mins) * 90, shots90: (S.length / mins) * 90, big: S.filter((s) => s.xg >= 0.3).length, press };
  }
  function draw() {
    const t = +range.value;
    readout.textContent = `${t}'`;
    range.style.setProperty("--rot", `${t * 14}deg`);
    range.style.setProperty("--fill", `${((t - 5) / (end - 10)) * 100}%`);
    const rows = [["xG per 90", "xg90", 2], ["Shots per 90", "shots90", 1], ["Big chances", "big", 0], ["Average pressure", "press", 0]];
    const side = (id) => {
      const A = stats(id, 0, t), B = stats(id, t, end);
      return h("div.card.chg", h("h3.card-title", chip(id, M.col(id)), team(id).short),
        h("table.chg-table", h("thead", h("tr", h("th", ""), h("th", `Before ${t}'`), h("th", `After`), h("th", "Change"))),
          h("tbody", rows.map(([l, k, dp]) => {
            const a = A[k], b = B[k];
            const delta = a == null || b == null ? null : b - a;
            return h("tr", h("th", { scope: "row" }, l), h("td", a == null ? "–" : a.toFixed(dp)), h("td", b == null ? "–" : b.toFixed(dp)),
              h(`td.${delta > 0.001 ? "up" : delta < -0.001 ? "down" : "flat"}`, delta == null ? "–" : signed(delta, dp)));
          }))));
    };
    const HA = stats(m.home, 0, t), HB = stats(m.home, t, end), AA = stats(m.away, 0, t), AB = stats(m.away, t, end);
    const shareA = HA.xg90 / Math.max(0.01, HA.xg90 + AA.xg90), shareB = HB.xg90 / Math.max(0.01, HB.xg90 + AB.xg90);
    const swing = shareB - shareA;
    const who = swing > 0 ? m.home : m.away;
    const pB = wp[Math.min(t, wp.length - 1)], pE = wp[wp.length - 1];
    out.replaceChildren(
      h("p.verdict.small", Math.abs(swing) < 0.08
        ? `Little changed at ${t}': the share of the chances stayed close to ${pct(shareA)} for ${team(m.home).short}.`
        : `After ${t}' the game tilted towards ${team(who).short}: ${team(m.home).short}'s share of the chances went from ${pct(shareA)} to ${pct(shareB)}.`),
      h("p.lede", `At ${t}' the model gave ${team(m.home).short} ${pct(pB[0])}, the draw ${pct(pB[1])}, ${team(m.away).short} ${pct(pB[2])}.`),
      h("div.two", side(m.home), side(m.away)));
  }
  range.addEventListener("input", draw);
  requestAnimationFrame(draw);
  return h("div.ap-pane",
    h("p.sec-lede", "Split the match at any minute, or at a substitution or goal, and compare each side's rate of chances and pressure before and after. Rates are per 90 minutes, so a short spell isn't penalised."),
    h("div.split", h("span", "Split at"), range, readout), quick, out);
}

function counterPane(M) {
  const { d, m } = M;
  const CF = d.counterfactual;
  if (!CF) return h("div.ap-pane", note("No line-up data for this match, so no counterfactual."));
  let side = String(m.home), starter = null, pick = null;
  const host = h("div.cf-out");
  const pickTeam = h("div.seg", [m.home, m.away].map((id) => h("button", { type: "button", "data-id": id, onclick: () => { side = String(id); starter = null; pick = null; draw(); } }, chip(id, M.col(id)), team(id).short)));
  const k = (id) => (String(id) === String(m.home) ? 0 : 2);
  // ratings are log-scale multipliers on xG: +0.05 attack is about 5% more xG created with him on
  const effect = (r) => {
    if (!r) return "no rating yet: treated as an average player";
    const a = (Math.exp(r.att) - 1) * 100, df = (1 - Math.exp(-r.def)) * 100;
    const word = (v, up, down) => (Math.abs(v) < 0.5 ? "no change in" : `${Math.abs(v).toFixed(0)}% ${v > 0 ? up : down}`);
    return `${word(a, "more", "less")} xG created · ${word(df, "less", "more")} xG allowed`;
  };
  const triple = (p, label, cls = "") => {
    const [hc, ac] = [M.col(m.home), M.col(m.away)];
    return h(`div.cf-bar-row${cls}`, h("span.cf-bar-label", label),
      h("div.cf-bar", { role: "img", "aria-label": `${label}: ${team(m.home).short} ${pct(p[0])}, draw ${pct(p[1])}, ${team(m.away).short} ${pct(p[2])}` },
        h("span.cf-seg", { style: { flexGrow: p[0] }, vars: { "--c": hc, "--ink": inkOn(hc) } }, h("b", pct(p[0]))),
        h("span.cf-seg.draw", { style: { flexGrow: p[1] } }, h("b", pct(p[1]))),
        h("span.cf-seg", { style: { flexGrow: p[2] }, vars: { "--c": ac, "--ink": inkOn(ac) } }, h("b", pct(p[2])))));
  };
  function draw() {
    for (const b of pickTeam.children) b.setAttribute("aria-pressed", b.dataset.id === side);
    const T = CF.teams[side];
    const base = CF.base[k(side)];
    const name = Object.fromEntries([...T.starters, ...T.bench].map((p) => [p.id, p]));
    const swapLabel = (key) => { const [a, b] = key.split("-").map(Number); return `${name[b]?.name} for ${name[a]?.name}`; };
    const options = starter ? T.bench.filter((b) => T.swaps[`${starter}-${b.id}`]).map((b) => ({ b, p: T.swaps[`${starter}-${b.id}`] })).sort((x, y) => y.p[k(side)] - x.p[k(side)]) : [];
    const chosen = pick && options.find((o) => o.b.id === pick);
    const out = name[starter];
    host.replaceChildren(
      h("div.cf-grid",
        h("div.card",
          h("h3.card-title", "1. Pick a starter"),
          h("ul.cf-starters", T.starters.map((p) => h("li", h("button", { type: "button", "aria-pressed": starter === p.id, onclick: () => { starter = p.id; pick = null; draw(); } },
            h("span.cf-pos", p.pos), h("span", p.name), h("small", effect(p.rating))))))),
        h("div.card",
          h("h3.card-title", "2. Start someone else"),
          !starter ? h("p.note", "Choose a starter on the left to see every bench player in his position, priced.")
            : options.length ? [
              h("p.cf-head", h("span", "Bench option"), h("span", `${team(m.home).code} win · draw · ${team(m.away).code} win`), h("span", `${team(+side).code} win chance`)),
              h("ol.cf-options", options.map(({ b, p }) => {
                const dlt = p[k(side)] - base;
                return h("li", h("button", { type: "button", "aria-pressed": pick === b.id, onclick: () => { pick = pick === b.id ? null : b.id; draw(); } },
                  h("span.cf-name", b.name, h("small", effect(b.rating))),
                  h("span.cf-probs", `${pct(p[0])} · ${pct(p[1])} · ${pct(p[2])}`),
                  h(`b.cf-delta.${dlt > 0.0005 ? "up" : dlt < -0.0005 ? "down" : "flat"}`, `${signed(dlt * 100, 1)} pts`)));
              })),
              h("p.note", "Tap an option to see the match re-priced. The three figures are the chances of a home win, a draw and an away win with that XI; the last column is the change in this side's chance of winning, in percentage points.")]
            : h("p.note", "No bench player in that position group was named for this match."))),
      chosen ? whatIf(chosen, out, base) : null,
      h("div.cf-summary",
        h("div", h("small", "As they started"), h("b", `${team(+side).short} ${pct(base)}`)),
        T.best?.[0] ? h("div", h("small", "Best alternative"), h("b", swapLabel(T.best[0].swap)), h("span.up", `${signed(T.best[0].gain * 100, 1)} pts`)) : h("div", h("small", "Best alternative"), h("b", "None better than the XI that started")),
        T.worst?.[0] ? h("div", h("small", "Costliest swap"), h("b", swapLabel(T.worst[0].swap)), h("span.down", `${signed(T.worst[0].gain * 100, 1)} pts`)) : null));
    const panel = host.querySelector(".cf-whatif");
    if (panel && moving()) {
      window.gsap.from(panel, { y: 14, opacity: 0, duration: 0.5, ease: "expo.out" });
      const segs = panel.querySelectorAll(".cf-bar-row.after .cf-seg");
      window.gsap.from(segs, { flexGrow: (i) => +(panel.dataset.base.split(",")[i]), duration: 0.9, ease: "expo.out", delay: 0.15 });
    }
  }
  function whatIf({ b, p }, out, base) {
    const before = CF.base;
    const dlt = (p[k(side)] - base) * 100;
    const sideName = team(+side).short, opp = team(+side === m.home ? m.away : m.home).short;
    const verdict = Math.abs(dlt) < 0.3 ? `Barely matters: ${b.name} instead of ${out.name} leaves ${sideName} where they were.`
      : dlt > 0 ? `${b.name} instead of ${out.name} makes ${sideName} ${Math.abs(dlt).toFixed(1)} points more likely to win.`
        : `${b.name} instead of ${out.name} makes ${sideName} ${Math.abs(dlt).toFixed(1)} points less likely to win.`;
    return h("div.card.cf-whatif", { "data-base": before.join(",") },
      h("h3.card-title", "The match, re-priced"),
      h("p.verdict.small", verdict),
      triple(before, "As they started"),
      triple(p, `With ${b.name}`, ".after"),
      h("p.note", `Why: ${out.name} (${effect(out.rating)}) makes way for ${b.name} (${effect(b.rating)}). The model adds up the eleven starters' ratings on each side to get each team's expected goals, then turns those into win, draw and loss chances against ${opp}. This is the pre-match price, not what happened on the day.`));
  }
  draw();
  return h("div.ap-pane",
    h("p.sec-lede", "What if the manager had started someone else? The model re-prices the match before kick-off with one starter swapped for a named substitute in the same position. Pick a starter, then a bench player, to see how the odds move."),
    pickTeam, host,
    note(`The player model rates every player by the xG his side creates and allows while he's on the pitch, adjusted for team-mates and opponents; it carries ${Math.round(CF.weight * 100)}% of each forecast, so one swap moves the odds by a few points at most. It prices the XI, not what the substitute would have done on the day.`));
}

function radarPane(M) {
  const { m } = M;
  const host = h("div.ap-pane", note("Loading the radar…"));
  json("data/tactics.json").then((T) => {
    const S = T.seasons[m.season];
    const g = S?.games?.[String(m.id)];
    if (!g) return host.replaceChildren(note("No radar data for this match."));
    const pctOf = (k, v, inv) => {
      const dist = S.dist[k];
      if (v == null || !dist?.length) return 0;
      let below = 0, eq = 0;
      for (const x of dist) { if (x < v) below++; else if (x === v) eq++; }
      const p = (100 * (below + eq / 2)) / dist.length;
      return Math.round(inv ? 100 - p : p);
    };
    const series = [m.home, m.away].map((id) => ({ label: team(id).short, colour: M.col(id), values: T.axes.map((a) => pctOf(a.key, g[String(id)]?.[a.key], a.inverted)) }));
    const chart = h("div.radar-host");
    C.radar(chart, T.axes, series, { size: 380 });
    const fmt = (k, v) => (v == null ? "–" : k === "possession" || k === "directness" ? `${v.toFixed(0)}%` : k === "shot_quality" ? v.toFixed(3) : Number.isInteger(v) ? v : v.toFixed(2));
    host.replaceChildren(
      h("p.sec-lede", `How each side played in this match, ranked against every team performance of ${m.season}: 100 means more of it than any other game that season.`),
      h("div.radar-wrap", chart,
        h("table.mini.radar-table", h("thead", h("tr", h("th", "Axis"), h("th", team(m.home).code), h("th", team(m.away).code))),
          h("tbody", T.axes.map((a, i) => h("tr", h("th", { scope: "row" }, a.label), h("td", `${fmt(a.key, g[m.home]?.[a.key])} · ${series[0].values[i]}`), h("td", `${fmt(a.key, g[m.away]?.[a.key])} · ${series[1].values[i]}`)))))),
      h("a.btn", { href: `#tactics/${m.home}/${m.away}` }, "Compare their season styles", icon("arrow")));
  }).catch(() => host.replaceChildren(note("The radar data didn't load.")));
  return host;
}

function touchPane(M) {
  const { d, m } = M;
  const T = d.why?.touch;
  if (!T) return h("div.ap-pane", note("FotMob didn't publish touch maps for this match. They exist for most games from 2026/27 on."));
  return h("div.ap-pane",
    h("p.sec-lede", "Every touch by each side's key players, both teams attacking left to right. Brighter cells, more touches."),
    [m.home, m.away].map((id) => h("div.touch-team", h("h3.card-title", chip(id, M.col(id)), team(id).name),
      h("div.touch-grid", (T[id] || []).map((p) => {
        const host = h("div.heat");
        requestAnimationFrame(() => C.heatSmooth(host, p.grid, { ramp: "inferno", label: `${p.name}: touch map` }));
        return h("div.touch", h("p.touch-name", h("b", p.name), p.rating ? h("span.rating.good", p.rating.toFixed(1)) : null), host, h("p.note", p.read));
      })))));
}

// ---------------------------------------------------------------- section lists

const PLAYED = [["decided", "Decided", decidedSec], ["story", "Story", storySec], ["replay", "Replay", replaySec], ["numbers", "Numbers", numbersSec],
  ["players", "Players", playersSec], ["managers", "Managers", managersSec], ["shape", "Shape", shapeSec], ["context", "Context", contextSec]];
const UPCOMING = [["forecast", "Forecast", forecastSec], ["news", "Team news", newsSec], ["scorers", "Scorers", scorersSec], ["trends", "Trends", trendsSec],
  ["form", "Form", formSec], ["projection", "Projection", projectionSec], ["shape", "Shapes", upcomingManagers], ["context", "Context", contextSec]];
