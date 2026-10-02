// MATCHTEXT: shell, router, search and the home page.
import { state, h, json, team, chip, clubColour, distinctColours, pct, num, signed, date, seasonShort, xpts, icon, sign, lowerThird, scoreBug, note, inkOn, ball, loading } from "./core.js";
import * as C from "./charts.js";
import { renderMatch } from "./match.js";
import { liveIndex, liveCells, showable } from "./live.js";
import { initMotion, reveal, scrollTop, stingerIn, stingerOut, haze, flip, moving, countUp } from "./motion.js";
import { renderForecast, renderRace, renderTactics, renderPlayers, renderManagers, renderData } from "./screens.js";

const SECTORS = [
  ["", "01", "Matchday"], ["forecast", "02", "Forecasts"], ["race", "03", "Season race"],
  ["tactics", "04", "Tactics"], ["players", "05", "Players"], ["managers", "06", "Managers"], ["data", "07", "Data"],
];

// ---------------------------------------------------------------- shell

function shell() {
  const nav = h("nav.sectors", { "aria-label": "Sections" },
    SECTORS.map(([route, n, label]) => h("a.sector", { href: `#${route || "/"}`, "data-route": route },
      h("span.sector-num", n), h("span.sector-label", label))));
  const find = h("button.find-open", { type: "button", onclick: openSearch, "aria-label": "Find a match or player" }, icon("search"), h("span", "Find"));
  return h("header.top",
    h("div.top-inner",
      h("a.brand", { href: "#/" }, h("span.brand-mark", "MT"), h("span.brand-name", "MATCHTEXT"), h("span.brand-sub", "Premier League analysis desk")),
      nav, find),
    h("div.status", { id: "status" }));
}

function markSector(route) {
  for (const a of document.querySelectorAll(".sector")) a.toggleAttribute("aria-current", a.dataset.route === route);
}

// ---------------------------------------------------------------- search

let searchEl = null;
function openSearch() {
  if (!searchEl) {
    const input = h("input.find-input", { type: "search", placeholder: "Arsenal Chelsea, Saka, 25/26…", autocomplete: "off", "aria-label": "Search matches and players" });
    const results = h("div.find-results", { role: "listbox" });
    const close = () => { searchEl.hidden = true; document.body.classList.remove("locked"); };
    searchEl = h("div.find", { role: "dialog", "aria-modal": "true", "aria-label": "Find", hidden: true, onclick: (e) => { if (e.target === searchEl) close(); } },
      h("div.find-panel",
        h("div.find-bar", icon("search"), input, h("button.find-close", { type: "button", onclick: close, "aria-label": "Close search" }, icon("close"))),
        results));
    searchEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return close();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const rows = [...results.querySelectorAll(".find-row")];
      if (!rows.length) return;
      e.preventDefault();
      const i = rows.indexOf(document.activeElement);
      const next = e.key === "ArrowDown" ? (i < 0 ? 0 : Math.min(rows.length - 1, i + 1)) : i <= 0 ? -1 : i - 1;
      (next < 0 ? input : rows[next]).focus();
    });
    input.addEventListener("input", () => runSearch(input.value, results, close));
    document.body.appendChild(searchEl);
    searchEl._input = input;
    runSearch("", results, close);
  }
  searchEl.hidden = false;
  document.body.classList.add("locked");
  searchEl._input.focus();
  searchEl._input.select();
}

const norm = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

