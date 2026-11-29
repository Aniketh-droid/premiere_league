// The matchday page: the title race as a two-club story, this round's tickets, every club week by week,
// the table, the derbies and the way into every club. Everything is computed from data/index.json and
// data/race.json, so it moves on its own after each round.
import { state, h, json, team, chip, crest, clubColour, pairColours, distinctColours, inkOn, pct, signed, date, icon, sign, note, ball, scoreBug, xpts } from "./core.js";
import { moving, flip, haze } from "./motion.js";
import { stands, roar } from "./stands.js";
import { snd } from "./sound.js";
import { margins, gameStateSection } from "./margins.js";
import { openPop } from "./pop.js";

const G = () => window.gsap;
export const nth = (k) => (k == null ? "–" : `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th"}`);

export function lastRound(IDX) {
  const played = IDX.matches.filter((m) => m.season === IDX.current && m.status === "finished");
  const r = Math.max(...played.map((m) => m.round));
  return { round: r, matches: played.filter((m) => m.round === r) };
}
export function nextRound(IDX) {
  const up = IDX.matches.filter((m) => m.season === IDX.current && m.status !== "finished");
  const r = Math.min(...up.map((m) => m.round));
  return { round: r, matches: up.filter((m) => m.round === r) };
}

/** Each club's results this season, oldest first, as { r: W/D/L, m, gf, ga, home }. */
export function formOf(IDX, season = IDX.current) {
  const out = {};
  for (const m of IDX.matches.filter((x) => x.season === season && x.status === "finished").sort((a, b) => a.date.localeCompare(b.date))) {
    for (const home of [true, false]) {
      const id = home ? m.home : m.away, gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg;
      (out[id] ||= []).push({ r: gf > ga ? "W" : gf === ga ? "D" : "L", m, gf, ga, home, opp: home ? m.away : m.home });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the league: twenty clubs round one trophy

/** A cup, drawn: bowl, handles, stem and plinth, in gold. A generic trophy, not any competition's. */
function trophy() {
  return h("span.trophy", { "aria-hidden": "true", html: `<svg viewBox="0 0 120 150"><defs>
    <linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#8a6516"/><stop offset=".35" stop-color="#f6d77a"/><stop offset=".6" stop-color="#e3b341"/><stop offset="1" stop-color="#7a5711"/></linearGradient>
    <linearGradient id="tb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a2d2c"/><stop offset="1" stop-color="#0d0f0e"/></linearGradient></defs>
    <path d="M30 14h60v6c0 26-12 44-30 48C42 64 30 46 30 20z" fill="url(#tg)"/>
    <path d="M30 22c-14 0-20 8-18 18 2 12 14 18 24 18" fill="none" stroke="url(#tg)" stroke-width="5"/>
    <path d="M90 22c14 0 20 8 18 18-2 12-14 18-24 18" fill="none" stroke="url(#tg)" stroke-width="5"/>
    <path d="M54 68h12l-2 22h-8z" fill="url(#tg)"/><path d="M42 92h36l4 10H38z" fill="url(#tg)"/>
    <rect x="30" y="104" width="60" height="30" rx="3" fill="url(#tg)"/><rect x="36" y="110" width="48" height="18" rx="2" fill="url(#tb)"/>
    <path d="M40 20c2 18 8 30 16 36" fill="none" stroke="#fff6d8" stroke-opacity=".55" stroke-width="3" stroke-linecap="round" class="glint"/></svg>` });
}

function leagueStory(IDX) {
  const P = IDX.projection, tbl = IDX.tables[IDX.current], n = tbl.length;
  const last = lastRound(IDX), next = nextRound(IDX), ko = date(next.matches[0]?.date || IDX.as_of.next_kickoff, true);
  // mid-round the last result and the next fixture share a round number
  const when = last.round === next.round ? `round ${next.round} under way · next game ${ko}` : `after ${last.round} round${last.round === 1 ? "" : "s"} · round ${next.round} kicks off ${ko}`;
  const lead = tbl[0].team_id, cl = clubColour(lead);
  const read = h("div.lo-read", { "aria-live": "polite" });
  const say = (r, i) => read.replaceChildren(
    h("span.lo-pos", nth(i + 1)), h("b.lo-name", team(r.team_id).name),
    h("span.lo-figs", `${r.points} pts · ${r.won}W ${r.drawn}D ${r.lost}L`),
    h("span.lo-odds", h("span", h("small", "Title"), h("b", pct(P.title[r.team_id] || 0))), h("span", h("small", "Top four"), h("b", pct(P.top4[r.team_id] || 0))), h("span", h("small", "Drop"), h("b", pct(P.relegation[r.team_id] || 0)))));
  // the twenty sit round the cup in table order, leaders at the top; the closer to it in the race, the bigger the crest
  const ring = tbl.map((r, i) => {
    const a = -Math.PI / 2 + (i / n) * 2 * Math.PI, size = Math.round(46 + 46 * Math.sqrt(P.title[r.team_id] || 0));
    const x = `${(50 + 45 * Math.cos(a)).toFixed(2)}%`, y = `${(50 + 43 * Math.sin(a)).toFixed(2)}%`;
    return h(`a.lo-club${i < 4 ? ".ucl" : i >= n - 3 ? ".rel" : ""}`, { href: `#club/${r.team_id}`, style: { left: x, top: y }, "data-x": x, "data-y": y,
      vars: { "--c": clubColour(r.team_id) }, "aria-label": `${nth(i + 1)} ${team(r.team_id).name}, ${r.points} points, title ${pct(P.title[r.team_id] || 0)}`,
      onpointerenter: () => say(r, i), onfocus: () => say(r, i) }, crest(r.team_id, size), h("small", i + 1));
  });
  say(tbl[0], 0);
  const top = (obj, k = 3) => Object.entries(obj).map(([t, p]) => [+t, p]).sort((x, y) => y[1] - x[1]).slice(0, k);
  const boot = IDX.season?.awards?.goals?.slice(0, 3) || [];
  const race = (title, href, rows, cls) => h(`a.lo-race.${cls}`, { href }, h("h3", title), h("ol", rows), h("span.lo-go", "Open", icon("arrow")));
  const stand = stands({ colours: [cl, "#e3b341"], text: `TWENTY CLUBS · ONE TROPHY · ${IDX.current} · ${(last.round === next.round ? `ROUND ${next.round} UNDER WAY` : `ROUND ${next.round} KICKS OFF ${ko} UK`).toUpperCase()}`, seed: lead });
  const kick = h("button.btn.flare.ts-kick", { type: "button" }, ball("kick-ball-ic"), "Kick off");
  const section = h("section.ts.lo", { vars: { "--ca": cl, "--cb": "#e3b341" }, "aria-label": "The league" },
    h("div.ts-cone.l", { "aria-hidden": "true" }), h("div.ts-cone.r", { "aria-hidden": "true" }),
    h("div.ts-inner",
      h("p.ts-when", h("i.live-dot"), `Premier League ${IDX.current} · ${when} UK`),
      h("h1.ts-title", h("span", "Twenty clubs."), h("span", "One trophy.")),
      h("div.lo-stage", h("div.lo-cup", trophy(), read), ...ring),
      h("div.lo-races",
        race("The title", `#race/${IDX.current.replace("/", "-")}/title`, top(P.title).map(([t, p]) => h("li", chip(t), h("span", team(t).short), h("b", pct(p)))), "t"),
        race("The drop", `#race/${IDX.current.replace("/", "-")}/releg`, top(P.relegation).map(([t, p]) => h("li", chip(t), h("span", team(t).short), h("b", pct(p)))), "r"),
        boot.length ? race("The Golden Boot", "#players", boot.map((b) => h("li", chip(b.team_id), h("span", b.name), h("b", `${b.now}`, h("small", ` → ${Math.round(b.projected)}`)))), "g") : null),
      h("div.ts-foot", h("div.ts-actions", kick, h("a.btn", { href: `#race/${IDX.current.replace("/", "-")}/title` }, "The season race", icon("arrow"))))),
    stand);
  kick.addEventListener("click", () => { snd("kickoff"); roar(section); entrance(section, true); });
  requestAnimationFrame(() => entrance(section));
  haze(section, cl);
  return section;
}

/** The league arrives: the cup rises, the twenty fly out to their places round it. */
function entrance(section, replay = false) {
  if (!moving()) return;
  const g = G(), tl = g.timeline({ defaults: { ease: "expo.out" } });
  tl.fromTo(section.querySelectorAll(".ts-title span"), { yPercent: 105, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, stagger: 0.12 }, 0)
    .fromTo(section.querySelector(".trophy"), { y: 60, scale: 0.6, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 1.2 }, 0.1)
    .fromTo(section.querySelectorAll(".lo-club"), { left: "50%", top: "50%", scale: 0, opacity: 0 }, { left: (i, el) => el.dataset.x, top: (i, el) => el.dataset.y, scale: 1, opacity: 1, duration: 1.1, stagger: 0.03 }, 0.3)
    .fromTo(section.querySelectorAll(".lo-race"), { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.08 }, 0.7);
  if (!replay) tl.fromTo(section.querySelectorAll(".ts-when, .ts-foot"), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8 }, 0.6);
}

// ---------------------------------------------------------------- this round's tickets

function ticketsSection(IDX) {
  const next = nextRound(IDX);
  const list = [...next.matches].sort((a, b) => a.date.localeCompare(b.date));
  const ticket = (m) => {
    const [hc, ac] = pairColours(m.home, m.away);
    const k = m.pred.indexOf(Math.max(...m.pred));
    return h("li", h("button.ticket", { type: "button", vars: { "--hc": hc, "--ac": ac }, onclick: () => { snd("open"); openPop(m.page); },
      "aria-label": `${team(m.home).name} v ${team(m.away).name}, ${date(m.date, true)} UK. Home ${pct(m.pred[0])}, draw ${pct(m.pred[1])}, away ${pct(m.pred[2])}. Open the preview.` },
      h("span.tk-stub", h("small", "Round"), h("b", m.round), h("span.tk-when", date(m.date, true).replace(" · ", "\n"))),
      h("span.tk-main",
        h("span.tk-teams", h("span.tk-team", chip(m.home), h("b", team(m.home).short)), h("span.tk-v", "v"), h("span.tk-team.a", h("b", team(m.away).short), chip(m.away))),
        h("span.tk-bar", { "aria-hidden": "true" },
          h("i", { style: { flexGrow: m.pred[0] }, vars: { "--c": hc, "--ink": inkOn(hc) } }, h("b", pct(m.pred[0]))),
          h("i.d", { style: { flexGrow: m.pred[1] } }, h("b", pct(m.pred[1]))),
          h("i", { style: { flexGrow: m.pred[2] }, vars: { "--c": ac, "--ink": inkOn(ac) } }, h("b", pct(m.pred[2])))),
        h("span.tk-call", k === 1 ? "Leans to a draw" : `${team(k === 0 ? m.home : m.away).short} favoured`, h("span.tk-open", "Preview", icon("arrowUpRight"))))));
  };
  return h("section.block#round", sign(null, `Round ${next.round} · your tickets`, { href: "#forecast", go: "Every forecast" }),
    h("ol.tickets", list.map(ticket)),
    note("Win, draw and win chances made before kick-off from every earlier Premier League match. Kick-off times are UK time. Tap a ticket for the full preview."));
}

// ---------------------------------------------------------------- every club, week by week

const TAU_W = 1160;
export function bumpSection(IDX, race) {
  const S = race?.[IDX.current];
  if (!S || S.rounds.length < 2) return null;
  const P = IDX.projection, ids = S.teams.map(String);
  const NR = S.rounds.length;
  const rank = Object.fromEntries(ids.map((i) => [i, []]));
  S.rounds.forEach((rd) => {
    [...ids].sort((a, b) => rd.teams[b].pts - rd.teams[a].pts || rd.teams[b].xpts - rd.teams[a].xpts).forEach((id, k) => rank[id].push(k + 1));
  });
  P.table.forEach((r, k) => rank[String(r.team_id)]?.push(k + 1));
  const VW = TAU_W, rowH = 30, top = 46, VH = top + 20 * rowH + 18, X0 = 128, XF = VW - 150, X1 = XF - 150;
  const X = (r) => (r < NR ? X0 + (r * (X1 - X0)) / Math.max(1, NR - 1) : XF);
  const Y = (k) => top + (k - 0.5) * rowH;
  const cols = distinctColours(ids);
  const title = Object.entries(P.title).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const now = (id) => rank[id][NR - 1];
  const presets = [["Title race", title.slice(0, 2)], ["Top four", ids.filter((i) => now(i) <= 4)], ["Bottom three", ids.filter((i) => now(i) >= 18)], ["Clear", []]];
  let sel = presets[0][1].slice();
  const NSs = "http://www.w3.org/2000/svg";
  const s = (tag, attrs, parent) => { const n = document.createElementNS(NSs, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); parent?.appendChild(n); return n; };
  const svg = s("svg", { viewBox: `0 0 ${VW} ${VH}`, class: "bump-svg", role: "img", "aria-label": `League position after every round of ${IDX.current} for all twenty clubs, with the model's projected finish` });
  for (let i = 0; i < 20; i++) if (i % 2) s("rect", { x: 0, y: top + i * rowH, width: VW, height: rowH, class: "bp-band" }, svg);
  for (let r = 0; r <= NR; r++) {
    const x = X(r);
    s("line", { x1: x, x2: x, y1: top - 6, y2: top + 20 * rowH, class: r === NR ? "bp-col fin" : "bp-col" }, svg);
    const t = s("text", { x, y: 24, class: r === NR ? "bp-x fin" : "bp-x", "text-anchor": "middle" }, svg);
    t.textContent = r === NR ? "MODEL FINISH" : r === 0 ? "START" : `R${S.rounds[r].round}`;
  }
  for (const [k, cls, l] of [[4, "ucl", "Champions League"], [17, "rel", "Relegation"]]) {
    s("line", { x1: 0, x2: VW, y1: top + k * rowH, y2: top + k * rowH, class: `bp-zone ${cls}` }, svg);
    const t = s("text", { x: X0 + 6, y: top + k * rowH - 6, class: `bp-zl ${cls}` }, svg); t.textContent = l.toUpperCase();
  }
  const smooth = (pts) => pts.map((p, i) => (i ? (() => { const q = pts[i - 1], mx = (q[0] + p[0]) / 2; return `C${mx} ${q[1]} ${mx} ${p[1]} ${p[0]} ${p[1]}`; })() : `M${p[0]} ${p[1]}`)).join("");
  const lineG = s("g", { class: "bp-lines" }, svg), dotG = s("g", {}, svg);
  const lines = {};
  for (const id of ids) {
    const pts = rank[id].map((k, r) => [+X(r).toFixed(1), +Y(k).toFixed(1)]);
    const g = s("g", { class: "bp-line", "data-id": id, style: `--c:${cols.get(id)}` }, lineG);
    s("path", { d: smooth(pts.slice(0, NR)), class: "bp-solid" }, g);
    s("path", { d: smooth(pts.slice(NR - 1)), class: "bp-dash" }, g);
    pts.slice(0, NR).forEach(([x, y]) => s("circle", { cx: x, cy: y, r: 5, class: "bp-dot" }, g));
    lines[id] = g;
  }
  const cross = s("g", { class: "bp-cross", visibility: "hidden" }, svg);
  const cl = s("line", { y1: top - 6, y2: top + 20 * rowH, class: "bp-cl" }, cross);
  const pill = s("g", {}, cross); s("rect", { x: -26, y: 8, width: 52, height: 22, rx: 11, class: "bp-pill" }, pill);
  const pillT = s("text", { x: 0, y: 23, "text-anchor": "middle", class: "bp-pillt" }, pill);
  const pins = h("div.bp-pins");
  const pinFor = {};
  for (const id of ids) for (const c of [0, NR]) {
    const x = c === NR ? XF + 44 : X0 - 44, k = rank[id][c];
    const b = h("button.bp-pin", { type: "button", style: { left: `${(x / VW) * 100}%`, top: `${(Y(k) / VH) * 100}%` }, vars: { "--c": cols.get(id) },
      "aria-label": `${team(+id).name}: ${c ? "model finish" : "start"} ${nth(k)}. Follow this club.`, onclick: () => toggle(id) }, chip(+id));
    (pinFor[id] ||= []).push(b); pins.append(b);
  }
  const chips = h("div.bp-chips.seg", { role: "group", "aria-label": "Highlight clubs" });
  const reads = h("div.bp-reads", { "aria-live": "polite" });
  const tip = h("div.bp-tip", { hidden: true });
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  function toggle(id) { sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]; paint(); }
  function paint() {
    chips.replaceChildren(...presets.map(([l, set]) => h("button", { type: "button", "aria-pressed": same(sel, set), onclick: () => { sel = set.slice(); paint(); } }, l)));
    const any = sel.length > 0;
    for (const id of ids) {
      const on = sel.includes(id);
      lines[id].classList.toggle("on", on); lines[id].classList.toggle("dim", any && !on);
      if (on) lineG.appendChild(lines[id]);
      for (const b of pinFor[id]) { b.classList.toggle("on", on); b.classList.toggle("dim", any && !on); b.setAttribute("aria-pressed", on); }
    }
    reads.replaceChildren(...(any ? sel.map((id) => h("div.bp-read", { vars: { "--c": cols.get(id) } },
      h("a.bp-rh", { href: `#club/${id}` }, chip(+id), h("b", team(+id).short)),
      h("ol.bp-path", rank[id].map((k, r) => h(`li${r === NR ? ".fin" : ""}`, h("small", r === NR ? "Model" : r ? `R${S.rounds[r].round}` : "Start"), h("b", k)))))) : [h("p.note", "Tap a crest at either end, or a preset, to follow clubs week by week.")]));
  }
  const plot = h("div.bp-plot", svg, pins, tip);
  svg.addEventListener("pointermove", (e) => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    let r = 0, best = 1e9;
    for (let i = 0; i <= NR; i++) { const d = Math.abs(X(i) - p.x); if (d < best) { best = d; r = i; } }
    cross.setAttribute("visibility", "visible");
    cross.setAttribute("transform", `translate(${X(r)} 0)`);
    cl.setAttribute("x1", 0); cl.setAttribute("x2", 0);
    pillT.textContent = r === NR ? "FINISH" : r ? `R${S.rounds[r].round}` : "START";
    const order = [...ids].sort((a, b) => rank[a][r] - rank[b][r]);
    const show = sel.length ? order.filter((i) => sel.includes(i)) : order.slice(0, 4);
    tip.hidden = false;
    tip.replaceChildren(h("b.bp-tip-h", r === NR ? "Model's projected finish" : r ? `After round ${S.rounds[r].round}` : "Before a ball was kicked"),
      ...show.map((id) => h("span.bp-tip-r", h("i", { vars: { "--c": cols.get(id) } }), chip(+id), h("span", team(+id).short), h("b", nth(rank[id][r])),
        r && r < NR ? h("small", `${S.rounds[r].teams[id].pts} pts`) : r === NR ? h("small", `${Math.round(P.table.find((x) => String(x.team_id) === id)?.xpts ?? 0)} pts`) : null)));
    const box = plot.getBoundingClientRect(), fx = (X(r) / VW) * box.width;
    tip.style.left = `${Math.min(box.width - 230, Math.max(0, fx + 14 > box.width - 240 ? fx - 244 : fx + 14))}px`;
  });
  svg.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; });
  paint();
  // the lines draw in once, left to right, on the chart's own curve
  if (moving()) {
    const clip = s("clipPath", { id: "bpclip" }, s("defs", {}, svg));
    const cr = s("rect", { x: 0, y: 0, width: 0, height: VH }, clip);
    lineG.setAttribute("clip-path", "url(#bpclip)");
    new IntersectionObserver((es, o) => { if (!es[0].isIntersecting) return; o.disconnect();
      G().to(cr, { attr: { width: VW }, duration: 1.6, ease: "power2.inOut", onComplete: () => lineG.removeAttribute("clip-path") }); }, { threshold: 0.25 }).observe(svg);
  }
  return h("section.block#weeks", sign(null, "Every club, week by week", { href: `#race/${IDX.current.replace("/", "-")}/title`, go: "Title, top four and drop odds" }),
    h("div.bp-head", chips, h("p.bp-key", h("span.k-solid"), "League position after each round", h("span.k-dash"), "where the model sees them finishing")),
    h("div.bp-scroll", plot), reads,
    note("Positions on points, with ties split by the model's expected points. The last column orders the clubs by the points the season simulation expects them to finish on."));
}

