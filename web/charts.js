// Charts for Full Time: plain SVG, sized by viewBox so they stay crisp at any width.
// Every chart takes its colours from the caller (club colours resolved per match), draws
// nothing decorative, and exposes a `cursor(t)` where the replay needs to move through time.

import { h } from "./core.js";

const NS = "http://www.w3.org/2000/svg";

export function s(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function svgRoot(host, w, h, label) {
  const svg = s("svg", { viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": label, preserveAspectRatio: "none" });
  host.replaceChildren(svg);
  return svg;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- shared axes for the replay charts

const MIN_TICKS = [0, 15, 30, 45, 60, 75, 90];
function minuteAxis(svg, x, y0, labels = true) {
  const g = s("g", { class: "x-axis" }, svg);
  for (const m of MIN_TICKS) {
    s("line", { x1: x(m), x2: x(m), y1: y0, y2: y0 + 5, class: "tick-line" }, g);
    if (labels) { const t = s("text", { x: x(m), y: y0 + 19, class: "tick", "text-anchor": m === 0 ? "start" : "middle" }, g); t.textContent = m === 45 ? "HT" : `${m}'`; }
  }
}

// ---------------------------------------------------------------- win probability

/** Home share from the top, away share from the bottom, the draw between; axes, goals and live values. */
export function winProb(host, wp, { hc, ac, end, events = [], names = ["Home", "Away"] }) {
  const W = 1000, H = 300, L = 44, R = 70, T = 30, B = 30, n = wp.length - 1;
  const svg = svgRoot(host, W, H, "Chance of winning, minute by minute");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const x = (i) => L + (i / Math.max(end, n)) * (W - L - R), y = (v) => T + v * (H - T - B);
  let top = `M${L} ${y(0)}`, bot = `M${L} ${y(1)}`;
  wp.forEach(([h, , a], i) => { top += ` L${x(i).toFixed(1)} ${y(h).toFixed(1)}`; bot += ` L${x(i).toFixed(1)} ${y(1 - a).toFixed(1)}`; });
  top += ` L${x(n).toFixed(1)} ${y(0)} Z`;
  bot += ` L${x(n).toFixed(1)} ${y(1)} Z`;
  s("rect", { x: L, y: y(0), width: x(n) - L, height: y(1) - y(0), class: "wp-draw" }, svg);
  s("path", { d: top, fill: hc, class: "wp-band" }, svg);
  s("path", { d: bot, fill: ac, class: "wp-band" }, svg);
  // seams between the bands, so neighbouring colours never blur together
  s("path", { d: wp.map(([h], i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(h).toFixed(1)}`).join(" "), class: "wp-seam" }, svg);
  s("path", { d: wp.map(([, , a], i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(1 - a).toFixed(1)}`).join(" "), class: "wp-seam" }, svg);
  // the home band grows down from the top, the away band up from the bottom: say so on the axis
  s("line", { x1: L, x2: x(n), y1: y(0.5), y2: y(0.5), class: "wp-mid" }, svg);
  const mid = s("text", { x: L - 8, y: y(0.5), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, svg); mid.textContent = "50%";
  const tl = s("text", { x: L - 8, y: y(0) + 2, class: "tick wp-axis", "text-anchor": "end", "dominant-baseline": "hanging" }, svg); tl.textContent = "↓";
  const bl = s("text", { x: L - 8, y: y(1) - 2, class: "tick wp-axis", "text-anchor": "end" }, svg); bl.textContent = "↑";
  s("line", { x1: x(45), x2: x(45), y1: y(0), y2: y(1), class: "wp-ht" }, svg);
  minuteAxis(svg, x, y(1));
  for (const e of events) {
    s("line", { x1: x(e.t), x2: x(e.t), y1: y(0) - 6, y2: y(1), class: `wp-ev wp-${e.kind}` }, svg);
    const tag = s("text", { x: x(e.t), y: T - 12, class: `wp-tag wp-${e.kind}`, "text-anchor": "middle" }, svg);
    tag.textContent = e.kind === "red" ? `${e.label} red` : `${e.label} ${e.score || ""}`.trim();
  }
  const shade = s("rect", { x: x(n), y: y(0), width: 0, height: y(1) - y(0), class: "future" }, svg);
  const cur = s("line", { x1: x(n), x2: x(n), y1: y(0) - 4, y2: y(1), class: "cursor" }, svg);
  const vh = s("text", { class: "wp-val", "dominant-baseline": "middle" }, svg), va = s("text", { class: "wp-val", "dominant-baseline": "middle" }, svg);
  return {
    cursor(t) {
      const i = clamp(Math.round(t), 0, n), cx = x(i);
      shade.setAttribute("x", cx); shade.setAttribute("width", Math.max(0, x(n) - cx));
      cur.setAttribute("x1", cx); cur.setAttribute("x2", cx);
      const [h, , a] = wp[i];
      vh.setAttribute("x", Math.min(cx + 8, W - R + 6)); vh.setAttribute("y", y(h / 2)); vh.textContent = `${names[0]} ${Math.round(h * 100)}%`;
      va.setAttribute("x", Math.min(cx + 8, W - R + 6)); va.setAttribute("y", y(1 - a / 2)); va.textContent = `${names[1]} ${Math.round(a * 100)}%`;
      const anchor = cx > W - R - 140 ? "end" : "start";
      for (const v of [vh, va]) { v.setAttribute("text-anchor", anchor); if (anchor === "end") v.setAttribute("x", cx - 8); }
    },
  };
}

// ---------------------------------------------------------------- momentum (pressure)

/** FotMob momentum: [minute, -100..100], positive is the home side. Drawn as a smoothed mirrored area. */
export function momentum(host, mo, { hc, ac, end, names = ["Home", "Away"] }) {
  const W = 1000, H = 240, L = 44, R = 16, T = 22, B = 30, mid = T + (H - T - B) / 2, half = (H - T - B) / 2;
  const svg = svgRoot(host, W, H, "Pressure, minute by minute");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const last = Math.max(end, mo[mo.length - 1]?.[0] ?? 90);
  const x = (t) => L + (t / last) * (W - L - R);
  // a light 3-minute smoothing keeps the shape and drops the jitter
  const sm = mo.map(([t], i) => { const w = mo.slice(Math.max(0, i - 1), i + 2); return [t, w.reduce((a, [, v]) => a + v, 0) / w.length]; });
  const area = (sign, fill) => {
    let d = `M${x(sm[0][0]).toFixed(1)} ${mid}`;
    for (const [t, v] of sm) d += ` L${x(t).toFixed(1)} ${(mid - sign * Math.max(0, sign * v) / 100 * half).toFixed(1)}`;
    d += ` L${x(sm[sm.length - 1][0]).toFixed(1)} ${mid} Z`;
    s("path", { d, fill, class: "mo-area" }, svg);
  };
  area(1, hc); area(-1, ac);
  s("line", { x1: L, x2: W - R, y1: mid, y2: mid, class: "axis" }, svg);
  s("line", { x1: x(45), x2: x(45), y1: T, y2: H - B, class: "wp-ht" }, svg);
  const lt = s("text", { x: L + 6, y: T + 4, class: "mo-name", "dominant-baseline": "hanging" }, svg); lt.textContent = `${names[0]} on top`;
  const lb = s("text", { x: L + 6, y: H - B - 6, class: "mo-name" }, svg); lb.textContent = `${names[1]} on top`;
  minuteAxis(svg, x, H - B);
  const shade = s("rect", { x: W, y: T, width: 0, height: H - T - B, class: "future" }, svg);
  const cur = s("line", { x1: W, x2: W, y1: T, y2: H - B, class: "cursor" }, svg);
  return {
    cursor(t) {
      const cx = x(clamp(t, 0, last));
      shade.setAttribute("x", cx); shade.setAttribute("width", Math.max(0, W - R - cx));
      cur.setAttribute("x1", cx); cur.setAttribute("x2", cx);
    },
  };
}

// ---------------------------------------------------------------- xG race

export function xgRace(host, shots, { home, hc, ac, end, names = ["Home", "Away"] }) {
  const W = 1000, H = 240, L = 44, R = 96, T = 14, B = 30;
  const svg = svgRoot(host, W, H, "Expected goals so far");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const series = [[[0, 0]], [[0, 0]]];
  const tot = [0, 0];
  const sorted = [...shots].sort((a, b) => a.t - b.t);
  for (const sh of sorted) {
    const k = sh.team_id === home ? 0 : 1;
    series[k].push([sh.t, tot[k]]);
    tot[k] += sh.xg;
    series[k].push([sh.t, tot[k], sh.outcome === "Goal"]);
  }
  const top = Math.max(1, Math.ceil(Math.max(...tot) * 2) / 2);
  const x = (t) => L + (t / end) * (W - L - R), y = (v) => H - B - (v / top) * (H - T - B);
  for (let g = 0; g <= top + 1e-9; g += top > 2.5 ? 1 : 0.5) {
    s("line", { x1: L, x2: W - R, y1: y(g), y2: y(g), class: g ? "grid" : "axis" }, svg);
    const t = s("text", { x: L - 8, y: y(g), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, svg); t.textContent = g.toFixed(1);
  }
  minuteAxis(svg, x, H - B);
  const ends = [];
  series.forEach((ser, k) => {
    ser.push([end, tot[k]]);
    s("path", { d: ser.map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join(" "), fill: "none", stroke: k ? ac : hc, "stroke-width": 3, "stroke-linejoin": "round" }, svg);
    for (const [t, v, goal] of ser) if (goal) s("circle", { cx: x(t), cy: y(v), r: 6, fill: k ? ac : hc, class: "goal-dot" }, svg);
    const lab = s("text", { x: x(end) + 10, y: y(tot[k]), class: "xg-end", fill: k ? ac : hc, "dominant-baseline": "middle" }, svg);
    lab.textContent = `${tot[k].toFixed(2)} ${names[k]}`;
    ends.push(lab);
  });
  if (Math.abs(y(tot[0]) - y(tot[1])) < 16) { ends[0].setAttribute("y", Math.min(y(tot[0]), y(tot[1])) - 8); ends[1].setAttribute("y", Math.max(y(tot[0]), y(tot[1])) + 8); }
  const shade = s("rect", { x: W, y: T, width: 0, height: H - T - B, class: "future" }, svg);
  const cur = s("line", { x1: W, x2: W, y1: T, y2: H - B, class: "cursor" }, svg);
  const at = (t) => sorted.reduce((acc, sh) => { if (sh.t <= t) acc[sh.team_id === home ? 0 : 1] += sh.xg; return acc; }, [0, 0]);
  return {
    at,
    cursor(t) {
      const cx = x(clamp(t, 0, end));
      shade.setAttribute("x", cx); shade.setAttribute("width", Math.max(0, W - R - cx));
      cur.setAttribute("x1", cx); cur.setAttribute("x2", cx);
    },
  };
}

// ---------------------------------------------------------------- pitch

function pitchLines(g) {
  s("rect", { x: 0, y: 0, width: 105, height: 68 }, g);
  s("line", { x1: 52.5, y1: 0, x2: 52.5, y2: 68 }, g);
  s("circle", { cx: 52.5, cy: 34, r: 9.15 }, g);
  s("circle", { cx: 52.5, cy: 34, r: 0.5, class: "spot" }, g);
  for (const [x0, f] of [[0, 1], [105, -1]]) {
    s("rect", { x: f > 0 ? 0 : 105 - 16.5, y: 13.85, width: 16.5, height: 40.3 }, g);
    s("rect", { x: f > 0 ? 0 : 105 - 5.5, y: 24.85, width: 5.5, height: 18.3 }, g);
    s("circle", { cx: x0 + f * 11, cy: 34, r: 0.5, class: "spot" }, g);
    s("path", { d: `M ${x0 + f * 16.5} ${34 - 7.3} A 9.15 9.15 0 0 ${f > 0 ? 1 : 0} ${x0 + f * 16.5} ${34 + 7.3}` }, g);
    s("rect", { x: f > 0 ? -1.4 : 105, y: 30.34, width: 1.4, height: 7.32, class: "goalframe" }, g);
  }
}

export function pitch(host, label, { stripes = true, cine = false } = {}) {
  const svg = s("svg", { viewBox: "-3 -3 111 74", role: "img", "aria-label": label, class: `pitch${cine ? " cine-pitch" : ""}` });
  const turf = s("g", { class: "turf" }, svg);
  s("rect", { x: -3, y: -3, width: 111, height: 74, class: "turf-bg" }, turf);
  if (stripes) for (let i = 0; i < 12; i += 2) s("rect", { x: i * 8.75, y: 0, width: 8.75, height: 68, class: "stripe" }, turf);
  if (cine) {
    // floodlit: the pitch falls away into shadow at the edges, the way a broadcast camera sees it
    const defs = s("defs", {}, svg);
    const g = s("radialGradient", { id: "flood", cx: "50%", cy: "45%", r: "70%" }, defs);
    s("stop", { offset: "55%", "stop-color": "#000", "stop-opacity": 0 }, g);
    s("stop", { offset: "100%", "stop-color": "#000", "stop-opacity": 0.55 }, g);
    s("rect", { x: -3, y: -3, width: 111, height: 74, fill: "url(#flood)" }, turf);
  }
  pitchLines(s("g", { class: "lines" }, svg));
  host.replaceChildren(svg);
  return svg;
}

const OUTCOME = { Goal: "Goal", AttemptSaved: "Saved", Miss: "Missed", Post: "Hit the post", Blocked: "Blocked" };
const pretty = (t) => (t || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** The shot map: home attacks right, away attacks left; circles sized by xG, goals traced to goal. */
export function shotMap(host, shots, { home, hc, ac, codeOf, onPick, cine = false }) {
  const svg = pitch(host, `Shot map, ${shots.length} shots`, { cine });
  svg.setAttribute("role", "group");            // an image would hide the shot buttons from assistive tech
  const layer = s("g", { class: "shots" }, svg);
  const nodes = [...shots].sort((a, b) => a.t - b.t).map((sh) => {
    const isHome = sh.team_id === home;
    const x = isHome ? sh.x : 105 - sh.x, y = isHome ? sh.y : 68 - sh.y;
    const c = isHome ? hc : ac, goal = sh.outcome === "Goal", onT = sh.on_target || goal;
    const r = 0.9 + Math.sqrt(sh.xg) * 3.4;
    const g = s("g", { class: `shot${goal ? " is-goal" : ""}`, tabindex: 0, role: "button" }, layer);
    if (goal) s("line", { x1: x, y1: y, x2: isHome ? 105 : 0, y2: 34, stroke: c, class: "trace" }, g);
    s("circle", { cx: x, cy: y, r: Math.max(r, 2.6), class: "hit" }, g);
    s("circle", { cx: x, cy: y, r, fill: onT ? c : "none", stroke: c, "stroke-width": onT ? 0 : 0.6, class: "dot" }, g);
    if (goal) s("circle", { cx: x, cy: y, r: r + 1.3, class: "ring" }, g);
    const text = `${sh.player || "Unknown player"}, ${sh.label.replace("'", "")} minute, ${(OUTCOME[sh.outcome] || pretty(sh.outcome) || "shot").toLowerCase()}, ${sh.xg.toFixed(2)} xG${sh.situation ? `, ${pretty(sh.situation)}` : ""} (${codeOf(sh.team_id)})`;
    g.setAttribute("aria-label", text);
    const pick = (how) => () => onPick?.(sh, text, g, how);
    g.addEventListener("mouseenter", pick("hover"));
    g.addEventListener("focus", pick("focus"));
    g.addEventListener("click", pick("click"));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick?.(sh, text, g, "click"); } });
    return { g, t: sh.t };
  });
  let lastShown = -1;
  return {
    /** Show shots up to minute t; the newest arrive with a short reveal. */
    cursor(t, animate = false) {
      nodes.forEach((n, i) => {
        const on = n.t <= t;
        n.g.classList.toggle("off", !on);
        if (on && animate && i > lastShown) { n.g.classList.remove("arrive"); void n.g.getBBox(); n.g.classList.add("arrive"); }
      });
      lastShown = nodes.reduce((k, n, i) => (n.t <= t ? i : k), -1);
    },
  };
}

// ---------------------------------------------------------------- lineup on a pitch

/** Both XIs laid out by formation lines. `sides` = [{formation, players:[{name, pos, sub}], colour}], home left. */
/** A player on a pitch that answers to the pointer, the keyboard and a tap. */
function pickable(g, p, onPick) {
  if (!onPick) return;
  g.setAttribute("tabindex", 0); g.setAttribute("role", "button"); g.setAttribute("aria-label", p.name);
  g.classList.add("pick");
  for (const ev of ["pointerenter", "focus", "click"]) g.addEventListener(ev, () => { g.ownerSVGElement.querySelectorAll(".pl.on").forEach((x) => x.classList.remove("on")); g.classList.add("on"); onPick(p); });
}

export function lineups(host, sides, label) {
  const svg = pitch(host, label, { stripes: true });
  const layer = s("g", { class: "xi" }, svg);
  sides.forEach((side, k) => {
    if (side.players.length && side.players.every((p) => p.x != null)) {        // real line-up slots, from FotMob's graphic
      for (const p of side.players) {
        const X = k === 0 ? 3 + p.x * 47 : 102 - p.x * 47, Y = k === 0 ? 4 + p.y * 60 : 64 - p.y * 60;
        const g = s("g", { class: `pl${p.changed ? " changed" : ""}`, transform: `translate(${X.toFixed(1)} ${Y.toFixed(1)})` }, layer);
        s("circle", { r: 2.6, fill: side.colour, class: "pl-dot" }, g);
        const tx = s("text", { y: 5.6, class: "pl-name" }, g);
        tx.textContent = shortName(p.name);
        pickable(g, p, side.onPick);
      }
      return;
    }
    const lines = (side.formation || "4-4-2").split("-").map(Number);
    const order = { G: 0, D: 1, M: 2, F: 3 };
    const ps = [...side.players].sort((a, b) => (order[a.pos] ?? 2) - (order[b.pos] ?? 2));
    const gk = ps.shift();
    const rows = [[gk]];
    let i = 0;
    for (const n of lines) { rows.push(ps.slice(i, i + n)); i += n; }
    const depth = (j) => 4 + (j / rows.length) * 46;
    rows.forEach((row, j) => row.forEach((p, q) => {
      if (!p) return;
      const X = k === 0 ? depth(j) : 105 - depth(j);
      const Y = ((q + 1) / (row.length + 1)) * 68;
      const g = s("g", { class: `pl${p.changed ? " changed" : ""}`, transform: `translate(${X.toFixed(1)} ${Y.toFixed(1)})` }, layer);
      s("circle", { r: 2.6, fill: side.colour, class: "pl-dot" }, g);
      const tx = s("text", { y: 5.6, class: "pl-name" }, g);
      tx.textContent = shortName(p.name);
      pickable(g, p, side.onPick);
    }));
  });
  return svg;
}

export function shortName(n) {
  const parts = (n || "").split(" ");
  return parts.length > 1 ? parts[parts.length - 1] : n;
}

// ---------------------------------------------------------------- goal mouth

/** Where the ball crossed the line, seen from the shooter. */
export function goalMouth(host, gy, gz, colour, { animate = false, i = 0 } = {}) {
  const svg = svgRoot(host, 100, 44, "Where the ball went in");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const net = s("g", { class: "net" }, svg);
  for (let i = 1; i < 16; i++) s("line", { x1: 10 + i * 5, x2: 10 + i * 5, y1: 6, y2: 40 }, net);
  for (let j = 1; j < 7; j++) s("line", { x1: 10, x2: 90, y1: 6 + j * 4.86, y2: 6 + j * 4.86 }, net);
  s("path", { d: "M10 40 V6 H90 V40", class: "frame" }, svg);
  s("line", { x1: 2, x2: 98, y1: 40, y2: 40, class: "goalline" }, svg);
  if (gy == null || gz == null) return;
  // FotMob's goal-mouth y runs post to post (30.66 to 37.34) and z from the ground to the bar (2.0)
  const fx = clamp((gy - 30.66) / (37.34 - 30.66), 0, 1), fz = clamp(gz / 2.0, 0, 1);
  const cx = 10 + fx * 80, cy = 40 - fz * 34;
  const ball = s("circle", { cx, cy, r: 3.2, fill: colour, class: `ball${animate ? " fly" : ""}` }, svg);
  if (animate) {
    // struck from the penalty spot, towards the camera: it arrives from below and in front of the frame
    ball.style.setProperty("--dx", `${(50 - cx).toFixed(1)}px`);
    ball.style.setProperty("--dy", `${(52 - cy).toFixed(1)}px`);
    ball.style.setProperty("--i", i);
    net.classList.add("ripple");
    net.style.setProperty("--i", i);
  }
}

// ---------------------------------------------------------------- touch map


// ---------------------------------------------------------------- radar

/** axes: [{label}], series: [{values: 0-100 per axis, colour, label}] */
export function radar(host, axes, series, { size = 360, labels = true, morph = false } = {}) {
  const pad = labels ? 130 : 8, R = size / 2, W = size + pad * 2;
  const prev = morph ? [...host.querySelectorAll(".shape")].map((p) => p.getAttribute("points")) : [];
  const svg = s("svg", { viewBox: `0 0 ${W} ${W}`, role: "img", class: "radar",
    "aria-label": series.map((se) => `${se.label}: ${axes.map((a, i) => `${a.label} ${se.values[i] ?? "n/a"}`).join(", ")}`).join(". ") });
  const cx = W / 2, cy = W / 2, n = axes.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  for (const ring of [0.25, 0.5, 0.75, 1]) s("polygon", { points: axes.map((_, i) => pt(i, ring).join(",")).join(" "), class: ring === 1 ? "ring outer" : "ring" }, svg);
  axes.forEach((a, i) => {
    const [x, y] = pt(i, 1);
    s("line", { x1: cx, y1: cy, x2: x, y2: y, class: "spoke", "data-axis": a.key || i }, svg);
    if (labels) {
      const [lx, ly] = pt(i, 1.13);
      const t = s("text", { x: lx, y: ly, "data-axis": a.key || i, class: `axis-label${a.group ? " " + a.group : ""}`, "text-anchor": Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end", "dominant-baseline": "middle" }, svg);
      t.textContent = a.label + (a.suffix || "");
    }
  });
  series.forEach((se, k) => {
    const pts = axes.map((_, i) => pt(i, (se.values[i] ?? 0) / 100));
    s("polygon", { points: pts.map((p) => p.join(",")).join(" "), fill: se.dash ? "none" : se.colour, "fill-opacity": series.length > 1 ? 0.22 : 0.3, stroke: se.colour, "stroke-width": se.dash ? 2 : 2.5, "stroke-dasharray": se.dash ? "6 5" : null, class: `shape s${k}` }, svg);
    if (!se.dash) pts.forEach(([x, y], i) => s("circle", { cx: x, cy: y, r: 3.5, fill: se.colour, class: `dot s${k}`, "data-axis": axes[i].key || i }, svg));
  });
  host.replaceChildren(svg);
  const G = window.gsap;
  if (G && morph && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // each shape grows out of the one it replaces (or out of the centre on first draw)
    const centre = axes.map(() => `${cx},${cy}`).join(" ");
    svg.querySelectorAll(".shape").forEach((poly, k) => {
      const to = poly.getAttribute("points");
      G.fromTo(poly, { attr: { points: prev[k] || centre } }, { attr: { points: to }, duration: 0.8, ease: "expo.out", delay: k * 0.06 });
    });
    G.from(svg.querySelectorAll(".dot"), { opacity: 0, scale: 0, transformOrigin: "center", duration: 0.3, delay: 0.45, stagger: 0.015 });
  }
  return svg;
}

// ---------------------------------------------------------------- multi-line chart (season race)

/** series: [{id, colour, points:[[x, y]]}], y 0..1. Returns {highlight(id)}. */
export function lineChart(host, series, { xMax, xLabel = (x) => x, yFmt = (v) => `${Math.round(v * 100)}%`, onHover, draw = false } = {}) {
  const W = 1000, H = 420, L = 48, B = 30, T = 12, Rt = 12;
  const svg = svgRoot(host, W, H, "Probability by round");
  const x = (v) => L + (v / xMax) * (W - L - Rt), y = (v) => T + (1 - v) * (H - T - B);
  for (const g of [0, 0.25, 0.5, 0.75, 1]) {
    s("line", { x1: L, x2: W - Rt, y1: y(g), y2: y(g), class: g ? "grid" : "grid strong" }, svg);
    const t = s("text", { x: L - 10, y: y(g), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, svg);
    t.textContent = yFmt(g);
  }
  const step = xMax > 20 ? 5 : 1;
  for (let v = 0; v <= xMax; v += step) {
    const t = s("text", { x: x(v), y: H - 8, class: "tick", "text-anchor": "middle" }, svg);
    t.textContent = xLabel(v);
  }
  const paths = new Map();
  const g = s("g", { class: "lines" }, svg);
  for (const se of series) {
    const d = se.points.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join(" ");
    const p = s("path", { d, stroke: se.colour, class: `series${draw ? " draw" : ""}`, pathLength: draw ? 1 : null }, g);
    const hit = s("path", { d, class: "series-hit" }, g);
    hit.addEventListener("mouseenter", () => onHover?.(se.id));
    hit.addEventListener("click", () => onHover?.(se.id));
    const [lx, ly] = se.points[se.points.length - 1];
    const end = s("circle", { cx: x(lx), cy: y(ly), r: 4.5, fill: se.colour, class: "series-end" }, g);
    paths.set(se.id, [p, end]);
  }
  const cur = s("line", { x1: -10, x2: -10, y1: T, y2: H - B, class: "cursor" }, svg);
  return {
    highlight(ids) {
      const set = new Set(Array.isArray(ids) ? ids : ids == null ? [] : [ids]);
      svg.classList.toggle("has-focus", set.size > 0);
      for (const [k, [p, e]] of paths) { p.classList.toggle("focus", set.has(k)); e.classList.toggle("focus", set.has(k)); if (set.has(k)) p.parentNode.appendChild(p); }
    },
    cursor(v) { cur.setAttribute("x1", x(v)); cur.setAttribute("x2", x(v)); },
    x,
  };
}

// ---------------------------------------------------------------- small form line

/** A labelled per-game line: values over the last games, with an average rule. */
export function formLine(host, values, { colour, base, label }) {
  const W = 300, H = 80, P = 6;
  const svg = svgRoot(host, W, H, label);
  const top = Math.max(0.6, ...values, base || 0) * 1.1;
  const x = (i) => P + (i / Math.max(1, values.length - 1)) * (W - 2 * P), y = (v) => H - P - (v / top) * (H - 2 * P);
  if (base != null) s("line", { x1: P, x2: W - P, y1: y(base), y2: y(base), class: "base" }, svg);
  s("path", { d: values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join(" "), fill: "none", stroke: colour, "stroke-width": 2.5 }, svg);
  values.forEach((v, i) => s("circle", { cx: x(i), cy: y(v), r: i >= values.length - 5 ? 3.5 : 2.5, fill: i >= values.length - 5 ? colour : "var(--ground)", stroke: colour, "stroke-width": 1.5 }, svg));
}

// ---------------------------------------------------------------- team territory against the league



// ---------------------------------------------------------------- smooth touch maps

/** A touch map drawn as a soft heat field rather than tiles. grid: rows x cols, attacking left to right.
 *  With `avg`, draws the difference: yellow where there is more of the ball than the average, cyan where less. */
const INFERNO = [[0, [34, 12, 78]], [0.22, [96, 18, 128]], [0.45, [178, 26, 96]], [0.65, [232, 62, 38]], [0.83, [255, 140, 0]], [1, [255, 214, 31]]];
export const inferno = (t) => {
  for (let i = 1; i < INFERNO.length; i++) if (t <= INFERNO[i][0]) {
    const [a, ca] = INFERNO[i - 1], [b, cb] = INFERNO[i], f = (t - a) / (b - a);
    return ca.map((x, k) => Math.round(x + (cb[k] - x) * f));
  }
  return INFERNO[INFERNO.length - 1][1];
};

export function heatSmooth(host, grid, { colour = "#ffd21f", avg = null, label = "Touch map", onCell, ramp = null, max = null } = {}) {
  const R = grid.length, Cn = grid[0].length;
  const cv = document.createElement("canvas");
  cv.width = Cn; cv.height = R;
  const ctx = cv.getContext("2d"), img = ctx.createImageData(Cn, R);
  const rgb = (hex) => hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16));
  const club = rgb(colour), YEL = [255, 210, 31], CYAN = [90, 209, 230];
  const vals = grid.map((row, r) => row.map((v, c) => (avg ? v - avg[r][c] : v)));
  // a touch map scales to its 96th percentile, so one hot corner-flag zone doesn't wash out the rest
  const sorted = vals.flat().map(Math.abs).filter((v) => v > 0).sort((a, b) => a - b);
  const peak = max || (ramp ? sorted[Math.floor(sorted.length * 0.96)] : sorted[sorted.length - 1]) || 1e-6;
  vals.forEach((row, r) => row.forEach((v, c) => {
    const t = Math.min(1, Math.abs(v) / peak), i = (r * Cn + c) * 4;
    let col;
    if (avg) col = v >= 0 ? YEL : CYAN;
    else if (ramp === "inferno") col = inferno(t);
    else { const w = Math.max(0, (t - 0.65) / 0.35) * 0.55; col = club.map((x) => Math.round(x + (255 - x) * w)); }  // the hottest zones run white-hot
    const alpha = avg ? (t > 0.04 ? 0.3 + 0.7 * Math.pow(t, 0.6) : 0) : ramp === "inferno" ? (t > 0.02 ? 0.55 + 0.45 * Math.pow(t, 0.5) : 0) : Math.pow(t, 0.8) * 0.95;
    img.data.set([...col, Math.round(255 * alpha)], i);
  }));
  ctx.putImageData(img, 0, 0);
  const id = `hb${Math.random().toString(36).slice(2, 8)}`;
  const svg = s("svg", { viewBox: "-3 -3 111 74", role: "img", "aria-label": label, class: `pitch heat smooth${ramp ? " " + ramp : ""}` });
  s("rect", { x: -3, y: -3, width: 111, height: 74, class: "turf-bg" }, svg);
  const defs = s("defs", {}, svg);
  const f = s("filter", { id: `${id}f`, x: "-5%", y: "-5%", width: "110%", height: "110%" }, defs);
  s("feGaussianBlur", { stdDeviation: ramp ? 3 : 2.4 }, f);
  const cp = s("clipPath", { id: `${id}c` }, defs);
  s("rect", { x: 0, y: 0, width: 105, height: 68 }, cp);
  const g = s("g", { "clip-path": `url(#${id}c)` }, svg);
  s("image", { href: cv.toDataURL(), x: -105 / Cn / 2, y: -68 / R / 2, width: 105 + 105 / Cn, height: 68 + 68 / R, preserveAspectRatio: "none", filter: `url(#${id}f)`, class: "heat-field" }, g);
  pitchLines(s("g", { class: "lines" }, svg));
  const cursor = s("rect", { width: 105 / Cn, height: 68 / R, class: "heat-cursor", visibility: "hidden" }, svg);
  if (onCell) {
    svg.addEventListener("pointermove", (e) => {
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const c = Math.floor((p.x / 105) * Cn), r = Math.floor((p.y / 68) * R);
      if (c < 0 || r < 0 || c >= Cn || r >= R) { cursor.setAttribute("visibility", "hidden"); return onCell(null); }
      cursor.setAttribute("x", (c * 105) / Cn); cursor.setAttribute("y", (r * 68) / R); cursor.setAttribute("visibility", "visible");
      onCell({ r, c, v: grid[r][c], avg: avg ? avg[r][c] : null, third: c < Cn / 3 ? "own third" : c < (2 * Cn) / 3 ? "middle third" : "final third" });
    });
    svg.addEventListener("pointerleave", () => { cursor.setAttribute("visibility", "hidden"); onCell(null); });
  }
  host.replaceChildren(svg);
  const G = window.gsap;
  if (G && !matchMedia("(prefers-reduced-motion: reduce)").matches) G.from(svg.querySelector(".heat-field"), { opacity: 0, duration: 0.9, ease: "power2.out" });
  return svg;
}

// ================================================================ the Bklit grammar
// Gradient areas that fade to nothing, a faint dashed horizontal grid, monotone curves, a clip-reveal
// on the chart's own easing, a crosshair with soft-faded ends, dots on every series and a pill under
// the cursor, and a tooltip panel that follows with a little damping. Dashed tails mark projections.

let gradSeq = 0;

/** Fritsch–Carlson monotone cubic through points, as an SVG path (no overshoot between data points). */
export function monotone(pts) {
  const n = pts.length;
  if (n < 2) return n ? `M${pts[0][0]} ${pts[0][1]}` : "";
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / (dx[i] || 1e-9); }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  t[n - 1] = m[n - 2];
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h3 = dx[i] / 3;
    d += `C${(pts[i][0] + h3).toFixed(1)} ${(pts[i][1] + t[i] * h3).toFixed(1)} ${(pts[i + 1][0] - h3).toFixed(1)} ${(pts[i + 1][1] - t[i + 1] * h3).toFixed(1)} ${pts[i + 1][0].toFixed(1)} ${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

/** Two sides, one stat per row, bars growing out from the middle; the bigger side is lit. */
export function butterfly(host, rows, { ca, cb, names = ["", ""] }) {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const list = el("ol", "bf");
  list.setAttribute("aria-label", `${names[0]} against ${names[1]}`);
  for (const r of rows) {
    const a = r.a ?? 0, b = r.b ?? 0, max = r.max ?? Math.max(Math.abs(a), Math.abs(b), 1e-9);
    const better = r.neutral ? -1 : r.lower ? (a < b ? 0 : b < a ? 1 : -1) : (a > b ? 0 : b > a ? 1 : -1);
    const li = el("li", "bf-row");
    li.setAttribute("aria-label", `${r.label}: ${names[0]} ${r.fmt ? r.fmt(a) : a}, ${names[1]} ${r.fmt ? r.fmt(b) : b}${r.lower ? ", fewer is better" : ""}`);
    const va = el("b", `bf-v a${better === 0 ? " win" : ""}`, r.fmt ? r.fmt(a) : a);
    const ta = el("span", "bf-t a"), tb = el("span", "bf-t b");
    const ia = el("i"), ib = el("i");
    ia.style.width = `${(Math.abs(a) / max) * 100}%`; ib.style.width = `${(Math.abs(b) / max) * 100}%`;
    ia.style.background = ca; ib.style.background = cb;
    if (better === 1) ia.classList.add("lose"); if (better === 0) ib.classList.add("lose");
    ta.appendChild(ia); tb.appendChild(ib);
    const lab = el("span", "bf-l", r.label);
    if (r.note) { const sm = el("small", null, r.note); lab.appendChild(sm); }
    const vb = el("b", `bf-v b${better === 1 ? " win" : ""}`, r.fmt ? r.fmt(b) : b);
    li.append(va, ta, lab, tb, vb);
    list.appendChild(li);
  }
  host.replaceChildren(list);
  if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const bars = list.querySelectorAll("i");
    window.gsap.set(bars, { scaleX: 0 });
    new IntersectionObserver((es, o) => { if (!es[0].isIntersecting) return; o.disconnect();
      window.gsap.to(bars, { scaleX: 1, duration: 1.1, ease: "expo.out", stagger: 0.03 }); }, { threshold: 0.2 }).observe(list);
  }
  return list;
}

// ---------------------------------------------------------------- zone map: touches by zone, in words a fan can read

const LANES = ["Left wing", "Centre", "Right wing"];
const STRIPS = ["Own box", "Own third", "Middle, own half", "Middle, their half", "Final third", "Their box"];
/** A 14 x 21 touch grid (attacking left to right) as shares of all touches in 3 lanes x 6 strips. */
export function zones(grid) {
  const R = grid.length, N = grid[0].length, z = [0, 1, 2].map(() => Array(6).fill(0));
  let tot = 0;
  grid.forEach((row, i) => row.forEach((v, j) => { z[Math.floor((i * 3) / R)][Math.floor((j * 6) / N)] += v; tot += v; }));
  return z.map((r) => r.map((v) => (tot ? v / tot : 0)));
}

/** Eighteen zones on a pitch. One side against a reference (the league average) or two sides against
 *  each other: each zone prints the side's share of its own touches, coloured by who has more there. */
export function zoneMap(host, { a, b = null, ca, cb = "#9d998b", names = ["", "League average"], label = "Touches by zone", onZone }) {
  const A = zones(a), B = b ? zones(b) : null;
  const diff = B ? A.flatMap((r, i) => r.map((v, j) => Math.abs(v - B[i][j]))) : [];
  const top = Math.max(...diff, 0.005);
  const cells = [];
  A.forEach((row, i) => row.forEach((v, j) => {
    const w = B ? B[i][j] : null, d = B ? v - w : 0, k = Math.min(1, Math.abs(d) / top);
    const say = () => onZone?.({ where: `${STRIPS[j]}, ${LANES[i].toLowerCase()}`, a: v, b: w });
    cells.push(h("button.zm-cell", { type: "button", style: { gridRow: i + 1, gridColumn: j + 1 },
      vars: { "--z": B ? (d >= 0 ? ca : cb) : ca, "--k": (B ? 0.12 + 0.7 * k : 0.12 + 0.75 * (v / Math.max(...A.flat()))).toFixed(3) },
      "aria-label": `${STRIPS[j]}, ${LANES[i].toLowerCase()}: ${names[0]} ${(v * 100).toFixed(1)}% of touches${B ? `, ${names[1]} ${(w * 100).toFixed(1)}%` : ""}`,
      onpointerenter: say, onfocus: say, onpointerleave: () => onZone?.(null), onblur: () => onZone?.(null) },
      h("b", `${(v * 100).toFixed(0)}%`), B ? h("small", `${d >= 0 ? "+" : "−"}${Math.abs(d * 100).toFixed(1)}`) : null));
  }));
  const lines = s("svg", { viewBox: "0 0 105 68", class: "zm-lines", preserveAspectRatio: "none", "aria-hidden": "true" });
  s("rect", { x: 0.3, y: 0.3, width: 104.4, height: 67.4 }, lines); s("line", { x1: 52.5, y1: 0, x2: 52.5, y2: 68 }, lines); s("circle", { cx: 52.5, cy: 34, r: 9.15 }, lines);
  s("rect", { x: 0, y: 13.84, width: 16.5, height: 40.32 }, lines); s("rect", { x: 88.5, y: 13.84, width: 16.5, height: 40.32 }, lines);
  host.replaceChildren(h("div.zm", { role: "group", "aria-label": label }, lines, ...cells,
    h("span.zm-dir", "Attacking →")));
}