async function runSearch(q, host, close) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return host.replaceChildren(note("Type a club, two clubs, a season (25/26), a player or a manager. Arrow keys move through results."));
  const IDX = state.IDX;
  const hay = (m) => norm(`${team(m.home).name} ${team(m.home).code} ${team(m.away).name} ${team(m.away).code} ${m.season} ${seasonShort(m.season)} ${date(m.date)}`);
  const hits = IDX.matches.filter((m) => words.every((w) => hay(m).includes(w))).slice(-30).reverse();
  const current = new Set(IDX.tables[IDX.current].map((r) => r.team_id));
  const clubs = Object.values(IDX.teams).filter((t) => current.has(t.id) && words.every((w) => norm(`${t.name} ${t.code}`).includes(w))).slice(0, 4);
  let players = [], managers = [];
  try { players = (await json("data/players.json")).players.filter((p) => words.every((w) => norm(p.name).includes(w))).slice(0, 5); } catch { /* optional */ }
  try { managers = (await json("data/desk.json")).managers.filter((m) => words.every((w) => norm(m.name).includes(w))).slice(0, 3); } catch { /* optional */ }
  const row = (m) => h("a.find-row", { href: `#m/${m.page}`, onclick: close },
    h("span.find-date", date(m.date)), chip(m.home), h("span.find-score", m.status === "finished" ? `${m.hg}–${m.ag}` : "v"), chip(m.away),
    h("span.find-names", `${team(m.home).short} v ${team(m.away).short}`), h("span.find-style", m.status === "finished" ? "Result" : "Forecast"));
  const groups = {};
  for (const m of hits) (groups[m.season] ||= []).push(m);
  host.replaceChildren(...[
    ...(clubs.length ? [h("h3.find-group", "Clubs"), ...clubs.map((t) => h("a.find-row", { href: `#tactics/${t.id}`, onclick: close }, chip(t.id), h("span.find-names", t.name), h("span.find-style", "Style radar")))] : []),
    ...(players.length ? [h("h3.find-group", "Players"), ...players.map((p) => h("a.find-row", { href: `#players/${p.player_id}`, onclick: close },
      h("span.find-date", p.pos), chip(p.team_id), h("span.find-names", p.name), h("span.find-style", `Card ${p.card?.overall ?? ""}`)))] : []),
    ...(managers.length ? [h("h3.find-group", "Managers"), ...managers.map((m) => h("a.find-row", { href: `#managers/${m.coach_id}`, onclick: close },
      chip(m.team_id), h("span.find-names", m.name), h("span.find-style", `${m.ppg.toFixed(2)} pts/game`)))] : []),
    ...Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0])).flatMap(([s, ms]) => [
      h("h3.find-group", "Matches ", h("span.season-tag", { "data-now": s === IDX.current ? "" : null }, s)), ...ms.map(row)]),
    !hits.length && !players.length && !clubs.length && !managers.length ? note("Nothing found. Try a club's name or code (ARS, MCI), a season like 25/26, a player or a manager.") : null].filter(Boolean));
}

// ---------------------------------------------------------------- home

function lastRound(IDX) {
  const played = IDX.matches.filter((m) => m.season === IDX.current && m.status === "finished");
  const r = Math.max(...played.map((m) => m.round));
  return { round: r, matches: played.filter((m) => m.round === r) };
}
function nextRound(IDX) {
  const up = IDX.matches.filter((m) => m.season === IDX.current && m.status !== "finished");
  const r = Math.min(...up.map((m) => m.round));
  return { round: r, matches: up.filter((m) => m.round === r) };
}

function tableFlatters(IDX) {
  const acc = {};
  for (const m of IDX.matches) {
    if (m.season !== IDX.current || m.status !== "finished" || !m.xg || m.xg[0] == null) continue;
    (acc[m.home] ||= { pts: 0, x: 0 }); (acc[m.away] ||= { pts: 0, x: 0 });
    acc[m.home].pts += m.hg > m.ag ? 3 : m.hg === m.ag ? 1 : 0;
    acc[m.away].pts += m.ag > m.hg ? 3 : m.hg === m.ag ? 1 : 0;
    acc[m.home].x += xpts(m.xg[0], m.xg[1]);
    acc[m.away].x += xpts(m.xg[1], m.xg[0]);
  }
  const rows = Object.entries(acc).map(([t, v]) => ({ team_id: +t, pts: v.pts, x: v.x, gap: v.pts - v.x }));
  rows.sort((a, b) => b.gap - a.gap);
  return { over: rows[0], under: rows[rows.length - 1] };
}

/** Hover card on a title-race segment: the club's whole projection in one line. */
function segTip(seg, t, IDX) {
  seg.parentElement.querySelector(".race-seg-tip")?.remove();
  const P = IDX.projection, row = IDX.tables[IDX.current].find((r) => r.team_id === t);
  const tip = h("span.race-seg-tip", h("b", team(t).name),
    `Title ${pct(P.title[t] || 0)} · top four ${pct(P.top4[t] || 0)}`, h("br"), row ? `${row.points} pts from ${row.played} games · heading for ${Math.round(P.table.find((x) => x.team_id === t)?.xpts ?? 0)}` : "");
  tip.style.left = `${Math.min(seg.offsetLeft, seg.parentElement.clientWidth - 280)}px`;
  seg.parentElement.append(tip);
  if (moving()) window.gsap.from(tip, { y: 6, opacity: 0, duration: 0.25, ease: "power2.out" });
}

/** The live desk: a broadcast strip of channels (table, the round, results, stars, the race, tactics)
 *  that advances on its own, pauses under the pointer or focus, and can be picked directly. */
