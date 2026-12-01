// Versus: any two players or any two clubs, side by side. Faces off at the top, then the shape of
// their game on one radar, every number as a butterfly from the centre line, and where on the pitch
// each of them lives. The same pieces sit inside the club page, the tactics page and a player's report.
import { state, h, json, team, chip, crest, pairColours, distinctColours, pct, num, icon, sign, note } from "./core.js";
import * as C from "./charts.js";

const norm = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const POS_WORD = { FWD: "forwards", MID: "midfielders", DEF: "defenders", GK: "goalkeepers" };
const AXIS_UNIT = { possession: "% of the ball", directness: "% long passes", width: "crosses a game", penetration: "box touches a game", creation: "xG a game", shot_quality: "xG a shot", set_pieces: "set-piece xG", ball_winning: "recoveries a game", solidity: "xG against a game" };
const STYLE = new Set(["possession", "directness", "width"]);
const ord = (k) => (k == null ? "–" : `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th"}`);
const AXIS_WHAT = {
  possession: "Share of the ball over the match.", directness: "Accurate long balls as a share of accurate passes.", width: "Accurate crosses a game: how much they play down the flanks.",
  penetration: "Touches in the opposition box a game: how often they get the ball where goals come from.", creation: "Expected goals created a game: the quality and number of their chances.",
  shot_quality: "xG per shot, penalties out: clear chances or hopeful efforts.", set_pieces: "xG a game from corners, free kicks and throw-ins.",
  ball_winning: "Recoveries a game: how often they win the ball back.", solidity: "xG conceded a game, turned round on the radar so further out concedes less.",
};
const fmtAxis = (k, v) => (v == null ? "–" : k === "possession" || k === "directness" ? `${v.toFixed(0)}%` : k === "shot_quality" ? v.toFixed(3) : k === "penetration" || k === "ball_winning" ? v.toFixed(1) : v.toFixed(2));

/** A picker: a search box that offers matches as you type, plus a row of quick picks. */
function picker({ label, items, current, onPick, quick = [] }) {
  const input = h("input.vs-input", { type: "search", placeholder: label, "aria-label": label, autocomplete: "off" });
  const list = h("ul.vs-results");
  const pick = (id) => { input.value = ""; list.replaceChildren(); onPick(id); };
  input.addEventListener("input", () => {
    const q = norm(input.value.trim());
    if (q.length < 2) return list.replaceChildren();
    list.replaceChildren(...items.filter((x) => norm(x.name).includes(q) && x.id !== current).slice(0, 7)
      .map((x) => h("li", h("button", { type: "button", onclick: () => pick(x.id) }, x.mark(), h("b", x.name), h("small", x.sub)))));
  });
  return h("div.vs-pick", h("label.vs-find", icon("search"), input), list,
    quick.length ? h("div.vs-quick", quick.filter((x) => x.id !== current).map((x) => h("button.vs-q", { type: "button", "aria-label": x.name, title: x.name, onclick: () => pick(x.id) }, x.mark()))) : null);
}

// ================================================================ clubs

