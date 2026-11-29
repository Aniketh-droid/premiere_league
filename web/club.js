// A club's own page: its colours across the whole screen, the scoreboard, the last six and the next
// one, how its season has moved, who it is (against any other club), where it sits on every trait
// against the other nineteen, its best players with their faces, its manager, its ground and its past.
import { state, h, json, team, chip, crest, pip, clubColour, inkOn, pct, num, signed, date, fullDate, icon, sign, note } from "./core.js";
import * as C from "./charts.js";
import { moving, countUp } from "./motion.js";
import { stands, roar } from "./stands.js";
import { snd } from "./sound.js";
import { openPop } from "./pop.js";
import { margins, clockSection } from "./margins.js";
import { formOf, nth, honeycomb } from "./home.js";
import { clubBand } from "./frame.js";
import { renderManagers, renderPlayers, renderTactics } from "./screens.js";

const AXIS_ENDS = {
  possession: ["Cedes the ball", "Keeps the ball"], directness: ["Plays short", "Goes long"], width: ["Few crosses", "Crosses a lot"],
  penetration: ["Rarely in the box", "Lives in the box"], creation: ["Creates little", "Creates plenty"], shot_quality: ["Speculative shots", "Clear chances"],
  set_pieces: ["Little from set pieces", "Set-piece threat"], ball_winning: ["Rarely wins it back", "Wins it back often"], solidity: ["Concedes plenty", "Concedes little"],
};
const fmtAxis = (k, v) => (v == null ? "–" : k === "possession" || k === "directness" ? `${v.toFixed(1)}%` : k === "shot_quality" ? v.toFixed(3) : k === "penetration" || k === "ball_winning" ? v.toFixed(1) : v.toFixed(2));

export async function renderClubs(main) {
  const IDX = state.IDX;
  main.replaceChildren(h("div.page.screen",
    h("header.screen-head", sign(null, "Clubs"), h("p.sec-lede", `The twenty clubs of ${IDX.current}, in table order. Every one has its own page: scoreboard, form, how it plays, its players, its manager and its ground.`)),
    honeycomb(IDX)));
}

/** The club's ground and facts live in the context of its match files; the latest one has them. */
async function clubFacts(IDX, id) {
  const ms = IDX.matches.filter((m) => m.season === IDX.current && (m.home === id || m.away === id)).sort((a, b) => b.date.localeCompare(a.date));
  const home = ms.find((m) => m.home === id && m.status === "finished") || ms.find((m) => m.home === id);
  if (!home) return null;
  try { return (await json(`data/matches/${home.page}.json`)).context?.clubs?.[id] || null; } catch { return null; }
}