function liveDesk(IDX, next, last, title) {
  const tbl = IDX.tables[IDX.current], P = IDX.projection, Dk = IDX.desk || {};
  const form = {};
  for (const m of IDX.matches.filter((x) => x.season === IDX.current && x.status === "finished").sort((a, b) => a.date.localeCompare(b.date))) {
    (form[m.home] ||= []).push(m.hg > m.ag ? "W" : m.hg === m.ag ? "D" : "L");
    (form[m.away] ||= []).push(m.ag > m.hg ? "W" : m.hg === m.ag ? "D" : "L");
  }
  const cell = (href, ...kids) => h(href ? "a.ld-cell" : "div.ld-cell", href ? { href } : {}, ...kids);
  const slab = (t) => h("span.ld-slab", { vars: { "--c": clubColour(t), "--ink": inkOn(clubColour(t)) } }, team(t).code);
  const row = (r, i) => cell(`#tactics/${r.team_id}`, h("span.ld-pos", i + 1), slab(r.team_id),
    h("span.ld-main", h("b", `${r.points} pts`), h("small", `${signed(r.gd, 0)} · `, h("span.ld-form", (form[r.team_id] || []).slice(-3).map((f) => h(`i.f${f}`, f))))));
  const G = IDX.season?.awards?.goals?.[0];
  const channels = [
    ["Table", () => [...tbl.slice(0, 6).map(row), h("span.ld-gap", "…"), ...tbl.slice(-3).map((r) => row(r, tbl.indexOf(r)))]],
    [`Round ${next.round}`, () => next.matches.map((m) => { const k = m.pred[0] >= m.pred[2] ? 0 : 2;
      return cell(`#m/${m.page}`, h("span.ld-main", h("b", `${team(m.home).code} v ${team(m.away).code}`), h("small", `${date(m.date, true).split(" ").slice(0, 1)} · ${team(k ? m.away : m.home).code} ${pct(m.pred[k])}`)),
        h("span.ld-bar", h("i", { style: { flexGrow: m.pred[0] }, vars: { "--c": clubColour(m.home) } }), h("i.d", { style: { flexGrow: m.pred[1] } }), h("i", { style: { flexGrow: m.pred[2] }, vars: { "--c": clubColour(m.away) } }))); })],
    [`Results R${last.round}`, () => last.matches.map((m) => cell(`#m/${m.page}`, h("span.ld-ft", "FT"), h("span.ld-main", h("b", `${team(m.home).code} ${m.hg}–${m.ag} ${team(m.away).code}`), m.upset ? h("small.ld-shock", "Shock") : h("small", `xG ${m.xg ? `${num(m.xg[0], 1)}–${num(m.xg[1], 1)}` : "–"}`))))],
    ["Stars", () => (Dk.leaders || []).map((x) => cell(`#players/${x.player_id}`, slab(x.team_id), h("span.ld-main", h("small.ld-k", x.what), h("b", x.name), h("small", x.value))))],
    ["Title race", () => [...title.slice(0, 4).map((r) => cell(`#race/${IDX.current.replace("/", "-")}/title`, slab(r.t), h("span.ld-main", h("small.ld-k", "Title"), h("b", pct(r.p)), h("small", `top four ${pct(P.top4[r.t] || 0)}`)))),
      ...Object.entries(P.relegation).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t, p]) => cell("#race", slab(+t), h("span.ld-main", h("small.ld-k", "Drop"), h("b", pct(p)), h("small", "to go down")))),
      G ? cell(`#players/${G.player_id}`, slab(G.team_id), h("span.ld-main", h("small.ld-k", "Golden Boot"), h("b", G.name), h("small", `${G.now} now · on course for ${Math.round(G.projected)} · ${pct(G.p_win)}`))) : null]],
    ["Tactics", () => [
      Dk.rogue ? cell(`#m/${Dk.rogue.page}`, slab(Dk.rogue.team_id), h("span.ld-main", h("small.ld-k", "Went rogue"), h("b", `${team(Dk.rogue.team_id).short} ${Dk.rogue.what}`), h("small", `${Dk.rogue.result} ${Dk.rogue.score} v ${team(Dk.rogue.opp).code}`))) : null,
      Dk.duo ? cell(`#players/${Dk.duo.a}`, slab(Dk.duo.team_id), h("span.ld-main", h("small.ld-k", "Best partnership"), h("b", `${Dk.duo.a_name.split(" ").slice(-1)} + ${Dk.duo.b_name.split(" ").slice(-1)}`), h("small", `${signed(Dk.duo.chemistry, 2)} xG/90 together · ${Dk.duo.goal_links} goals combined`))) : null,
      cell("#tactics", h("span.ld-main", h("small.ld-k", "Round in tactics"), h("b", "Shapes, rogues, surprises"), h("small", "open the tactics desk"))),
    ].filter(Boolean)],
  ].filter(([, f]) => f().length);
  let at = 0, timer = null, paused = false, liveLI = null;
  const tabs = h("div.ld-tabs", { role: "tablist", "aria-label": "Live desk channels" });
  const body = h("div.ld-body", { role: "tabpanel", "aria-live": "off" });
  const DUR = 7;
  let prog = null;
  function show(i, user = false) {
    at = (i + channels.length) % channels.length;
    tabs.querySelectorAll("button").forEach((b, k) => { b.setAttribute("aria-selected", k === at); b.tabIndex = k === at ? 0 : -1; });
    body.replaceChildren(...channels[at][1]());
    if (moving()) window.gsap.from(body.children, { clipPath: "inset(0 100% 0 0)", duration: 0.55, ease: "expo.out", stagger: 0.045, clearProps: "clipPath" });
    run(user);
  }
  function run(user) {
    prog?.kill();
    const bar = tabs.querySelectorAll(".ld-prog")[at];
    tabs.querySelectorAll(".ld-prog").forEach((b) => (b.style.transform = "scaleX(0)"));
    if (!moving()) return;
    prog = window.gsap.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: user ? DUR * 1.6 : DUR, ease: "none", onComplete: () => show(at + 1) });
    if (paused) prog.pause();
  }
  channels.forEach(([label]) => tabs.append(h("button.ld-tab", { type: "button", role: "tab", onclick: (e) => show([...tabs.children].indexOf(e.currentTarget), true),
    onkeydown: (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); show(at + (e.key === "ArrowRight" ? 1 : -1), true); tabs.children[at].focus(); } } },
    h("span", label), h("i.ld-prog"))));
  const el = h("section.live-desk", { "aria-label": "Live desk" },
    h("div.ld-inner",
      h("div.ld-head", h("span.ld-tag", h("i.ld-dot"), "Live desk"), tabs),
      body));
  const hold = (v) => { paused = v; v ? prog?.pause() : prog?.resume(); };
  el.addEventListener("pointerenter", () => hold(true)); el.addEventListener("pointerleave", () => hold(false));
  el.addEventListener("focusin", () => hold(true)); el.addEventListener("focusout", () => hold(false));
  requestAnimationFrame(() => show(0));
  // a "Live now" channel leads whenever the live job has matches on; re-read every minute
  const addLive = async (tick = false) => {
    if (tick && !el.isConnected) return clearInterval(poll);
    const LI = await liveIndex();
    const fresh = LI && LI.matches?.length && (LI.matches.some((x) => x.mode === "demo") || Date.now() - Date.parse(LI.updated) < 30 * 60 * 1000);
    const has = channels[0]?.[0] === "Live now";
    liveLI = LI;
    if (fresh && !has) {
      channels.unshift(["Live now", () => liveCells(liveLI)]);
      tabs.prepend(h("button.ld-tab.live", { type: "button", role: "tab", onclick: (e) => show([...tabs.children].indexOf(e.currentTarget), true) }, h("i.live-dot"), h("span", "Live now"), h("i.ld-prog")));
      show(0, true);
    } else if (!fresh && has) {
      channels.shift(); tabs.firstElementChild.remove(); show(0);
    } else if (fresh && at === 0) body.replaceChildren(...liveCells(liveLI));
  };
  const poll = setInterval(() => addLive(true), 60000);
  requestAnimationFrame(() => addLive());
  return el;
}