// ---------------------------------------------------------------- the table

const DERBY_NAMES = [
  ["Arsenal", "Tottenham Hotspur", "The North London derby"], ["Liverpool", "Everton", "The Merseyside derby"], ["Manchester City", "Manchester United", "The Manchester derby"],
  ["Newcastle United", "Sunderland", "The Tyne–Wear derby"], ["Brighton & Hove Albion", "Crystal Palace", "The M23 derby"], ["Liverpool", "Manchester United", "The North West derby"],
  ["Leeds United", "Manchester United", "The Roses rivalry"], ["Leeds United", "Hull City", "A Yorkshire derby"], ["Chelsea", "Fulham", "A West London derby"],
  ["Chelsea", "Brentford", "A West London derby"], ["Fulham", "Brentford", "A West London derby"], ["Arsenal", "Chelsea", "A London derby"], ["Aston Villa", "Coventry City", "A Midlands derby"],
  ["Nottingham Forest", "Leeds United", "An old First Division rivalry"], ["Ipswich Town", "Norwich City", "The East Anglian derby"],
];

function tableSection(IDX, managers) {
  const base = IDX.tables[IDX.current], P = IDX.projection, F = formOf(IDX);
  const pos = Object.fromEntries(base.map((r, i) => [r.team_id, i + 1]));
  const xpos = Object.fromEntries(P.table.map((r, i) => [r.team_id, i + 1]));
  const formPts = (t) => (F[t] || []).slice(-5).reduce((a, x) => a + (x.r === "W" ? 3 : x.r === "D" ? 1 : 0), 0);
  const mgr = (t) => managers?.find((m) => m.team_id === t)?.name || "";
  const SORTS = [["table", "The table", (r) => pos[r.team_id]], ["form", "Form", (r) => -formPts(r.team_id) * 100 + pos[r.team_id]], ["goals", "Goals scored", (r) => -r.gf * 100 + pos[r.team_id]],
    ["deserved", "Deserved", (r) => -(r.xpts ?? 0)], ["title", "Title odds", (r) => -(P.title[r.team_id] || 0)], ["drop", "Relegation risk", (r) => -(P.relegation[r.team_id] || 0)]];
  let sort = "table", q = "";
  const body = h("div.lg-body", { role: "rowgroup" });
  const chips = h("div.seg", { role: "group", "aria-label": "Order the table by" });
  const search = h("input.lg-search", { type: "search", placeholder: "Find a club or manager", "aria-label": "Find a club or manager", autocomplete: "off" });
  const odds = (p, cls) => h(`span.lg-odds.${cls}`, h("i", { style: { width: `${Math.max(p * 100, p > 0 ? 3 : 0)}%` } }), h("b", pct(p)));
  const rowEl = (r) => {
    const t = r.team_id, i = pos[t], mv = i - xpos[t];
    const zone = i <= 4 ? "ucl" : i >= base.length - 2 ? "rel" : "";
    return h(`a.lg-row${zone ? "." + zone : ""}`, { href: `#club/${t}`, role: "row", "data-flip-id": t, vars: { "--c": clubColour(t) } },
      h("span.lg-pos", { role: "cell" }, h("span.lg-ball", i)),
      h("span.lg-club", { role: "cell" }, chip(t), h("span.lg-name", h("b", team(t).short), h("small", mgr(t)))),
      h("span.lg-wdl", { role: "cell" }, h("small", "P"), r.played, h("small", "W-D-L"), `${r.won}-${r.drawn}-${r.lost}`),
      h("span.lg-gd", { role: "cell" }, `${r.gf}:${r.ga}`, h("small", signed(r.gd, 0))),
      h("span.lg-form", { role: "cell" }, h("span.form", (F[t] || []).slice(-5).map((x) => h(`i.f${x.r}`, { title: `${x.r === "W" ? "Beat" : x.r === "D" ? "Drew with" : "Lost to"} ${team(x.opp).short} ${x.gf}–${x.ga}` }, x.r)))),
      h("span.lg-pts", { role: "cell" }, h("b", r.points)),
      h("span.lg-xpts", { role: "cell", title: r.xpts == null ? "" : `Their chances deserved ${r.xpts} points: ${Math.abs(r.gap) < 1 ? "about what they have" : `${Math.abs(r.gap).toFixed(1)} ${r.gap > 0 ? "fewer" : "more"} than they have`}` },
        r.xpts == null ? "–" : [h("b", r.xpts.toFixed(0)), h(`small.${r.gap >= 1 ? "up" : r.gap <= -1 ? "down" : "flat"}`, signed(r.gap, 1))]),
      h("span.lg-fin", { role: "cell", title: `The model sees them finishing ${nth(xpos[t])}` }, h(`span.mv.${mv > 0 ? "up" : mv < 0 ? "down" : "flat"}`, mv > 0 ? icon("up") : mv < 0 ? icon("down") : icon("flat")), nth(xpos[t])),
      h("span.lg-p", { role: "cell" }, odds(P.title[t] || 0, "t")),
      h("span.lg-p", { role: "cell" }, odds(P.relegation[t] || 0, "r")));
  };
  function draw(first = false) {
    chips.replaceChildren(...SORTS.map(([k, l]) => h("button", { type: "button", "aria-pressed": k === sort, onclick: () => { sort = k; draw(); } }, l)));
    const f = SORTS.find((x) => x[0] === sort)[2];
    const words = q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
    const hay = (r) => `${team(r.team_id).name} ${team(r.team_id).code} ${mgr(r.team_id)}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const rows = [...base].sort((a, b) => f(a) - f(b)).filter((r) => words.every((w) => hay(r).includes(w)));
    const fill = () => body.replaceChildren(...(rows.length ? rows.flatMap((r, k) => {
      const next = rows[k + 1], out = [rowEl(r)];
      if (sort === "table" && !q && next && pos[r.team_id] === 4) out.push(h("div.lg-line.ucl", { "aria-hidden": "true" }, h("span", "Champions League")));
      if (sort === "table" && !q && next && pos[r.team_id] === base.length - 3) out.push(h("div.lg-line.rel", { "aria-hidden": "true" }, h("span", "Relegation")));
      return out;
    }) : [h("p.note", `No club or manager matches “${q}”.`)]));
    first || !moving() ? fill() : flip(body, fill, { selector: ".lg-row", duration: 0.6 });
  }
  search.addEventListener("input", () => { q = search.value.trim(); draw(); });
  draw(true);
  const M = IDX.model.backtest_pooled;
  return h("section.block#table", sign(null, `The table`, { href: `#race/${IDX.current.replace("/", "-")}/title`, go: "Season race" }),
    h("div.lg-tools", chips, h("label.lg-find", icon("search"), search)),
    h("div.lg", { role: "table", "aria-label": `Premier League table ${IDX.current}` },
      h("div.lg-head", { role: "row" }, ["Pos", "Club", "Played", "Goals", "Last five", "Pts", "Deserved", "Model finish", "Title", "Drop"].map((x) => h("span", { role: "columnheader" }, x))),
      body),
    h("p.note", `Tap a club for its page. Odds come from 5,000 simulations of every remaining fixture; the model behind them is tested on ${M.n.toLocaleString("en-GB")} past matches (ranked probability score ${M.model_rps.toFixed(3)}, against ${M.market_rps.toFixed(3)} for Pinnacle's closing odds; lower is better). `,
      h("a", { href: "#data" }, "Calibration and sources"), "."),
    deservedCard(base));
}