/** Club against club. `fixed` keeps side A pinned (the club page); otherwise both sides can change. */
export function clubVersus({ a, b, T, IDX = state.IDX, season = state.IDX.current, fixed = false, onChange }) {
  const S = T.seasons[season];
  const ids = Object.keys(S.teams);
  const host = h("div.vs.vs-club");
  const tbl = IDX.tables[season] || [], row = (t) => tbl.find((r) => String(r.team_id) === String(t));
  const items = ids.map((t) => ({ id: t, name: team(+t).name, sub: team(+t).code, mark: () => chip(+t) }));
  const quick = [...tbl].map((r) => String(r.team_id)).filter((t) => S.teams[t]).map((t) => ({ id: t, name: team(+t).name, mark: () => chip(+t) }));
  function draw() {
    if (!S.teams[b]) b = ids.find((t) => t !== a);
    const [ca, cb] = pairColours(+a, +b);
    const A = S.teams[a], B = S.teams[b], ra = row(a) || {}, rb = row(b) || {};
    const P = IDX.projection;
    const out = T.axes.filter((x) => !STYLE.has(x.key));
    const winsA = out.filter((x) => (A.axes[x.key] ?? 0) > (B.axes[x.key] ?? 0)).length, winsB = out.filter((x) => (B.axes[x.key] ?? 0) > (A.axes[x.key] ?? 0)).length;
    const radar = h("div.vs-radar");
    C.radar(radar, T.axes.map((x) => ({ ...x, group: STYLE.has(x.key) ? "style" : "output", suffix: x.inverted ? " ↺" : "" })),
      [{ label: team(+a).short, colour: ca, values: T.axes.map((x) => A.axes[x.key]) }, { label: team(+b).short, colour: cb, values: T.axes.map((x) => B.axes[x.key]) }], { size: 380, morph: true });
    const bfly = h("div.vs-bf");
    C.butterfly(bfly, [
      { label: "Points", a: ra.points ?? 0, b: rb.points ?? 0 },
      { label: "Goals for", a: ra.gf ?? 0, b: rb.gf ?? 0 },
      { label: "Goals against", a: ra.ga ?? 0, b: rb.ga ?? 0, lower: true },
      { label: "Title chance", a: P.title[a] || 0, b: P.title[b] || 0, fmt: (v) => pct(v), max: Math.max(P.title[a] || 0, P.title[b] || 0, 0.01) },
    ], { ca, cb, names: [team(+a).short, team(+b).short] });
    // every axis in words and numbers; pointing at a row or at the radar lights the same axis in both
    const say = h("p.vs-say");
    const rows = h("tbody");
    const lit = (k) => {
      radar.querySelectorAll("[data-axis]").forEach((el) => el.classList.toggle("lit", el.dataset.axis === k));
      radar.classList.toggle("lighting", !!k);
      rows.querySelectorAll("tr").forEach((tr) => tr.classList.toggle("lit", tr.dataset.k === k));
      const x = T.axes.find((q) => q.key === k);
      say.replaceChildren(...(x ? [h("b", x.label), ` · ${AXIS_WHAT[k]} ${team(+a).short} ${fmtAxis(k, A.raw[k])} (${ord(A.axes[k])} percentile), ${team(+b).short} ${fmtAxis(k, B.raw[k])} (${ord(B.axes[k])}).`]
        : ["Point at an axis on the radar, or a row below, to read what it measures."]));
    };
    rows.replaceChildren(...T.axes.map((x) => {
      const va = A.axes[x.key] ?? 0, vb = B.axes[x.key] ?? 0, lead = STYLE.has(x.key) ? 0 : va > vb ? 1 : vb > va ? 2 : 0;
      return h("tr", { "data-k": x.key, tabindex: 0, onpointerenter: () => lit(x.key), onfocus: () => lit(x.key), onpointerleave: () => lit(null) },
        h("th", { scope: "row" }, x.label, h("small", STYLE.has(x.key) ? "style" : x.inverted ? "fewer is better" : "more is better")),
        h(`td.va${lead === 1 ? ".lead" : ""}`, { vars: { "--c": ca } }, h("b", fmtAxis(x.key, A.raw[x.key])), h("small", ord(va))),
        h("td.vu", AXIS_UNIT[x.key]),
        h(`td.vb${lead === 2 ? ".lead" : ""}`, { vars: { "--c": cb } }, h("b", fmtAxis(x.key, B.raw[x.key])), h("small", ord(vb))));
    }));
    requestAnimationFrame(() => radar.querySelectorAll("text[data-axis]").forEach((el) => { el.addEventListener("pointerenter", () => lit(el.dataset.axis)); el.addEventListener("pointerleave", () => lit(null)); }));
    lit(null);
    const ga = S.heat?.teams?.[a]?.grid, gb = S.heat?.teams?.[b]?.grid;
    const zread = h("p.heat-read", "Point at a zone to compare them there.");
    const zm = h("div.zm-host");
    if (ga && gb) C.zoneMap(zm, { a: ga, b: gb, ca, cb, names: [team(+a).short, team(+b).short], label: `Touches by zone: ${team(+a).name} against ${team(+b).name}`,
      onZone: (z) => zread.replaceChildren(...(z ? [h("b", z.where), ` · ${team(+a).short} ${pct(z.a, 1)} of their touches, ${team(+b).short} ${pct(z.b, 1)}`] : ["Point at a zone to compare them there."])) });
    const side = (t, r, c, k) => h(`div.vs-side.${k}`, { vars: { "--c": c } },
      crest(+t, 120, "vs-crest"), h("b.vs-name", team(+t).short), h("span.vs-sub", r ? `${r.points} pts · ${r.won}W ${r.drawn}D ${r.lost}L` : ""), h("span.vs-arch", S.teams[t].identity));
    host.replaceChildren(
      h("div.vs-face", side(a, ra, ca, "a"), h("div.vs-mid", h("span.vs-v", "v"), h("p.vs-verdict", winsA === winsB ? "Level on the output axes" : `${team(+(winsA > winsB ? a : b)).short} ahead on ${Math.max(winsA, winsB)} of ${out.length} output axes`)), side(b, rb, cb, "b")),
      h("div.vs-pickers",
        fixed ? h("div") : picker({ label: "Change the left club", items, current: a, quick, onPick: (t) => { a = t; draw(); onChange?.(a, b); } }),
        picker({ label: "Compare with another club", items, current: b, quick, onPick: (t) => { b = t; draw(); onChange?.(a, b); } })),
      h("div.vs-grid", h("div.card.vs-card", h("h3.card-title", "The shape of their game", h("small", "percentile against every club this season")), radar, say,
        h("p.radar-key", h("span.k-style", "Style axes"), " neither end is better · ", h("span.k-output", "Output axes"), " more is better · ↺ turned round so higher concedes less")),
        h("div.card.vs-card", h("h3.card-title", "Axis by axis", h("small", "this season, per game · percentile against every club")),
          h("table.vs-axes", h("thead", h("tr", h("th", ""), h("th.va", { vars: { "--c": ca } }, team(+a).short), h("th", ""), h("th.vb", { vars: { "--c": cb } }, team(+b).short))), rows),
          h("h4.sub-title", "The table"), bfly)),
      h("div.card.vs-terr", h("h3.card-title", "Who holds which zone", h("small", `each zone: ${team(+a).short}'s share of its own touches · coloured by the side with more of its game there`)),
        ga && gb ? [zm, zread] : note("No touch maps yet for one of these clubs.")));
  }
  draw();
  return host;
}