/** The kick-off: pitch lines draw themselves, the ball rolls off the centre spot into the title race. */
function kickoff(section) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bar = section.querySelector(".race-bar");
  if (reduce) { section.classList.add("kicked"); return; }
  const spot = section.querySelector(".kick-spot"), b = section.querySelector(".kick-ball");
  requestAnimationFrame(() => {
    const host = section.getBoundingClientRect(), s0 = spot.getBoundingClientRect(), t = bar.getBoundingClientRect();
    const x0 = s0.left + s0.width / 2 - host.left - 14, y0 = s0.top + s0.height / 2 - host.top - 14;
    const x1 = t.left - host.left - 6, y1 = t.top + t.height / 2 - host.top - 14;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    b.style.opacity = "1";
    const roll = b.animate([
      { transform: `translate(${x0}px, ${y0}px) rotate(0deg)` },
      { transform: `translate(${x1}px, ${y1}px) rotate(${-(dist / (Math.PI * 28)) * 360}deg)` },
    ], { duration: 1100, delay: 900, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)", fill: "forwards" });
    roll.onfinish = () => {
      section.classList.add("kicked");
      setTimeout(() => section.querySelectorAll(".race-seg span").forEach((el) => countUp(el, { duration: 0.9 })), 300);
      b.animate([{ opacity: 1, transform: `translate(${x1}px, ${y1}px) scale(1)` }, { opacity: 0, transform: `translate(${x1}px, ${y1}px) scale(0.4)` }],
        { duration: 260, fill: "forwards", easing: "ease-in" });
    };
  });
}

