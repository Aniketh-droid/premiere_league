// The ticket pop-up: tap any fixture or result and its story slides in from the touchline without
// leaving the page you were on. Upcoming games get the forecast, every score, team news, scorers,
// cards, trends, form and the ground; played games get the score, what decided it and the odds swing.
// The full match page is one tap further.
import { h, json, team, chip, crest, pip, pairColours, inkOn, pct, num, nb, date, icon, note, fairOdds } from "./core.js";
import { moving } from "./motion.js";

let el = null, last = null;

export function closePop(instant = false) {
  if (!el || el.hidden) return;
  const done = () => { el.hidden = true; el.querySelector(".pop-body").replaceChildren(); document.body.classList.remove("locked"); last?.focus?.({ preventScroll: true }); };
  if (instant || !moving()) return done();
  window.gsap.to(el.querySelector(".pop-panel"), { xPercent: 104, duration: 0.35, ease: "power3.in", onComplete: done });
  window.gsap.to(el, { "--veil": 0, duration: 0.35 });
}

function shell() {
  el = h("div.pop", { role: "dialog", "aria-modal": "true", "aria-label": "Match preview", hidden: true, onclick: (e) => { if (e.target === el) closePop(); } },
    h("aside.pop-panel",
      h("button.pop-close", { type: "button", "aria-label": "Close the preview", onclick: () => closePop() }, icon("close")),
      h("div.pop-body")));
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return closePop();
    if (e.key !== "Tab") return;
    const f = [...el.querySelectorAll("a[href], button:not([disabled])")];
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
  document.body.append(el);
}

export async function openPop(page) {
  if (!el) shell();
  last = document.activeElement;
  const body = el.querySelector(".pop-body");
  body.replaceChildren(h("p.pop-loading", "Fetching the team sheet…"));
  el.hidden = false;
  document.body.classList.add("locked");
  if (moving()) {
    window.gsap.fromTo(el.querySelector(".pop-panel"), { xPercent: 104 }, { xPercent: 0, duration: 0.6, ease: "expo.out" });
    window.gsap.fromTo(el, { "--veil": 0 }, { "--veil": 1, duration: 0.4 });
  }
  el.querySelector(".pop-close").focus({ preventScroll: true });
  let d;
  try { d = await json(`data/matches/${page}.json`); } catch (e) { body.replaceChildren(note(`This match didn't load: ${e.message}.`)); return; }
  body.replaceChildren(...(d.kind === "played" ? played(d, page) : upcoming(d, page)));
  body.scrollTop = 0;
  if (moving()) window.gsap.from(body.children, { y: 18, opacity: 0, duration: 0.5, ease: "expo.out", stagger: 0.04, clearProps: "transform,opacity" });
}

const face = (m, mid, hc, ac) => h("div.pop-face", { vars: { "--hc": hc, "--ac": ac } },
  h("a.pop-side", { href: `#club/${m.home}` }, crest(m.home, 84), h("b", team(m.home).short)),
  mid,
  h("a.pop-side", { href: `#club/${m.away}` }, crest(m.away, 84), h("b", team(m.away).short)));

const bar3 = (p, hc, ac, names) => h("div.pop-bar", { role: "img", "aria-label": `${names[0]} ${pct(p[0])}, draw ${pct(p[1])}, ${names[1]} ${pct(p[2])}` },
  h("i", { style: { flexGrow: p[0] }, vars: { "--c": hc, "--ink": inkOn(hc) } }, h("b", pct(p[0])), h("small", names[0])),
  h("i.d", { style: { flexGrow: p[1] } }, h("b", pct(p[1])), h("small", "Draw")),
  h("i", { style: { flexGrow: p[2] }, vars: { "--c": ac, "--ink": inkOn(ac) } }, h("b", pct(p[2])), h("small", names[1])));

const block = (title, ...kids) => h("section.pop-sec", h("h3.pop-h", title), ...kids);