// ================================================================ players

const GROUPS = [["Shooting", ["xg", "shots", "box_touches"]], ["Creating", ["xa", "chances", "crosses"]], ["On the ball", ["touches", "passes", "pass_pct", "final_third", "line_breaking", "dispossessed"]],
  ["Without it", ["tackles", "interceptions", "recoveries", "ground_duels", "aerials"]]];
const GK_GROUPS = [["Shot-stopping", ["prevented", "save_pct", "saves", "xgot"]], ["Box and sweeping", ["claims", "punches", "sweeper"]], ["Distribution", ["gk_long", "gk_passes", "gk_pass_pct"]]];

export function playerVersus({ a, b, P, fixed = false, onChange }) {
  const byId = new Map(P.players.map((p) => [String(p.player_id), p]));
  const label = Object.fromEntries([...P.stats, ...(P.gk?.stats || [])].map((x) => [x.key, x.label]));
  const host = h("div.vs.vs-player");
  const items = P.players.map((p) => ({ id: String(p.player_id), name: p.name, sub: `${team(p.team_id).short} · ${p.card.overall}`, mark: () => chip(p.team_id) }));
  function draw() {
    const A = byId.get(String(a)), B0 = byId.get(String(b));
    let B = B0 && (B0.pos === "GK") === (A.pos === "GK") ? B0 : null;
    if (!B) { B = A.like?.map((x) => byId.get(String(x.player_id))).find(Boolean) || P.players.find((p) => p.pos === A.pos && p !== A); b = String(B.player_id); }
    const same = A.team_id === B.team_id;
    const cols = distinctColours([A.team_id, same ? -1 : B.team_id]);
    const ca = cols.get(String(A.team_id)), cb = same ? "#e3b341" : cols.get(String(B.team_id));
    const DNA = A.pos === "GK" ? P.gk.dna : P.dna;
    const radar = h("div.vs-radar");
    C.radar(radar, DNA, [{ label: A.name, colour: ca, values: DNA.map((x) => A.dna[x.key]) }, { label: B.name, colour: cb, values: DNA.map((x) => B.dna[x.key]) }], { size: 380, morph: true });
    const groups = A.pos === "GK" ? GK_GROUPS : GROUPS;
    const winsA = DNA.filter((x) => (A.dna[x.key] ?? 0) > (B.dna[x.key] ?? 0)).length, winsB = DNA.filter((x) => (B.dna[x.key] ?? 0) > (A.dna[x.key] ?? 0)).length;
    const bf = groups.map(([g, keys]) => {
      const rows = keys.filter((k) => A.per90?.[k] != null || A.pct?.[k] != null).map((k) => {
        const va = A.per90?.[k] ?? A.pct?.[k], vb = B.per90?.[k] ?? B.pct?.[k];
        return { label: label[k] || k, a: va ?? 0, b: vb ?? 0, note: A.pct?.[k] != null ? `percentile ${A.pct[k]} v ${B.pct?.[k] ?? "–"}` : null,
          fmt: (v) => (k.includes("pct") ? `${num(v, 0)}%` : num(v, 2)), lower: k === "dispossessed" || k === "errors" };
      });
      if (!rows.length) return null;
      const box = h("div");
      C.butterfly(box, rows, { ca, cb, names: [A.name, B.name] });
      return h("div.vs-group", h("h4.sub-title", g), box);
    });
    const face = (p, c, k) => h(`a.vs-side.${k}`, { href: `#players/${p.player_id}`, vars: { "--c": c } },
      h("span.vs-photo", h("img", { src: `img/players/${p.player_id}.png`, alt: "", loading: "lazy", onerror: (e) => e.target.remove() }), crest(p.team_id, 44, "vs-badge")),
      h("span.vs-ovr", p.card.overall), h("b.vs-name", p.name), h("span.vs-sub", `${p.card.role} · ${team(p.team_id).short} · ${p.minutes.toLocaleString("en-GB")} min`), h("span.vs-arch", p.style));
    const heat = (p, c) => { const box = h("div.heat"); if (p.heat) requestAnimationFrame(() => C.heatSmooth(box, p.heat.grid, { ramp: "inferno", label: `${p.name}: where he touches the ball` }));
      return h("figure.vs-heat", p.heat ? box : note("Not enough touch maps for him yet."), h("figcaption", chip(p.team_id), `${p.name} · ${p.heat ? `${p.heat.matches} matches, ${p.heat.touches_pg} touches a game` : ""}`)); };
    const quick = (A.like || []).slice(0, 6).map((x) => byId.get(String(x.player_id))).filter(Boolean).map((p) => ({ id: String(p.player_id), name: `${p.name} (plays most like ${A.name})`, mark: () => h("img.vs-qimg", { src: `img/players/${p.player_id}.png`, alt: "", onerror: (e) => e.target.replaceWith(chip(p.team_id)) }) }));
    host.replaceChildren(
      h("div.vs-face", face(A, ca, "a"), h("div.vs-mid", h("span.vs-v", "v"), h("p.vs-verdict", winsA === winsB ? "Level across the seven strands" : `${(winsA > winsB ? A : B).name.split(" ").slice(-1)[0]} ahead on ${Math.max(winsA, winsB)} of ${DNA.length} strands`)), face(B, cb, "b")),
      h("div.vs-pickers",
        fixed ? h("div") : picker({ label: "Change the left player", items, current: String(a), onPick: (id) => { a = id; draw(); onChange?.(a, b); } }),
        picker({ label: `Compare with another ${A.pos === "GK" ? "keeper" : "player"}`, items: items.filter((x) => (byId.get(x.id).pos === "GK") === (A.pos === "GK")), current: String(b), quick, onPick: (id) => { b = id; draw(); onChange?.(a, b); } })),
      h("div.vs-grid", h("div.card.vs-card", h("h3.card-title", "DNA", h("small", `percentile among ${POS_WORD[A.pos]}`)), radar),
        h("div.card.vs-card", h("h3.card-title", "Per 90 minutes"), bf)),
      h("div.vs-heats", heat(A, ca), heat(B, cb)));
  }
  draw();
  return host;
}