function hero(IDX) {
  const title = Object.entries(IDX.projection.title).map(([t, p]) => ({ t: +t, p })).sort((a, b) => b.p - a.p);
  const releg = Object.entries(IDX.projection.relegation).map(([t, p]) => ({ t: +t, p })).sort((a, b) => b.p - a.p);
  const [lead, second] = title;
  const next = nextRound(IDX), last = lastRound(IDX);
  const fav = next.matches.map((m) => {
    const k = m.pred[0] >= m.pred[2] ? 0 : 2;
    return { m, p: m.pred[k], fav: k === 0 ? m.home : m.away, opp: k === 0 ? m.away : m.home };
  }).sort((a, b) => b.p - a.p)[0];
  const closest = [...next.matches].sort((a, b) => Math.max(...a.pred) - Math.max(...b.pred))[0];
  const tight = second && lead.p - second.p < 0.15;
  const race = title.slice(0, 4);
  const rc = distinctColours(race.map((r) => r.t));
  const rest = Math.max(0.03, 1 - race.reduce((a, r) => a + r.p, 0));

  const art = h("div.kick-art", { "aria-hidden": "true", html:
    '<svg viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice"><g class="kick-lines" fill="none">'
    + '<line x1="400" y1="-20" x2="400" y2="820" pathLength="1"/><circle cx="400" cy="400" r="150" pathLength="1"/>'
    + '<rect x="620" y="210" width="220" height="380" pathLength="1"/><rect x="740" y="310" width="100" height="180" pathLength="1"/>'
    + '<path d="M620 330 A 150 150 0 0 0 620 470" pathLength="1"/></g></svg>' },
    h("span.kick-spot"));
  const section = h("section.kick", { "aria-label": "The model sees" },
    art, ball("kick-ball"),
    h("div.kick-inner",
      h("div.kick-main",
        h("h1.kick-title",
          h("span.kick-lead", "The model sees"),
          tight ? [h("span.kick-line", `${team(lead.t).short} ${pct(lead.p)}`), h("span.kick-line.dim", `${team(second.t).short} ${pct(second.p)}`)]
            : [h("span.kick-line", team(lead.t).short), h("span.kick-line.dim", `${pct(lead.p)} for the title`)]),
        h("p.kick-read", tight
          ? `Two clubs, one title. After ${last.round} rounds ${team(lead.t).name} and ${team(second.t).name} win the league in ${pct(lead.p + second.p)} of 5,000 simulated seasons.`
          : `${team(lead.t).name} win the league in ${pct(lead.p)} of 5,000 simulated seasons; ${team(second.t).name} are next on ${pct(second.p)}.`),
        h("p.bar-label", "Chance of winning the league"),
        h("div.race-bar", { role: "img", "aria-label": `Chance of winning the league: ${race.map((r) => `${team(r.t).name} ${pct(r.p)}`).join(", ")}, the rest of the league ${pct(rest)}` },
          race.map((r, i) => h("span.race-seg", { style: { flexGrow: Math.max(r.p, 0.05) }, vars: { "--c": rc.get(String(r.t)), "--ink": inkOn(rc.get(String(r.t))), "--i": i },
            onpointerenter: (e) => segTip(e.currentTarget, r.t, IDX), onpointerleave: (e) => e.currentTarget.parentElement.querySelector(".race-seg-tip")?.remove() },
            h("b", team(r.t).code), h("span", pct(r.p)))),
          h("span.race-seg.rest", { style: { flexGrow: rest }, vars: { "--i": race.length } }, h("b", "Others"), h("span", pct(rest)))),
        h("div.kick-actions",
          h("a.btn.primary", { href: `#race/${IDX.current.replace("/", "-")}/title` }, "Watch the season race", icon("arrow")),
          h("a.btn.ghost", { href: "#forecast" }, `Round ${next.round} forecasts`, icon("arrow")))),
      h("div.kick-calls", h("p.calls-label", "Forecasts for round ", String(next.round)),
        fav && lowerThird("Surest call", `${team(fav.fav).short} to beat ${team(fav.opp).short}`, `${pct(fav.p)} · ${date(fav.m.date, true)} UK`, { colour: clubColour(fav.fav), href: `#m/${fav.m.page}` }),
        closest && lowerThird("Closest call", `${team(closest.home).short} v ${team(closest.away).short}`, `${pct(closest.pred[0])} · ${pct(closest.pred[1])} draw · ${pct(closest.pred[2])}`, { href: `#m/${closest.page}` }),
        releg[0] && lowerThird("Trapdoor", `${team(releg[0].t).short} ${pct(releg[0].p)} to go down`, `then ${team(releg[1].t).short} ${pct(releg[1].p)}, ${team(releg[2].t).short} ${pct(releg[2].p)}`, { colour: clubColour(releg[0].t), href: "#race" }))),
    h("div.kick-results",
      h("span.strip-label", `Results · round ${last.round}`),
      h("div.bugs", last.matches.map((m) => scoreBug(m)))));
  requestAnimationFrame(() => kickoff(section));
  haze(section, rc.get(String(lead.t)));
  return [section, liveDesk(IDX, next, last, title)];
}