function upcoming(d, page) {
  const m = d.match, P = d.prediction, [hc, ac] = pairColours(m.home, m.away), X = d.context || {};
  const names = [team(m.home).short, team(m.away).short];
  const ground = X.clubs?.[m.home]?.ground;
  const grid = P.grid.slice(0, 6).map((r) => r.slice(0, 6)), top = Math.max(...grid.flat());
  const N = d.preview?.news || {}, S = d.preview?.scorers || {}, K = d.preview?.cards;
  const sides = d.sides || {};
  const best = P.top_scores?.[0];
  return [
    h("p.pop-kick", `Round ${m.round} · ${date(m.date, true)} UK${ground ? ` · ${ground.name}` : ""}`),
    face(m, h("div.pop-mid", h("span.pop-v", "v"), best ? h("small", `likeliest ${best.h}–${best.a}`) : null), hc, ac),
    X.derby ? h("p.pop-derby", h("b", X.derby.name || "Derby"), X.derby.note ? ` · ${X.derby.note}` : "") : null,
    bar3([P.home, P.draw, P.away], hc, ac, names),
    h("dl.pop-figs",
      h("div", h("dt", "Expected goals"), h("dd", `${num(P.xg_home, 2)} – ${num(P.xg_away, 2)}`)),
      h("div", h("dt", "Over 2.5 goals"), h("dd", pct(P.markets["over_2.5"]))),
      h("div", h("dt", "Both score"), h("dd", pct(P.markets.btts))),
      h("div", h("dt", "Clean sheets"), h("dd", `${pct(P.markets.home_clean_sheet)} / ${pct(P.markets.away_clean_sheet)}`)),
      h("div", h("dt", "Fair odds"), h("dd", [P.home, P.draw, P.away].map(fairOdds).join(" · ")))),
    block("Every score",
      h("div.pop-grid", { role: "img", "aria-label": `Scoreline chances, ${names[0]} goals down, ${names[1]} across. Likeliest ${P.top_scores.slice(0, 3).map((s) => `${s.h}–${s.a} ${pct(s.p)}`).join(", ")}` },
        h("span.pg-corner", h("small", names[1].slice(0, 3).toUpperCase(), " →")), grid[0].map((_, j) => h("span.pg-h", j)),
        grid.flatMap((row, i) => [h("span.pg-h", i), ...row.map((p, j) => h(`span.pg-c${i === j ? ".dg" : ""}`, { vars: { "--a": (p / top).toFixed(3), "--c": i > j ? hc : i < j ? ac : "#f4f1e6" }, title: `${i}–${j}: ${pct(p, 1)}`, "data-hot": p / top > 0.55 ? "" : null }, p >= 0.02 ? Math.round(p * 100) : ""))])),
      h("p.pop-note", `${names[0]} goals down the side, ${names[1]} across; figures in percent.`)),
    (N[m.home]?.length || N[m.away]?.length) ? block("Team news", h("div.pop-two", [m.home, m.away].map((id) => h("div",
      h("p.pop-team", chip(id), team(id).short),
      (N[id] || []).length ? h("ul.pop-news", N[id].map((x) => h(`li${x.impact > 0.05 ? ".big" : ""}`, h("b", x.name), h("span", x.text.replace(`${x.name}: `, ""))))) : h("p.pop-note", "No reported absences."))))) : null,
    (S[m.home]?.length || S[m.away]?.length) ? block("Likely scorers", h("div.pop-two", [m.home, m.away].map((id) => h("ol.pop-sc", (S[id] || []).slice(0, 3).map((r) =>
      h("li", h("span", chip(id), r.name), h("span.pop-sc-bar", h("i", { style: { width: `${Math.min(1, r.p_goal) * 100}%` }, vars: { "--c": id === m.home ? hc : ac } })), h("b", pct(r.p_goal)))))))) : null,
    K ? block("Cards", h("p.pop-text", `About ${K.expected} yellow cards expected; ${pct(K.p_over_3_5)} chance of four or more.`),
      K.at_risk?.length ? h("ul.pop-risk", K.at_risk.slice(0, 4).map((r) => h("li", h("i.pip.fD", "!"), h("b", r.name), h("span", `${pct(r.p)} · ${r.reason}`)))) : null) : null,
    d.preview?.trends?.length ? block("Trends to watch", h("ul.pop-trends", d.preview.trends.slice(0, 4).map((t) => h("li", t.team_id ? chip(t.team_id) : h("span.chip.neutral", "H2H"), h("span", t.text))))) : null,
    block("Form", h("div.pop-two", [m.home, m.away].map((id) => h("div",
      h("p.pop-team", chip(id), team(id).short, sides[id]?.coach ? h("small", sides[id].coach.name) : null),
      h("ol.pop-form", (sides[id]?.form || []).map((f) => h("li", pip(f.res), h("span", `${f.venue === "H" ? "v" : "at"} ${team(f.opp).short}`), h("b", nb(f.score))))))))),
    d.usual_matchup?.record ? h("p.pop-text", `${names[0]}'s usual ${d.usual_matchup.home} against a ${d.usual_matchup.away}: ${d.usual_matchup.record.w}W ${d.usual_matchup.record.d}D ${d.usual_matchup.record.l}L in ${d.usual_matchup.record.n} league games.`) : null,
    X.h2h?.length ? block("Last meetings", h("ol.pop-h2h", X.h2h.slice(0, 5).map((g) => h("li", h("small", date(g.date)), chip(g.home), h("b", `${g.hg}–${g.ag}`), chip(g.away))))) : null,
    block("The ground", h("dl.pop-figs",
      ground ? h("div", h("dt", "Ground"), h("dd", ground.name)) : null,
      ground?.capacity ? h("div", h("dt", "Capacity"), h("dd", ground.capacity.toLocaleString("en-GB"))) : null,
      X.distance_km != null ? h("div", h("dt", "Away trip"), h("dd", `${X.distance_km} km`)) : null,
      X.home_at_home ? h("div", h("dt", `${names[0]} at home`), h("dd", `${X.home_at_home.w}W ${X.home_at_home.d}D ${X.home_at_home.l}L`)) : null,
      X.away_on_road ? h("div", h("dt", `${names[1]} away`), h("dd", `${X.away_on_road.w}W ${X.away_on_road.d}D ${X.away_on_road.l}L`)) : null)),
    h("a.btn.primary.pop-go", { href: `#m/${page}` }, "The full preview", icon("arrow")),
  ];
}