/** What the Deserved column means, in three steps and the two clubs it flatters and wrongs most. */
function deservedCard(base) {
  const x = base.filter((r) => r.xpts != null).sort((a, b) => b.gap - a.gap);
  if (x.length < 2) return null;
  const top = Math.max(...x.map((r) => Math.max(r.points, r.xpts)), 1);
  const ex = (r) => h("div.dsv-row", { vars: { "--c": clubColour(r.team_id) } },
    h("a.dsv-club", { href: `#club/${r.team_id}` }, chip(r.team_id), h("b", team(r.team_id).short)),
    h("span.dsv-bars", h("span", h("small", "Has"), h("i", { style: { width: `${(r.points / top) * 100}%` } }), h("b", r.points)),
      h("span.x", h("small", "Deserved"), h("i", { style: { width: `${(r.xpts / top) * 100}%` } }), h("b", r.xpts.toFixed(1)))),
    h(`b.dsv-gap.${r.gap >= 0 ? "up" : "down"}`, signed(r.gap, 1)));
  return h("div.card.dsv",
    h("h3.card-title", "What “Deserved” means"),
    h("ol.dsv-steps",
      h("li", h("b", "Replay every shot"), "Each shot has an xG: the chance a shot like it goes in. Replay each match with every shot going in at exactly that chance, and work out how often each side would have won, drawn and lost."),
      h("li", h("b", "Count the points"), "Three for each replayed win, one for each draw, averaged: that is what the match was worth. Add them up over the season for the Deserved column."),
      h("li", h("b", "The gap is mostly luck"), "Above it (+): finishing or goalkeeping beyond the chances, and the odd bounce. Below it (−): the reverse. Halfway through a season the deserved table predicts the second half better than the real one does.")),
    h("div.dsv-ex", h("p.dsv-h", "Most flattered, and most hard done by"), ex(x[0]), ex(x[x.length - 1])));
}

