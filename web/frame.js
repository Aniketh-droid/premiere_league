// The frame: one story, told in order. The league (its race, its players, how it plays, its managers),
// then each club with its own manager, players and tactics. Every page gets the same chapter strip, a
// story rail on the left (where you are, what is on this page, lit as you scroll), a context rail on
// the right (the club, or the table) and an "up next" link, so moving between parts reads as one thread.
import { state, h, team, chip, crest, clubColour, inkOn, pct, date, icon } from "./core.js";
import { scrollToEl } from "./motion.js";
import { formOf, nth } from "./home.js";

export const LEAGUE = [["", "Overview"], ["race", "Season race"], ["players", "Players"], ["tactics", "Tactics"], ["managers", "Managers"]];
export const CLUB_TABS = [["", "Overview"], ["manager", "Manager"], ["players", "Players"], ["tactics", "Tactics"]];
const leagueHref = (k) => `#${k || "/"}`;
const clubHref = (id, k) => `#club/${id}${k ? `/${k}` : ""}`;

/** Where a route sits in the story: { kind: "league" | "club" | "other", key, id }. */
export function placeOf(head, rest) {
  if (head === "club" && rest[0]) return { kind: "club", id: +rest[0], key: CLUB_TABS.some(([k]) => k === rest[1]) ? rest[1] : "" };
  if (head === "" || LEAGUE.some(([k]) => k === head)) return { kind: "league", key: head };
  return { kind: "other", key: head };
}

function strip(items, at, href, label) {
  return h("nav.chapters", { "aria-label": label },
    items.map(([k, l], i) => h("a.chapter", { href: href(k), "aria-current": k === at ? "page" : null }, h("small", String(i + 1).padStart(2, "0")), h("span", l))));
}

/** The club's band on its manager, players and tactics pages: crest, name, place, and the tabs. */
export function clubBand(id, key) {
  const c = clubColour(id), tbl = state.IDX.tables[state.IDX.current], i = tbl.findIndex((r) => r.team_id === id);
  return h("section.club-band", { vars: { "--c": c, "--ink": inkOn(c) } },
    h("div.cb-inner",
      h("a.cb-id", { href: clubHref(id) }, crest(id, 64), h("span", h("b", team(id).name), h("small", i >= 0 ? `${nth(i + 1)} · ${tbl[i].points} pts` : ""))),
      strip(CLUB_TABS, key, (k) => clubHref(id, k), `${team(id).name}: chapters`)));
}

// ---------------------------------------------------------------- the rails

let spy = null;

function onThisPage(page) {
  const heads = [...page.querySelectorAll(".page-body .sign-row, .page-body .screen-head h2")].filter((x) => x.textContent.trim());
  const list = h("ol.rail-toc");
  if (heads.length < 2) return null;
  const items = heads.map((hd, i) => {
    const target = hd.closest("section, header") || hd;
    target.id ||= `part-${i + 1}`;
    const a = h("a", { href: `#${target.id}`, onclick: (e) => { e.preventDefault(); scrollToEl(target); } }, hd.querySelector(".sign-title")?.textContent || hd.textContent);
    list.append(h("li", a));
    return [target, a];
  });
  spy?.disconnect();
  spy = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) items.forEach(([t, a]) => a.toggleAttribute("aria-current", t === e.target));
  }, { rootMargin: "-30% 0px -60% 0px" });
  items.forEach(([t]) => spy.observe(t));
  return h("div.rail-block", h("h3.rail-h", "On this page"), list);
}

function trail(place) {
  const bits = [h("a", { href: "#/" }, "League")];
  if (place.kind === "league" && place.key) bits.push(h("span", LEAGUE.find(([k]) => k === place.key)[1]));
  if (place.kind === "club") {
    bits.push(h("a", { href: "#clubs" }, "Clubs"), h("a", { href: clubHref(place.id) }, team(place.id).short));
    if (place.key) bits.push(h("span", CLUB_TABS.find(([k]) => k === place.key)[1]));
  }
  return h("p.rail-trail", bits.flatMap((b, i) => (i ? [h("i", "›"), b] : [b])));
}

