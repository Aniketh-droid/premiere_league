// FULL TIME: the shell, the router and search. Each view lives in its own module.
import { state, h, json, team, chip, date, seasonShort, icon, note, ball, loading } from "./core.js";
import { renderMatch } from "./match.js";
import { liveIndex, liveCells } from "./live.js";
import { initMotion, reveal, scrollTop, stingerIn, stingerOut, moving } from "./motion.js";
import { renderForecast, renderRace, renderTactics, renderPlayers, renderManagers, renderData } from "./screens.js";
import { renderHome } from "./home.js";
import { renderClub, renderClubs } from "./club.js";
import { renderResults } from "./results.js";
import { renderVersus } from "./versus.js";
import { closePop } from "./pop.js";
import { setSound, soundOn, soundWanted, onSound } from "./sound.js";
import { frame, placeOf } from "./frame.js";

// the top bar: the league (with its race, players, tactics and managers as chapters), the clubs (each
// with its own), the matches, the forecasts, the data. Route, label, the view name it sets on <body>.
const NAV = [["", "League", "home"], ["clubs", "Clubs", "club"], ["results", "Matches", "results"], ["forecast", "Forecasts", "forecast"], ["data", "Data", "data"]];
const VIEWS = { race: "race", tactics: "tactics", players: "players", managers: "managers", versus: "versus" };
const navKey = (head) => (head === "m" || head === "results" ? "results" : head === "club" || head === "clubs" ? "clubs" : head === "forecast" || head === "data" ? head : "");

// ---------------------------------------------------------------- shell

function shell() {
  const nav = h("nav.sectors", { "aria-label": "Sections" },
    NAV.map(([route, label]) => h("a.sector", { href: `#${route || "/"}`, "data-route": route }, h("span.sector-label", label))));
  const find = h("button.find-open", { type: "button", onclick: openSearch, "aria-label": "Find a club, match, player or manager" }, icon("search"), h("span", "Find"));
  const sound = h("button.snd", { type: "button", "aria-pressed": String(soundWanted()), "aria-label": "Stadium sound", onclick: () => setSound(!soundOn()) },
    h("span.snd-bars", { "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i")), h("span.snd-l", soundWanted() ? "Sound on" : "Sound off"));
  onSound((on) => { sound.setAttribute("aria-pressed", on); sound.querySelector(".snd-l").textContent = on ? "Sound on" : "Sound off"; });
  return h("header.top",
    h("div.top-inner",
      h("a.brand", { href: "#/", "aria-label": "Full Time, home" }, ball("brand-mark"), h("span.brand-name", "Full", h("b", "Time"))),
      nav, h("div.top-tools", sound, find)),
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
    ...(clubs.length ? [h("h3.find-group", "Clubs"), ...clubs.map((t) => h("a.find-row", { href: `#club/${t.id}`, onclick: close }, chip(t.id), h("span.find-names", t.name), h("span.find-style", "Club page")))] : []),
    ...(players.length ? [h("h3.find-group", "Players"), ...players.map((p) => h("a.find-row", { href: `#players/${p.player_id}`, onclick: close },
      h("span.find-date", p.pos), chip(p.team_id), h("span.find-names", p.name), h("span.find-style", `Card ${p.card?.overall ?? ""}`)))] : []),
    ...(managers.length ? [h("h3.find-group", "Managers"), ...managers.map((m) => h("a.find-row", { href: `#club/${m.team_id}/manager`, onclick: close },
      chip(m.team_id), h("span.find-names", m.name), h("span.find-style", `${m.ppg.toFixed(2)} pts/game`)))] : []),
    ...Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0])).flatMap(([s, ms]) => [
      h("h3.find-group", "Matches ", h("span.season-tag", { "data-now": s === IDX.current ? "" : null }, s)), ...ms.map(row)]),
    !hits.length && !players.length && !clubs.length && !managers.length ? note("Nothing found. Try a club's name or code (ARS, MCI), a season like 25/26, a player or a manager.") : null].filter(Boolean));
}

// ---------------------------------------------------------------- the live desk: channels under the hero