function weekendSection(IDX) {
  const next = nextRound(IDX);
  return h("section.block", { id: "weekend" },
    sign("01.1", `Forecasts · round ${next.round}`, { href: "#forecast", go: "Forecast terminal" }),
    h("ol.fixtures", next.matches.map((m) => h("li", h("a.fixture", { href: `#m/${m.page}` },
      h("span.fx-when", date(m.date, true)),
      h("span.fx-team.h", h("span", team(m.home).short), chip(m.home)),
      h("span.fx-probs", { role: "img", "aria-label": `Home ${pct(m.pred[0])}, draw ${pct(m.pred[1])}, away ${pct(m.pred[2])}` },
        h("i", { style: { flexGrow: m.pred[0] }, vars: { "--c": clubColour(m.home) } }, h("b", pct(m.pred[0]))),
        h("i.draw", { style: { flexGrow: m.pred[1] } }, h("b", pct(m.pred[1]))),
        h("i", { style: { flexGrow: m.pred[2] }, vars: { "--c": clubColour(m.away) } }, h("b", pct(m.pred[2])))),
      h("span.fx-team.a", chip(m.away), h("span", team(m.away).short)))))),
    note("The model's home win, draw and away win chances, made before kick-off from every earlier Premier League match. Kick-off times UK."));
}

function tableSection(IDX) {
  const base = IDX.tables[IDX.current];
  const P = IDX.projection;
  const form = {};
  for (const m of IDX.matches.filter((x) => x.season === IDX.current && x.status === "finished").sort((a, b) => a.date.localeCompare(b.date))) {
    (form[m.home] ||= []).push(m.hg > m.ag ? "W" : m.hg === m.ag ? "D" : "L");
    (form[m.away] ||= []).push(m.ag > m.hg ? "W" : m.hg === m.ag ? "D" : "L");
  }
  const odds = (p, cls) => h(`span.odds.${cls}`, h("i", { style: { width: `${Math.max(p * 100, p > 0 ? 2 : 0)}%` } }), h("b", pct(p)));
  const M = IDX.model.backtest_pooled;
  const pos = Object.fromEntries(base.map((r, i) => [r.team_id, i + 1]));
  const COLS = [["pos", "#", (r) => pos[r.team_id], 1], ["played", "P", (r) => r.played, -1], ["gd", "GD", (r) => r.gd, -1], ["points", "Pts", (r) => pos[r.team_id], 1],
    ["title", "Title", (r) => P.title[r.team_id] || 0, -1], ["top4", "Top four", (r) => P.top4[r.team_id] || 0, -1], ["releg", "Drop", (r) => P.relegation[r.team_id] || 0, -1]];
  let sortKey = "points", dir = 1;
  const body = h("tbody"), head = h("tr");
  const th = (key, label, cls = "") => {
    const b = h("button.th-sort", { type: "button", onclick: () => { if (sortKey === key) dir = -dir; else { sortKey = key; dir = 1; } draw(); } }, label);
    return h(`th${cls}`, { scope: "col", "data-k": key }, b);
  };
  head.append(th("pos", "#"), h("th.l", { scope: "col" }, "Club"), th("played", "P"), th("gd", "GD"), th("points", "Pts"),
    h("th.l.hide-s", { scope: "col" }, "Form", h("small.th-note", "oldest → latest")), th("title", "Title", ".l"), th("top4", "Top four", ".l.hide-s"), th("releg", "Drop", ".l"));
  function draw(first = false) {
    const [, , get, natural] = COLS.find((c) => c[0] === sortKey);
    const rows = [...base].sort((a, b) => natural * dir * (get(a) - get(b)));
    for (const c of head.querySelectorAll("th[data-k]")) {
      const on = c.dataset.k === sortKey;
      c.setAttribute("aria-sort", on ? ((natural * dir > 0) ? "ascending" : "descending") : "none");
      c.classList.toggle("sorted", on);
    }
    const fill = () => body.replaceChildren(...rows.map((r) => { const i = pos[r.team_id] - 1; return h(`tr${i < 4 ? ".ucl" : i >= base.length - 3 ? ".rel" : ""}`, { "data-flip-id": r.team_id },
      h("td.pos", i + 1), h("td.l", h("a.club", { href: `#tactics/${r.team_id}` }, chip(r.team_id), h("span", team(r.team_id).short))),
      h("td", r.played), h("td", signed(r.gd, 0)), h("td.pts", r.points),
      h("td.l.hide-s", h("span.form", (form[r.team_id] || []).slice(-5).map((f) => h(`i.f${f}`, f)))),
      h("td.l", odds(P.title[r.team_id] || 0, "t")), h("td.l.hide-s", odds(P.top4[r.team_id] || 0, "c")), h("td.l", odds(P.relegation[r.team_id] || 0, "r"))); }));
    fill();
    if (!first && moving()) window.gsap.from(body.children, { opacity: 0, x: -14, duration: 0.45, ease: "expo.out", stagger: 0.022, clearProps: "opacity,transform" });   // the table re-deals in its new order
  }
  draw(true);
  return h("section.block", { id: "table" },
    sign("01.2", `The table · ${IDX.current}`, { href: `#race/${IDX.current.replace("/", "-")}/title`, go: "Season race" }),
    h("div.table-wrap", h("table.league", h("thead", head), body)),
    h("p.note", `Tap a column to sort; tap a club for its style radar. Chances from 5,000 simulations of every remaining fixture. The model behind them is tested on ${M.n.toLocaleString("en-GB")} past matches: ranked probability score ${M.model_rps.toFixed(3)}, against ${M.market_rps.toFixed(3)} for Pinnacle's closing odds (lower is better). `,
      h("a", { href: "#data" }, "Calibration and sources"), "."));
}