// ---------------------------------------------------------------- derbies

function derbySection(IDX) {
  const byName = Object.fromEntries(Object.values(IDX.teams).map((t) => [t.name, t.id]));
  const inLeague = new Set(IDX.tables[IDX.current].map((r) => r.team_id));
  const cards = [];
  for (const [a, b, name] of DERBY_NAMES) {
    const A = byName[a], B = byName[b];
    if (!inLeague.has(A) || !inLeague.has(B)) continue;
    const games = IDX.matches.filter((m) => m.season === IDX.current && ((m.home === A && m.away === B) || (m.home === B && m.away === A))).sort((x, y) => x.date.localeCompare(y.date));
    const played = games.filter((m) => m.status === "finished"), next = games.find((m) => m.status !== "finished");
    const m = next || played[played.length - 1];
    if (!m) continue;
    cards.push({ name, m, next: !!next });
    if (cards.length >= 6) break;
  }
  if (!cards.length) return null;
  return h("section.block#derbies", sign(null, "Derbies"),
    h("ol.derbies", cards.map(({ name, m, next }) => {
      const [hc, ac] = pairColours(m.home, m.away);
      return h("li", h("a.derby-card", { href: `#m/${m.page}`, vars: { "--hc": hc, "--ac": ac } },
        h("span.dc-name", name),
        h("span.dc-face", crest(m.home, 76, "dc-crest h"), next ? h("span.dc-v", "v") : h("b.dc-score", `${m.hg}–${m.ag}`), crest(m.away, 76, "dc-crest a")),
        h("span.dc-teams", `${team(m.home).short} v ${team(m.away).short}`),
        next ? h("span.dc-when", `${date(m.date, true)} UK`, h("span.dc-odds", h("i", { style: { flexGrow: m.pred[0] } }), h("i.d", { style: { flexGrow: m.pred[1] } }), h("i.aw", { style: { flexGrow: m.pred[2] } })),
          h("small", `${team(m.home).code} ${pct(m.pred[0])} · draw ${pct(m.pred[1])} · ${team(m.away).code} ${pct(m.pred[2])}`))
          : h("span.dc-when", `Played ${date(m.date)} · round ${m.round}`)));
    })),
    note("Rivalries as listed in the club notes; London clubs not on the list still count as a London derby on match pages."));
}