// ================================================================ the page

export async function renderVersus(main, rest) {
  const [T, P] = await Promise.all([json("data/tactics.json"), json("data/players.json")]);
  const IDX = state.IDX;
  let mode = rest[0] === "clubs" ? "clubs" : "players";
  const title = Object.entries(IDX.projection.title).sort((x, y) => y[1] - x[1]).map(([t]) => t);
  const rated = [...P.players].sort((x, y) => y.card.overall - x.card.overall);
  const host = h("div.vs-host");
  const seg = h("div.seg", { role: "group", "aria-label": "Compare" });
  const go = () => {
    for (const bt of seg.children) bt.setAttribute("aria-pressed", bt.dataset.v === mode);
    if (mode === "clubs") {
      const a = rest[0] === "clubs" && rest[1] ? rest[1] : title[0], b = rest[0] === "clubs" && rest[2] ? rest[2] : title[1];
      history.replaceState(null, "", `#versus/clubs/${a}/${b}`);
      host.replaceChildren(clubVersus({ a, b, T, IDX, onChange: (x, y) => history.replaceState(null, "", `#versus/clubs/${x}/${y}`) }));
    } else {
      const fw = rated.filter((p) => p.pos === "FWD");
      const a = rest[0] === "players" && rest[1] ? rest[1] : String(fw[0].player_id), b = rest[0] === "players" && rest[2] ? rest[2] : String(fw[1].player_id);
      history.replaceState(null, "", `#versus/players/${a}/${b}`);
      host.replaceChildren(playerVersus({ a, b, P, onChange: (x, y) => history.replaceState(null, "", `#versus/players/${x}/${y}`) }));
    }
  };
  seg.append(...[["players", "Players"], ["clubs", "Clubs"]].map(([k, l]) => h("button", { type: "button", "data-v": k, onclick: () => { mode = k; rest = []; go(); } }, l)));
  main.replaceChildren(h("div.page.screen",
    h("header.screen-head", sign(null, "Versus", { level: "h1" }), h("p.sec-lede", "Put any two players, or any two clubs, side by side: the shape of their game, every number from the centre line out, and where on the pitch they live.")),
    h("div.controls", seg), host,
    note("Club numbers are this season's per-game averages and their percentile against every club. Player numbers are per 90 minutes since 2025/26 with percentiles inside each position group; keepers compare only with keepers.")));
  go();
}