function raceTeaser(IDX, race) {
  const R = race?.[IDX.current];
  if (!R) return null;
  const top = Object.entries(IDX.projection.title).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t);
  const host = h("div.teaser-chart");
  const cols = distinctColours(top);
  requestAnimationFrame(() => C.lineChart(host, top.map((t) => ({ id: t, colour: cols.get(t), points: R.rounds.map((p) => [p.round, p.teams[t].title]) })),
    { xMax: Math.max(10, R.rounds[R.rounds.length - 1].round + 2), xLabel: (v) => (v ? `R${v}` : "Start"), draw: true }));
  return h("section.block", { id: "race-teaser" },
    sign("01.3", "The title race, round by round", { href: "#race", go: "Full race and last season's replay" }),
    h("div.teaser", host,
      h("ol.teaser-key", top.map((t) => h("li", chip(+t, cols.get(t)), h("span", team(+t).short), h("b", pct(IDX.projection.title[t])))))));
}

function storylines(IDX) {
  const S = IDX.season || {};
  const boot = S.awards?.goals?.slice(0, 3) || [];
  const hot = S.form?.rising?.slice(0, 3) || [];
  const flat = tableFlatters(IDX);
  const maxP = Math.max(...boot.map((b) => b.high), 1);
  return h("section.block", { id: "stories" },
    sign("01.4", "Storylines"),
    h("p.sec-lede", "What the numbers say about the season so far: observations, not forecasts."),
    h("div.stories",
      boot.length ? h("a.story.big", { href: "#players" },
        h("h3.story-title", "The Golden Boot"),
        h("p.story-lede", `${boot[0].name} is on course for ${Math.round(boot[0].projected)} goals and wins the race in ${pct(boot[0].p_win)} of simulations.`),
        h("ol.story-boot", boot.map((b) => h("li",
          h("span.sb-name", chip(b.team_id), b.name),
          h("span.sb-track", h("i.now", { style: { width: `${(b.now / maxP) * 100}%` } }), h("i.proj", { style: { left: `${(b.projected / maxP) * 100}%` } })),
          h("b", Math.round(b.projected))))),
        h("span.story-go", "Players and award races", icon("arrow"))) : null,
      h("div.story-col",
        hot.length ? h("a.story", { href: `#players/${hot[0].player_id}` },
          h("h3.story-title", "In form"),
          h("p.story-lede", `${hot[0].name} is producing ${hot[0].recent.toFixed(2)} xG + xA per 90 over his last five, against ${hot[0].base.toFixed(2)} normally.`),
          h("p.story-list", hot.slice(1).map((f) => h("span", chip(f.team_id), f.name))),
          h("span.story-go", "Player DNA", icon("arrow"))) : null,
        flat.over ? h("a.story", { href: `#tactics/${flat.over.team_id}` },
          h("h3.story-title", "The table flatters"),
          h("p.story-lede", `${team(flat.over.team_id).name} have ${flat.over.pts} points; their chances were worth ${num(flat.over.x)}. ${team(flat.under.team_id).name} have ${flat.under.pts} from chances worth ${num(flat.under.x)}.`),
          h("span.story-go", "How they play", icon("arrow"))) : null)));
}