export async function renderClub(main, rest) {
  const IDX = state.IDX, id = +rest[0];
  if (!IDX.teams[id]) throw new Error("No club with that id");
  // the club's own chapters: its manager's desk, its squad, its tactics
  const tab = rest[1];
  if (tab === "manager" || tab === "players" || tab === "tactics") {
    if (tab === "manager") await renderManagers(main, [], { club: id });
    else if (tab === "players") await renderPlayers(main, rest.slice(2), { club: id });
    else await renderTactics(main, [], { club: id });
    main.prepend(clubBand(id, tab));
    document.body.style.setProperty("--club", clubColour(id));
    document.title = `${team(id).name}: ${tab === "manager" ? "the manager" : tab} · Full Time`;
    return;
  }
  const [race, T, P, D, facts, Mg] = await Promise.all([json("data/race.json"), json("data/tactics.json"), json("data/players.json"), json("data/desk.json"), clubFacts(IDX, id), margins().catch(() => null)]);
  const t = team(id), c = clubColour(id), c2 = t.hex2 || "#f4f1e6";
  document.body.style.setProperty("--club", c);
  const tbl = IDX.tables[IDX.current], i = tbl.findIndex((r) => r.team_id === id), row = tbl[i] || {};
  const Pj = IDX.projection, xr = Pj.table.findIndex((r) => r.team_id === id), xp = Pj.table[xr];
  const F = (formOf(IDX)[id] || []);
  const S = T.seasons[IDX.current], A = S.teams[id];
  const mgr = D.managers.find((m) => m.team_id === id);
  const next = IDX.matches.filter((m) => m.season === IDX.current && m.status !== "finished" && (m.home === id || m.away === id)).sort((a, b) => a.date.localeCompare(b.date))[0];
  document.title = `${t.name} · Full Time`;

  // ------------------------------------------------ the hero: the club's colours, crest and scoreboard
  const led = (k, v, sub) => h("div.sb-cell", h("small", k), h("b", v), sub ? h("span", sub) : null);
  const scoreboard = h("div.sboard", { role: "group", "aria-label": `${t.name} scoreboard` },
    led("Position", nth(i + 1), `of ${tbl.length}`), led("Points", row.points ?? 0, `${row.played ?? 0} played`),
    led("Won-drawn-lost", `${row.won ?? 0}-${row.drawn ?? 0}-${row.lost ?? 0}`), led("Goals", `${row.gf ?? 0}:${row.ga ?? 0}`, signed(row.gd ?? 0, 0)),
    led("xG for", A ? num(A.raw.creation, 2) : "–", "a game"), led("xG against", A ? num(A.raw.solidity, 2) : "–", "a game"),
    led("Title", pct(Pj.title[id] || 0)), led("Top four", pct(Pj.top4[id] || 0)), led("Drop", pct(Pj.relegation[id] || 0)),
    led("Model finish", nth(xr + 1), xp ? `${Math.round(xp.xpts)} pts` : ""));
  const hero = h("section.ch", { vars: { "--c": c, "--c2": c2, "--ink": inkOn(c) } },
    h("div.ch-inner",
      h("div.ch-id",
        crest(id, 220, "ch-crest"),
        h("div.ch-words",
          h("p.ch-nick", facts?.nickname || t.code),
          h("h1.ch-name", t.name),
          h("p.ch-meta", [facts?.founded ? `Founded ${facts.founded}` : null, facts?.ground ? `${facts.ground.name}${facts.ground.capacity ? `, ${facts.ground.capacity.toLocaleString("en-GB")}` : ""}` : null, mgr ? `Manager ${mgr.name}` : null].filter(Boolean).join(" · ")),
          A ? h("p.ch-identity", A.identity) : null,
          h("div.ch-form", h("span", "Form"), h("span.form", F.slice(-6).map((x) => h(`i.f${x.r}`, x.r)))))),
      scoreboard),
    stands({ colours: [c, c2], text: `${t.name.toUpperCase()}  ·  ${nth(i + 1).toUpperCase()} IN THE TABLE  ·  ${row.points ?? 0} POINTS`, seed: id, height: 150 }));
  requestAnimationFrame(() => {
    if (!moving()) return;
    window.gsap.from(hero.querySelector(".ch-crest"), { scale: 0.6, rotate: -25, opacity: 0, duration: 1.2, ease: "expo.out" });
    window.gsap.from(hero.querySelectorAll(".ch-words > *"), { y: 30, opacity: 0, duration: 0.9, ease: "expo.out", stagger: 0.07, delay: 0.15 });
    window.gsap.from(hero.querySelectorAll(".sb-cell"), { rotateX: -90, opacity: 0, transformPerspective: 600, duration: 0.7, ease: "back.out(1.6)", stagger: 0.05, delay: 0.3 });
    hero.querySelectorAll(".sb-cell b").forEach((el) => countUp(el, { duration: 1.2 }));
    setTimeout(() => roar(hero), 500);
  });

  // ------------------------------------------------ the last six and the next one
  const last6 = F.slice(-6).reverse().map((x) => h("li", h("button.res-card", { type: "button", onclick: () => { snd("open"); openPop(x.m.page); },
    "aria-label": `${x.r === "W" ? "Won" : x.r === "D" ? "Drew" : "Lost"} ${x.gf}–${x.ga} ${x.home ? "at home to" : "away at"} ${team(x.opp).name}, round ${x.m.round}` },
    h("span.rc-top", pip(x.r), h("small", `R${x.m.round} · ${x.home ? "home" : "away"}`)),
    crest(x.opp, 52), h("b.rc-score", `${x.gf}–${x.ga}`), h("span.rc-opp", team(x.opp).short),
    x.m.xg ? h("small.rc-xg", `xG ${num(x.home ? x.m.xg[0] : x.m.xg[1], 1)}–${num(x.home ? x.m.xg[1] : x.m.xg[0], 1)}`) : null)));
  const nextCard = next ? (() => {
    const home = next.home === id, opp = home ? next.away : next.home, k = home ? 0 : 2;
    return h("button.next-card", { type: "button", onclick: () => { snd("open"); openPop(next.page); } },
      h("span.nc-k", "Next up"), h("span.nc-face", crest(next.home, 64), h("span.nc-v", "v"), crest(next.away, 64)),
      h("b.nc-t", `${home ? "v" : "at"} ${team(opp).short}`), h("span.nc-when", `${date(next.date, true)} UK · round ${next.round}`),
      h("span.nc-odds", h("i", { style: { flexGrow: next.pred[k] }, vars: { "--c": c } }, h("b", pct(next.pred[k]))), h("i.d", { style: { flexGrow: next.pred[1] } }, h("b", pct(next.pred[1]))), h("i.l", { style: { flexGrow: next.pred[2 - k] } }, h("b", pct(next.pred[2 - k])))),
      h("span.nc-go", "Preview", icon("arrowUpRight")));
  })() : null;
  const results = h("section.block", sign(null, "The last six, and the next"), h("div.ch-results", h("ol.res-row", last6), nextCard),
    note("Newest first. Tap a result or the next fixture for its story."));

  // ------------------------------------------------ the season so far: where they stood after every round, and how
  const season = seasonSoFar(IDX, race[IDX.current], id, c, F);

  // ------------------------------------------------ against the other nineteen: a ladder per trait, with last season
  const strips = A ? nineteen(T, IDX, id, c) : null;

  // ------------------------------------------------ the players, with their faces
  const squad = P.players.filter((p) => p.team_id === id).sort((a, b) => b.card.overall - a.card.overall).slice(0, 8);
  const players = squad.length ? h("section.block", sign(null, "Their best players", { href: `#club/${id}/players`, go: "The whole squad" }),
    h("ol.squad", squad.map((p) => h("li", h("a.sq-card", { href: `#club/${id}/players/${p.player_id}`, vars: { "--c": c, "--c2": c2 } },
      h("span.sq-photo", h("img", { src: `img/players/${p.player_id}.png`, alt: "", loading: "lazy", onerror: (e) => e.target.remove() })),
      h("span.sq-ovr", p.card.overall), h("b.sq-name", p.name), h("span.sq-role", `${p.card.role} · ${p.style}`),
      h("span.sq-dna", (p.pos === "GK" ? P.gk.dna : P.dna).slice(0, 7).map((x) => h("i", { title: `${x.label} ${p.dna[x.key] ?? "–"}`, style: { height: `${Math.max(6, p.dna[x.key] ?? 0)}%` } }))))))),
    h("a.btn", { href: `#versus/players/${squad[0].player_id}/${squad[1]?.player_id ?? ""}` }, "Compare two of them", icon("arrow"))) : null;

  // ------------------------------------------------ the manager
  const manager = mgr ? h("section.block", sign(null, "The manager", { href: `#club/${id}/manager`, go: `${mgr.name.split(" ").slice(-1)[0]}'s desk` }),
    h("div.ch-mgr",
      h("div.ch-mgr-id", h("b", mgr.name), h("span", `In charge since ${fullDate(mgr.since)}${mgr.since <= "2021-08-14" ? " (or earlier: the data starts in 2021)" : ""}`), h("p", mgr.report?.[0] || "")),
      h("dl.ch-mgr-figs",
        h("div", h("dt", "Points a game"), h("dd", mgr.ppg.toFixed(2))),
        h("div", h("dt", "Record"), h("dd", `${mgr.w}-${mgr.d}-${mgr.l}`)),
        h("div", h("dt", "First change"), h("dd", mgr.first_sub != null ? `${mgr.first_sub.toFixed(0)}'` : "–")),
        h("div", h("dt", "Favourite shape"), h("dd", mgr.shapes?.[0]?.formation || "–"))))) : null;

  // ------------------------------------------------ ground and history: the archive photographs go here
  const shots = [1, 2, 3, 4].map((k) => {
    const fig = h("figure.arc", h("span.arc-empty", h("b", "Archive photograph"), h("small", `img/clubs/${id}-${k}.jpg`)));
    const img = new Image();
    img.onload = () => { fig.classList.add("has"); fig.replaceChildren(img); };
    img.alt = `${t.name} archive photograph ${k}`;
    img.src = `img/clubs/${id}-${k}.jpg`;
    return fig;
  });
  const ground = h("section.block", sign(null, "The ground and the past"),
    h("div.ch-ground",
      h("dl.ch-facts",
        facts?.ground ? [h("dt", "Ground"), h("dd", facts.ground.name)] : null,
        facts?.ground?.city ? [h("dt", "City"), h("dd", facts.ground.city)] : null,
        facts?.ground?.capacity ? [h("dt", "Capacity"), h("dd", facts.ground.capacity.toLocaleString("en-GB"))] : null,
        facts?.ground_opened ? [h("dt", "Opened"), h("dd", facts.ground_opened)] : null,
        facts?.founded ? [h("dt", "Founded"), h("dd", facts.founded)] : null,
        facts?.nickname ? [h("dt", "Nickname"), h("dd", facts.nickname)] : null),
      h("div.arc-wall", shots)),
    note("Club facts are hand-entered background, not data. Capacity comes from the match data."));

  main.replaceChildren(hero, h("div.page", results, season, clockSection(IDX, Mg, id), strips, players, manager, ground));
}