function clubContext(id) {
  const IDX = state.IDX, P = IDX.projection, tbl = IDX.tables[IDX.current], i = tbl.findIndex((r) => r.team_id === id), r = tbl[i] || {};
  const F = (formOf(IDX)[id] || []).slice(-5);
  const next = IDX.matches.filter((m) => m.season === IDX.current && m.status !== "finished" && (m.home === id || m.away === id)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const odds = (l, p, cls) => h("li", h("span", l), h(`span.rc-bar.${cls}`, h("i", { style: { width: `${Math.max(p * 100, p > 0 ? 3 : 0)}%` } })), h("b", pct(p)));
  return h("div.rail-block.rail-club", { vars: { "--c": clubColour(id) } },
    h("a.rc-id", { href: clubHref(id) }, crest(id, 56), h("span", h("b", team(id).short), h("small", `${nth(i + 1)} · ${r.points ?? 0} pts · ${r.played ?? 0} played`))),
    h("span.form", F.map((x) => h(`i.f${x.r}`, { title: `${x.r} ${x.gf}–${x.ga} ${team(x.opp).short}` }, x.r))),
    h("ol.rc-odds", odds("Title", P.title[id] || 0, "t"), odds("Top four", P.top4[id] || 0, "f"), odds("Drop", P.relegation[id] || 0, "r")),
    next ? h("a.rc-next", { href: `#m/${next.page}` }, h("small", "Next"), h("span", chip(next.home), "v", chip(next.away)),
      h("b", `${pct(next.pred[next.home === id ? 0 : 2])} to win`), h("small", `${date(next.date, true)} UK`)) : null);
}

function tableContext(here) {
  const IDX = state.IDX, tbl = IDX.tables[IDX.current], n = tbl.length;
  return h("div.rail-block", h("h3.rail-h", "The table"),
    h("ol.rail-table", tbl.map((r, i) => h(`li${i < 4 ? ".ucl" : i >= n - 3 ? ".rel" : ""}${r.team_id === here ? ".here" : ""}`,
      h("a", { href: clubHref(r.team_id), vars: { "--c": clubColour(r.team_id) } }, h("span.rt-pos", i + 1), chip(r.team_id), h("span.rt-name", team(r.team_id).short), h("b", r.points))))));
}

function nextUp(place) {
  const list = place.kind === "club" ? CLUB_TABS : place.kind === "league" ? LEAGUE : null;
  if (!list) return null;
  const k = list.findIndex(([x]) => x === place.key);
  if (place.kind === "club") {
    if (k < list.length - 1) return [clubHref(place.id, list[k + 1][0]), `${team(place.id).short}: ${list[k + 1][1]}`];
    const tbl = state.IDX.tables[state.IDX.current], j = tbl.findIndex((r) => r.team_id === place.id), o = tbl[(j + 1) % tbl.length].team_id;
    return [clubHref(o), `The next club in the table: ${team(o).short}`];
  }
  if (k < list.length - 1) return [leagueHref(list[k + 1][0]), list[k + 1][1]];
  return ["#clubs", "The twenty clubs"];
}

/** Put the frame round a rendered page: chapter strip, rails, up next. */
export function frame(main, place) {
  const page = main.querySelector(":scope > .page");
  if (!page || page.classList.contains("framed") || place.kind === "other") return;
  const body = h("div.page-body", ...page.childNodes);
  if (place.kind === "league") body.prepend(strip(LEAGUE, place.key, leagueHref, "The league: chapters"));
  if (place.kind === "club" && !place.key) body.prepend(strip(CLUB_TABS, "", (k) => clubHref(place.id, k), `${team(place.id).name}: chapters`));
  // up next, on the fourth official's board: the next chapter comes on in green, this one goes off in red
  const nx = nextUp(place);
  if (nx) {
    const list = place.kind === "club" ? CLUB_TABS : LEAGUE, k = list.findIndex(([x]) => x === place.key);
    const num = (i) => String(i + 1).padStart(2, "0");
    body.append(h("a.up-next", { href: nx[0], "aria-label": `Up next: ${nx[1]}` },
      h("span.sub-board", { "aria-hidden": "true" },
        h("span.sb-in", h("i", "▲"), h("b", k < list.length - 1 ? num(k + 1) : "→")),
        h("span.sb-out", h("i", "▼"), h("b", num(k)))),
      h("span.up-words", h("small", "Up next"), h("b", nx[1])), icon("arrow")));
  }
  page.replaceChildren(body);
  page.classList.add("framed");
  const left = h("aside.rail.rail-l", { "aria-label": "Where you are" }, h("div.rail-in", h("div.rail-block", trail(place)), onThisPage(page)));
  const right = h("aside.rail.rail-r", { "aria-label": place.kind === "club" ? "The club" : "The table" },
    h("div.rail-in", place.kind === "club" ? clubContext(place.id) : tableContext()));
  page.prepend(left);
  page.append(right);
}