async function renderHome(main) {
  const IDX = state.IDX;
  let race = null;
  try { race = await json("data/race.json"); } catch { /* optional */ }
  main.replaceChildren(hero(IDX), h("div.page", weekendSection(IDX), tableSection(IDX), raceTeaser(IDX, race), storylines(IDX)));
}

/** Remove any stray "null"/"undefined"/"NaN" that a missing value let through into text. */
function cleanStrays(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const bad = /\b(null|undefined|NaN)\b/;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (bad.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\b(null|undefined|NaN)%?/g, "not available");
  for (const el of root.querySelectorAll("[aria-label]")) { const v = el.getAttribute("aria-label"); if (bad.test(v)) el.setAttribute("aria-label", v.replace(/\b(null|undefined|NaN)%?/g, "not available")); }
}

// ---------------------------------------------------------------- router

let keep = false, lastView = null;
export const keepScroll = () => { keep = true; };

async function route() {
  const main = document.getElementById("view");
  const hash = location.hash.replace(/^#\/?/, "");
  const [head, ...rest] = hash.split("/");
  const view = head === "m" ? "match" : head || "home";
  // a route change (a link, Back or Forward) closes any overlay left open: the autopsy and the search panel
  if (!(head === "m" && rest[1] === "autopsy")) document.querySelectorAll(".autopsy").forEach((o) => o.remove());
  if (searchEl) searchEl.hidden = true;
  document.body.classList.remove("locked");
  // the stinger runs between sectors, never on first load (the kick-off has its own entrance)
  const sector = SECTORS.find(([r]) => r === (head === "m" ? "" : head)) || SECTORS[0];
  const stung = lastView && lastView !== view && !keep ? await stingerIn(sector[1], head === "m" ? "Match centre" : sector[2]) : false;
  lastView = view;
  document.body.dataset.view = view;
  markSector(head === "m" ? "" : head);
  main.setAttribute("aria-busy", "true");
  const slow = setTimeout(() => loading(true), 120);        // only for fetches the eye would notice
  try {
    if (head === "m") await renderMatch(main, +rest[0], rest[1]);
    else if (head === "forecast") await renderForecast(main);
    else if (head === "race") await renderRace(main, rest);
    else if (head === "tactics") await renderTactics(main, rest);
    else if (head === "players") await renderPlayers(main, rest);
    else if (head === "managers") await renderManagers(main, rest);
    else if (head === "data") await renderData(main, rest);
    else await renderHome(main);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("div.page", h("div.error", h("h1", "This page didn't load"), h("p", `${e.message}. Reload, or go back to the matchday page.`), h("a.btn", { href: "#/" }, "Matchday", icon("arrow")))));
  }
  clearTimeout(slow); loading(false);
  main.removeAttribute("aria-busy");
  cleanStrays(main);
  if (!keep) scrollTop(true);
  keep = false;
  if (stung) stingerOut();
  requestAnimationFrame(() => reveal(main));
}

async function boot() {
  initMotion();
  document.body.prepend(shell());
  // everything that sticks under the header reads its live height, so nothing hides beneath it when it wraps
  const top = document.querySelector(".top");
  const setHead = () => document.documentElement.style.setProperty("--head-h", `${Math.round(top.getBoundingClientRect().height)}px`);
  new ResizeObserver(setHead).observe(top);
  setHead();
  try {
    state.IDX = await json("data/index.json");
  } catch (e) {
    document.getElementById("view").replaceChildren(h("div.page", h("div.error", h("h1", "The data didn't load"), h("p", "Run python -m web.export, then serve the web folder."))));
    return;
  }
  const A = state.IDX.as_of || {};
  document.getElementById("stamp").textContent = `Data: FotMob, cached locally. ${(A.shown_matches ?? 0).toLocaleString("en-GB")} match pages (2025/26 and 2026/27); the models learn from ${(A.all_matches ?? 0).toLocaleString("en-GB")} Premier League matches since 2021/22. Data through ${A.data_through ? date(A.data_through) : "–"}; built ${state.IDX.generated.slice(0, 10)}.`;
  document.getElementById("status").replaceChildren(h("div.status-inner",
    h("span", h("i.status-dot"), `${state.IDX.current} · data through ${A.data_through ? date(A.data_through, true) : "–"} UK`),
    A.next_round ? h("span", `Next: round ${A.next_round}, ${date(A.next_kickoff, true)} UK`) : null,
    h("span.hide-s", `Built ${date(state.IDX.generated)}`),
    h("a", { href: "#data" }, "Sources and checks", icon("arrow"))));
  window.addEventListener("hashchange", route);
  document.addEventListener("keydown", (e) => { if (e.key === "/" && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); } });
  route();
}

boot();
