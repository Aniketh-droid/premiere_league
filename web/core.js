// Shared plumbing: DOM builder, data loading, club colours, number formats and the icon set.

export const state = { IDX: null, cache: new Map() };

// The DOM turns a null child into the text "null"; skip empty children here the way h() does.
const replace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) { return replace.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false)); };

/** h("div.a.b#id", {attrs, style:{}, vars:{}, onclick}, ...children). Numbers, including 0, render. */
export function h(sel, ...rest) {
  const [tag, ...parts] = sel.split(/(?=[.#])/);
  const el = document.createElement(tag || "div");
  for (const p of parts) p[0] === "." ? el.classList.add(p.slice(1)) : (el.id = p.slice(1));
  let props = null;
  if (rest.length && rest[0] && typeof rest[0] === "object" && !(rest[0] instanceof Node) && !Array.isArray(rest[0])) props = rest.shift();
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith("aria-") && typeof v === "boolean") { el.setAttribute(k, String(v)); continue; }   // aria states need "true"/"false"
      if (v == null || v === false) continue;
      if (k === "style") Object.assign(el.style, v);
      else if (k === "vars") for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
      else if (k === "class") el.className += ` ${v}`;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  add(el, rest);
  return el;
}

function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export async function json(path) {
  if (!state.cache.has(path)) {
    state.cache.set(path, fetch(path, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); }));
  }
  return state.cache.get(path);
}

// ---------------------------------------------------------------- teams and colours

export const team = (id) => state.IDX.teams[String(id)] || { name: "Unknown", short: "Unknown", code: "???", hex: "#ffffff", hex2: "#111111" };