// ---------------------------------------------------------------- choose your club

export function honeycomb(IDX) {
  const tbl = IDX.tables[IDX.current];
  return h("ol.honey", tbl.map((r, i) => h("li", h("a.hex", { href: `#club/${r.team_id}`, vars: { "--c": clubColour(r.team_id), "--c2": team(r.team_id).hex2 || "#fff" },
    "aria-label": `${team(r.team_id).name}, ${nth(i + 1)}` },
    h("span.hex-in", crest(r.team_id, 64), h("b", team(r.team_id).short), h("small", nth(i + 1)))))));
}

export async function renderHome(main, liveDesk) {
  const IDX = state.IDX;
  let desk = null, M = null;
  try { [desk, M] = await Promise.all([json("data/desk.json"), margins()]); } catch { /* optional extras */ }
  const last = lastRound(IDX);
  main.replaceChildren(
    leagueStory(IDX),
    h("div.results-strip", h("div.rs-inner", h("span.strip-label", `Results · round ${last.round}`), h("div.bugs", last.matches.map((m) => scoreBug(m))), h("a.rs-all", { href: "#results" }, "Every result", icon("arrow")))),
    liveDesk,
    h("div.page", ticketsSection(IDX), tableSection(IDX, desk?.managers), gameStateSection(IDX, M), derbySection(IDX)));
}