// ---------------------------------------------------------------- the season so far

/** League position after every round on a 1-20 ladder (Champions League and drop zones marked), the
 *  result that moved it at each step, and their chances then and now. */
function seasonSoFar(IDX, R, id, c, F) {
  if (!R || R.rounds.length < 2) return null;
  const ids = R.teams.map(String), me = String(id), n = ids.length;
  const rounds = R.rounds.filter((rd) => rd.round);
  const posAt = (rd) => 1 + ids.filter((o) => o !== me && (rd.teams[o].pts > rd.teams[me].pts || (rd.teams[o].pts === rd.teams[me].pts && rd.teams[o].xpts > rd.teams[me].xpts))).length;
  const pos = rounds.map(posAt), N = rounds.length;
  const res = Object.fromEntries(F.map((x) => [x.m.round, x]));
  const W = 1000, H = 300, L = 44, Rr = 16, T = 14, B = 14;
  const X = (i) => L + ((i + 0.5) * (W - L - Rr)) / N, Y = (p) => T + ((p - 1) / (n - 1)) * (H - T - B);
  const svg = C.s("svg", { viewBox: `0 0 ${W} ${H}`, class: "ss-svg", role: "img", "aria-label": `${team(id).name}: league position after each round, ${pos.map((p, i) => `round ${rounds[i].round} ${nth(p)}`).join(", ")}` });
  C.s("rect", { x: L, y: Y(0.5), width: W - L - Rr, height: Y(4.5) - Y(0.5), class: "ss-zone ucl" }, svg);
  C.s("rect", { x: L, y: Y(n - 2.5), width: W - L - Rr, height: Y(n + 0.5) - Y(n - 2.5), class: "ss-zone rel" }, svg);
  for (const p of [1, 5, 10, 15, 20]) {
    C.s("line", { x1: L, x2: W - Rr, y1: Y(p), y2: Y(p), class: "ss-grid" }, svg);
    const t = C.s("text", { x: L - 10, y: Y(p) + 4, "text-anchor": "end", class: "ss-tick" }, svg); t.textContent = nth(p);
  }
  C.s("path", { d: pos.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p).toFixed(1)}`).join(" "), class: "ss-line", stroke: c }, svg);
  const read = h("p.ss-read");
  const say = (i) => {
    const rd = rounds[i], x = res[rd.round], t = rd.teams[me];
    read.replaceChildren(h("b", `After round ${rd.round}: ${nth(pos[i])}, ${t.pts} pts`),
      x ? ` · ${x.r === "W" ? "beat" : x.r === "D" ? "drew with" : "lost to"} ${team(x.opp).short} ${x.gf}–${x.ga} ${x.home ? "at home" : "away"}` : " · no game this round",
      ` · title ${pct(t.title || 0)}, top four ${pct(t.top4 || 0)}, drop ${pct(t.releg || 0)}`);
    svg.querySelectorAll(".ss-dot").forEach((d, k) => d.classList.toggle("on", k === i));
  };
  pos.forEach((p, i) => {
    const x = res[rounds[i].round];
    const g = C.s("g", { class: `ss-dot ${x ? `r${x.r}` : "rN"}`, transform: `translate(${X(i).toFixed(1)} ${Y(p).toFixed(1)})`, tabindex: 0, role: "img", "aria-label": `Round ${rounds[i].round}: ${nth(p)}` }, svg);
    C.s("circle", { r: 14, class: "ss-hit" }, g); C.s("circle", { r: 7, class: "ss-pt" }, g);
    g.addEventListener("pointerenter", () => say(i)); g.addEventListener("focus", () => say(i));
  });
  say(N - 1);
  const first = R.rounds[0].teams[me], now = rounds[N - 1].teams[me];
  const move = (l, a, b, good) => { const d = b - a, up = good ? d > 0.005 : d < -0.005, down = good ? d < -0.005 : d > 0.005;
    return h("li", h("span", l), h("small", pct(a)), icon(d > 0.005 ? "up" : d < -0.005 ? "down" : "flat"), h(`b.${up ? "up" : down ? "down" : "flat"}`, pct(b))); };
  return h("section.block", sign(null, "The season so far", { href: `#race/${IDX.current.replace("/", "-")}/title`, go: "Season race" }),
    h("div.ss",
      h("div.card.ss-chart",
        h("div.ss-plot", svg),
        h("ol.ss-res", { style: { gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))`, paddingLeft: `${(L / W) * 100}%`, paddingRight: `${(Rr / W) * 100}%` } },
          rounds.map((rd, i) => { const x = res[rd.round]; return h("li", { onpointerenter: () => say(i) }, x ? pip(x.r) : h("i.pip.fN", "–"), h("small", x ? team(x.opp).code : `R${rd.round}`)); })),
        read),
      h("aside.card.ss-side",
        h("h3.card-title", "Then and now", h("small", "before a ball was kicked → today")),
        h("ol.ss-moves", move("Title", first.title || 0, now.title || 0, true), move("Top four", first.top4 || 0, now.top4 || 0, true), move("Relegation", first.releg || 0, now.releg || 0, false)),
        h("dl.ss-figs",
          h("div", h("dt", "Highest"), h("dd", nth(Math.min(...pos)))), h("div", h("dt", "Lowest"), h("dd", nth(Math.max(...pos)))),
          h("div", h("dt", "Rounds in the top four"), h("dd", pos.filter((p) => p <= 4).length)), h("div", h("dt", "Rounds in the drop zone"), h("dd", pos.filter((p) => p > n - 3).length))))),
    note("Position after each round on points (ties split by expected points). Green band: Champions League places; red: relegation. Dots are the result that round. Chances come from 5,000 simulations of the rest of the season, re-run after every round."));
}

// ---------------------------------------------------------------- against the other nineteen

const STYLE_KEYS = new Set(["possession", "directness", "width"]);
const seasonTag = (sn) => (sn ? `${sn.slice(2, 4)}/${sn.slice(7, 9)}` : "");

/** Each trait as a ladder of all twenty clubs in order, this club lit, with a ring where it ranked last season. */
function nineteen(T, IDX, id, c) {
  const seasons = Object.keys(T.seasons).sort(), cur = IDX.current, prev = seasons[seasons.indexOf(cur) - 1];
  const S = T.seasons[cur], Sp = prev ? T.seasons[prev] : null, me = String(id);
  const order = (Sx, ax) => Object.entries(Sx.teams).filter(([, x]) => x.raw[ax.key] != null).sort((p, q) => (ax.inverted ? 1 : -1) * (p[1].raw[ax.key] - q[1].raw[ax.key])).map(([t]) => t);
  return h("section.block", sign(null, "Against the other nineteen", { href: `#club/${id}/tactics`, go: "Tactics" }),
    h("p.sec-lede", `Every club in order on each trait this season, best (or most) on the left. ${team(id).short} are lit${Sp?.teams[me] ? `; the ring is where they ranked in ${prev}` : ""}. It is recalculated after every match.`),
    h("ol.ldr", T.axes.map((ax) => {
      const list = order(S, ax), k = list.indexOf(me), n = list.length;
      const pk = Sp?.teams[me] ? order(Sp, ax).indexOf(me) : -1;
      const v = S.teams[me]?.raw[ax.key], pv = Sp?.teams[me]?.raw[ax.key];
      const delta = pk >= 0 ? pk - k : null;
      return h("li.ldr-row",
        h("div.ldr-head", h("b", ax.label), h("span", `${fmtAxis(ax.key, v)} · ${nth(k + 1)} of ${n}`),
          pk >= 0 ? h(`small.${STYLE_KEYS.has(ax.key) ? "flat" : delta > 0 ? "up" : delta < 0 ? "down" : "flat"}`, delta === 0 ? `same place as ${seasonTag(prev)}` : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)} on ${seasonTag(prev)} (${nth(pk + 1)}, ${fmtAxis(ax.key, pv)})`) : h("small.flat", "new this season")),
        h("div.ldr-track", { vars: { "--n": n } },
          h("span.ldr-end.l", AXIS_ENDS[ax.key][1]), h("span.ldr-end.r", AXIS_ENDS[ax.key][0]),
          list.map((t, i) => (t === me
            ? h("span.ldr-me", { vars: { "--c": c }, title: `${team(+t).name}: ${fmtAxis(ax.key, S.teams[t].raw[ax.key])}` }, crest(+t, 34))
            : h("a.ldr-slot", { href: `#club/${t}`, title: `${nth(i + 1)} ${team(+t).name}: ${fmtAxis(ax.key, S.teams[t].raw[ax.key])}` }, chip(+t)))),
          pk >= 0 && pk !== k ? h("i.ldr-was", { style: { left: `${((pk + 0.5) / n) * 100}%` }, title: `${prev}: ${nth(pk + 1)}` }) : null));
    })),
    note("Possession, directness and width are styles: further left is more of it, not better. For the other six, left is better; solidity counts xG conceded, so the side conceding least is on the left."));
}