function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lum(hex) {
  const c = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const GROUND_LUM = lum("#050608");
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const dist = (a, b) => { const [p, q] = [rgb(a), rgb(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

/** A club's colour that reads on the navy ground: its primary, else its secondary, else white. */
export function clubColour(id) {
  const t = team(id);
  for (const c of [t.hex, t.hex2, "#ffffff"]) if (c && (lum(c) + 0.05) / (GROUND_LUM + 0.05) >= 2.4) return c;
  return "#ffffff";
}

/** Two sides' colours for one match: never alike, both readable on the ground. */
export function pairColours(home, away) {
  const hc = clubColour(home);
  const t = team(away);
  const options = [t.hex, t.hex2, "#ffffff", "#ffd21f"].filter((c) => c && (lum(c) + 0.05) / (GROUND_LUM + 0.05) >= 2.4);
  const ac = options.find((c) => dist(c, hc) > 150) || (hc === "#ffffff" ? "#ffd21f" : "#ffffff");
  return [hc, ac];
}

/** Colours for several clubs on one chart: each its own club colour unless it would be mistaken for one already used. */
const SPARE = ["#ffd21f", "#2fd27a", "#ff8c42", "#c79bff", "#5ad1e6", "#ffffff", "#ff6fae"];
export function distinctColours(ids) {
  const used = [], out = new Map();
  for (const id of ids) {
    const t = team(id);
    const cands = [clubColour(id), t.hex2, ...SPARE].filter((c) => c && (lum(c) + 0.05) / (GROUND_LUM + 0.05) >= 2.4);
    const c = cands.find((x) => used.every((u) => dist(u, x) > 120)) || cands[0];
    used.push(c); out.set(String(id), c);
  }
  return out;
}

/** Black or white, whichever reads on a fill. */
export const inkOn = (hex) => (contrast(hex, "#000000") >= contrast(hex, "#ffffff") ? "#07101f" : "#ffffff");

/** The team mark: code on its club colour. */
export function chip(id, colour) {
  const c = colour || clubColour(id);
  return h("span.chip", { vars: { "--c": c, "--ink": inkOn(c) }, title: team(id).name }, team(id).code);
}

// ---------------------------------------------------------------- formats

export const pct = (p, dp = 0) => (p == null ? "–" : p > 0 && p < 0.005 && !dp ? "<1%" : `${(p * 100).toFixed(dp)}%`);
export const num = (v, dp = 1) => (v == null ? "–" : Number(v).toFixed(dp));
export const signed = (v, dp = 1) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(dp)}`);
export const nb = (s) => String(s).replace(/(\d)-(\d)/g, "$1‑$2");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// kick-offs are shown in UK time wherever the page is read
const UK = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function date(iso, withTime = false) {
  const P = Object.fromEntries(UK.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const s = `${P.weekday} ${P.day} ${P.month}`;
  return withTime ? `${s} · ${P.hour}:${P.minute}` : s;
}
export const fullDate = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
export const seasonShort = (s) => `${s.slice(2, 4)}/${s.slice(7, 9)}`;
export const fairOdds = (p) => (p > 0 ? (1 / p).toFixed(2) : "–");

/** Poisson P(k) and a quick expected-points from two xG values (for 'table flatters' reads). */
function pois(l, k) { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; }
export function xpts(xgFor, xgAg) {
  let w = 0, d = 0;
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const p = pois(xgFor, i) * pois(xgAg, j);
    if (i > j) w += p; else if (i === j) d += p;
  }
  return 3 * w + d;
}

// ---------------------------------------------------------------- icons (one stroke family)

const ICONS = {
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  back: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  play: '<path d="M7 5v14l12-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  up: '<path d="M12 6 5 17h14z" fill="currentColor" stroke="none"/>',
  down: '<path d="M12 18 5 7h14z" fill="currentColor" stroke="none"/>',
  flat: '<path d="M5 12h14"/>',
  scalpel: '<path d="M4 20 15 9l3 3L7 20z"/><path d="m15 9 3-5 2 1-2 7"/>',
  swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
};
export function icon(name, cls = "") {
  const span = document.createElement("span");
  span.className = `ic ${cls}`.trim();
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

// ---------------------------------------------------------------- shared components

/** A sector sign: the numbered wayfinding plate that heads every section, with a hairline under it. */
export function sign(num, title, { id, href, go = "Open", tone } = {}) {
  return h(`header.sign${tone ? "." + tone : ""}`,
    h("h2.sign-row", id ? { id } : {},
      h(`span.sign-num${num ? "" : ".arrow"}`, num || icon("arrow")),
      h("span.sign-title", title)),
    href ? h("a.sign-go", { href }, h("span", go), icon("arrow")) : null);
}

// ---------------------------------------------------------------- football pieces

/** A football, drawn once: a white ball with the classic dark panels. */
export function ball(cls = "") {
  const span = document.createElement("span");
  span.className = `fb ${cls}`.trim();
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18.5" fill="#f6f8fc" stroke="#0b1430" stroke-width="1.5"/><path d="M20 12.5l6.2 4.5-2.4 7.3h-7.6l-2.4-7.3z" fill="#0b1430"/><path d="M20 1.5v11M26.2 17l9-4M23.8 24.3l6 8.7M16.2 24.3l-6 8.7M13.8 17l-9-4" stroke="#0b1430" stroke-width="1.5" fill="none"/><path d="M14 36.5l2.2-4.2h7.6l2.2 4.2M3 22l4.7-2.3 2.8 3.8M37 22l-4.7-2.3-2.8 3.8M8 6l5.8 2.3M32 6l-5.8 2.3" stroke="#0b1430" stroke-width="1.5" fill="none"/></svg>';
  return span;
}


/** The loading line under the header: a ball rolls along it while a view fetches. */
let loader = null;
export function loading(on) {
  if (!loader) {
    loader = h("div.loader", { "aria-hidden": "true" }, h("span.loader-track"), ball("loader-ball"));
    document.body.appendChild(loader);
  }
  loader.classList.toggle("on", on);
}

/** A lower third: tab block with a label, then the line. */
export function lowerThird(tab, main, sub, { colour, href } = {}) {
  const body = [h("span.lt-tab", { vars: colour ? { "--c": colour, "--ink": inkOn(colour) } : {} }, tab),
    h("span.lt-body", h("span.lt-main", main), sub ? h("span.lt-sub", sub) : null)];
  return href ? h("a.lt", { href }, ...body, icon("arrow", "lt-go")) : h("div.lt", ...body);
}

/** Score bug for a match row. */
export function scoreBug(m, { big = false } = {}) {
  const [hc, ac] = pairColours(m.home, m.away);
  const played = m.status === "finished";
  const side = (id, c, g) => h("span.bug-side", h("span.bug-flag", { vars: { "--c": c } }), h("span.bug-code", team(id).code), played ? h("b.bug-score", g) : null);
  return h(`a.bug${big ? ".big" : ""}${m.upset ? ".upset" : ""}`, { href: `#m/${m.page}`, "aria-label": `${team(m.home).name} ${played ? `${m.hg}–${m.ag}` : "v"} ${team(m.away).name}` },
    side(m.home, hc, m.hg),
    played ? null : h("span.bug-v", "v"),
    side(m.away, ac, m.ag),
    h("span.bug-tab", played ? (m.upset ? "SHOCK" : "FT") : date(m.date, true).split(" · ")[1]));
}

export function note(text) { return h("p.note", text); }