function played(d, page) {
  const m = d.match, [hc, ac] = pairColours(m.home, m.away), pm = d.pre_match;
  const names = [team(m.home).short, team(m.away).short];
  const res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
  const shock = pm && pm.p_actual < 0.25;
  const goals = d.timeline?.goals || [];
  const wp = d.win_prob || [];
  const spark = wp.length ? (() => {
    const W = 300, H = 70, n = wp.length - 1, x = (i) => (i / n) * W, y = (v) => H - v * H;
    const line = (k) => wp.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join("");
    const span = document.createElement("span"); span.className = "pop-spark";
    span.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Chance of winning through the match"><path d="${line(0)}" fill="none" stroke="${hc}" stroke-width="2.5"/><path d="${line(2)}" fill="none" stroke="${ac}" stroke-width="2.5"/></svg>`;
    return span;
  })() : null;
  return [
    h("p.pop-kick", `Round ${m.round} · ${date(m.date)}${m.venue ? ` · ${m.venue}` : ""}`),
    face(m, h("div.pop-mid", h("b.pop-score", `${m.hg}–${m.ag}`), h("small", shock ? "Shock result" : "Full time")), hc, ac),
    h("div.pop-two.pop-goals", [m.home, m.away].map((id) => h("ul", goals.filter((g) => g.team_id === id).map((g) => h("li", `${g.player}${g.penalty ? " (pen)" : ""}${g.own_goal ? " (og)" : ""} ${g.label}`))))),
    d.why?.factors?.verdict ? h("p.pop-verdict", d.why.factors.verdict) : null,
    pm ? block("Before kick-off", bar3([pm.home, pm.draw, pm.away], hc, ac, names),
      h("p.pop-text", `The model gave ${["a home win", "the draw", "an away win"][res]} ${pct(pm.p_actual)}${shock ? ": one of the round's shocks" : ""}.`)) : null,
    d.xg_verdict ? block("On the chances", bar3([d.xg_verdict.home, d.xg_verdict.draw, d.xg_verdict.away], hc, ac, names),
      h("p.pop-text", m.xg?.[0] != null ? `Expected goals ${num(m.xg[0], 2)} – ${num(m.xg[1], 2)}.` : "")) : null,
    spark ? block("How the odds moved", spark, h("p.pop-note", `${names[0]}'s and ${names[1]}'s chance of winning, kick-off to full time.`)) : null,
    (d.why?.factors?.factors || []).length ? block("What decided it", h("ul.bullets", d.why.factors.factors.slice(0, 4).map((f) => h("li", f)))) : null,
    h("a.btn.primary.pop-go", { href: `#m/${page}` }, "The full analysis", icon("arrow")),
  ];
}