/** The live desk: shown only while matches are being played (or a demo replay runs). Everything else it
 *  used to carry (the table, the round, results, the race) already has its own place on the page. */
function liveDesk() {
  const channels = [];
  let at = 0, timer = null, paused = false, liveLI = null;
  const tabs = h("div.ld-tabs", { role: "tablist", "aria-label": "Live desk channels" });
  const body = h("div.ld-body", { role: "tabpanel", "aria-live": "off" });
  const DUR = 7;
  let prog = null;
  function show(i, user = false) {
    el.hidden = !channels.length;
    if (!channels.length) return;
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
  el.hidden = true;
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

/** Remove any stray "null"/"undefined"/"NaN" that a missing value let through into text. */
function cleanStrays(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const bad = /\b(null|undefined|NaN)\b/;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (bad.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\b(null|undefined|NaN)%?/g, "not available");
  for (const el of root.querySelectorAll("[aria-label]")) { const v = el.getAttribute("aria-label"); if (bad.test(v)) el.setAttribute("aria-label", v.replace(/\b(null|undefined|NaN)%?/g, "not available")); }
}

// ---------------------------------------------------------------- router

let lastView = null;

async function route() {
  const main = document.getElementById("view");
  const hash = location.hash.replace(/^#\/?/, "");
  const [head, ...rest] = hash.split("/");
  const key = navKey(head);
  const sector = NAV.find(([r]) => r === key);
  const view = head === "m" ? "match" : head === "club" ? "club" : VIEWS[head] || (head === key ? sector[2] : "home");
  // a manager's desk now lives with his club
  if (head === "managers" && rest[0]) {
    const mg = (await json("data/desk.json")).managers.find((x) => String(x.coach_id) === rest[0]);
    if (mg) return location.replace(`#club/${mg.team_id}/manager`);
  }
  // a route change (a link, Back or Forward) closes any overlay left open
  if (!(head === "m" && rest[1] === "autopsy")) document.querySelectorAll(".autopsy").forEach((o) => o.remove());
  if (searchEl) searchEl.hidden = true;
  closePop(true);
  document.body.classList.remove("locked");
  const label = head === "m" ? "Match centre" : head === "club" && rest[0] ? team(+rest[0]).short : VIEWS[head] ? head[0].toUpperCase() + head.slice(1) : sector[1];
  const stung = lastView && (lastView !== view || head === "club") ? await stingerIn(null, label) : false;
  lastView = view;
  document.body.dataset.view = view;
  document.body.style.removeProperty("--club");
  markSector(key);
  main.setAttribute("aria-busy", "true");
  const slow = setTimeout(() => loading(true), 120);
  try {
    if (head === "m") await renderMatch(main, +rest[0], rest[1]);
    else if (head === "forecast") await renderForecast(main);
    else if (head === "results") await renderResults(main, rest);
    else if (head === "race") await renderRace(main, rest);
    else if (head === "club" && rest[0]) await renderClub(main, rest);
    else if (head === "clubs" || head === "club") await renderClubs(main);
    else if (head === "tactics") await renderTactics(main, rest);
    else if (head === "players") await renderPlayers(main, rest);
    else if (head === "managers") await renderManagers(main, []);
    else if (head === "versus") await renderVersus(main, rest);
    else if (head === "data") await renderData(main, rest);
    else await renderHome(main, liveDesk());
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("div.page", h("div.error", h("h1", "Not this page"), h("p", `${e.message}. Reload, or go back to the league page.`), h("a.btn", { href: "#/" }, "League", icon("arrow")))));
  }
  clearTimeout(slow); loading(false);
  main.removeAttribute("aria-busy");
  frame(main, placeOf(head, rest));
  cleanStrays(main);
  scrollTop(true);
  if (stung) stingerOut();
  requestAnimationFrame(() => reveal(main));
  if (!document.title) document.title = view === "home" ? "Full Time · Premier League analysis and forecasts" : `${label} · Full Time`;
}

async function boot() {
  initMotion();
  document.body.prepend(shell());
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
  window.addEventListener("hashchange", () => { document.title = ""; route(); });
  document.addEventListener("keydown", (e) => { if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); } });
  route();
}

boot();
