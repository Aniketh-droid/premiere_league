// The stand: rows of supporters in their clubs' colours along the foot of a hero. They sway,
// scarves go up, a flare burns at each end, and the LED board under them runs its line.
// roar(el) makes the whole end jump (goals, the kick-off button). Static under reduced motion.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); parent?.appendChild(n); return n; };

// a seeded random, so a stand looks the same every time it is drawn for the same clubs
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * colours: [home, away] club colours (the ends of the stand lean towards each side).
 * text: the LED board's line.
 */
export function stands({ colours = ["#e5322d", "#f4f1e6"], text = "FULL TIME", height = 170, seed = 7 } = {}) {
  const W = 1200, H = 170, R = rng(seed);
  const wrap = document.createElement("div");
  wrap.className = "stands";
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.setProperty("--h", `${height}px`);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMax slice" }, wrap);
  const defs = el("defs", {}, svg);
  const fl = el("radialGradient", { id: `fl${seed}`, cx: "50%", cy: "60%", r: "50%" }, defs);
  el("stop", { offset: "0", "stop-color": "#ffd9a0", "stop-opacity": "1" }, fl);
  el("stop", { offset: ".35", "stop-color": "#ff5a2a", "stop-opacity": ".85" }, fl);
  el("stop", { offset: "1", "stop-color": "#e5322d", "stop-opacity": "0" }, fl);

  // the terrace steps, back to front
  const rows = [{ y: 58, s: 0.62, n: 46, dark: 0.55 }, { y: 82, s: 0.74, n: 40, dark: 0.4 }, { y: 108, s: 0.88, n: 34, dark: 0.22 }, { y: 136, s: 1, n: 30, dark: 0 }];
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k) + 10 * k)); return `rgb(${c.join(",")})`; };
  const skin = ["#e9c6a5", "#c99a72", "#8d5a3b", "#5b3a26", "#f1d3b8"];
  rows.forEach((r, ri) => {
    el("rect", { x: 0, y: r.y + 8 * r.s, width: W, height: 4, fill: `rgb(30 32 30 / ${0.8 - ri * 0.1})` }, svg);
    const g = el("g", { class: `st-row r${ri}` }, svg);
    for (let i = 0; i < r.n; i++) {
      const x = (i + 0.5 + (R() - 0.5) * 0.5) * (W / r.n);
      const side = x < W / 2 ? 0 : 1;
      const club = R() < 0.82 ? colours[side] : colours[1 - side];
      const shirt = R() < 0.18 ? "#1b1c1b" : club;
      const fan = el("g", { class: `fan${R() < 0.22 ? " scarf" : ""}${R() < 0.12 ? " arms" : ""}`, style: `--d:${(0.9 + R() * 0.9).toFixed(2)}s;--dl:${(-R() * 2).toFixed(2)}s;--j:${(6 + R() * 8).toFixed(1)}px`, transform: `translate(${x.toFixed(1)} ${r.y}) scale(${r.s})` }, g);
      const body = el("g", { class: "fan-b" }, fan);
      el("path", { d: "M-13 26 Q-13 6 0 5 Q13 6 13 26 Z", fill: shade(shirt, r.dark) }, body);
      el("circle", { cx: 0, cy: -3, r: 7.2, fill: shade(skin[(R() * skin.length) | 0], r.dark) }, body);
      if (R() < 0.3) el("path", { d: "M-7.4 -5 Q0 -15 7.4 -5 Z", fill: shade(R() < 0.5 ? club : "#1b1c1b", r.dark) }, body);   // a hat
      if (fan.classList.contains("scarf")) {
        const sc = el("g", { class: "fan-scarf" }, fan);
        el("rect", { x: -19, y: -22, width: 38, height: 6, rx: 1, fill: shade(club, r.dark) }, sc);
        for (let k = -15; k <= 13; k += 7) el("rect", { x: k, y: -22, width: 3, height: 6, fill: shade(colours[1 - side] === club ? colours[side] : "#f4f1e6", r.dark) }, sc);
        el("path", { d: "M-13 10 L-17 -19 M13 10 L17 -19", stroke: shade(shirt, r.dark), "stroke-width": 4.5, "stroke-linecap": "round" }, sc);
      } else if (fan.classList.contains("arms")) {
        el("path", { d: "M-11 10 L-15 -16 M11 10 L15 -16", stroke: shade(shirt, r.dark), "stroke-width": 4.5, "stroke-linecap": "round", class: "fan-arms" }, fan);
      }
    }
  });
  // flares at each end, smoke drifting off them
  for (const fx of [70, W - 70]) {
    const f = el("g", { class: "flare", transform: `translate(${fx} 92)` }, svg);
    el("ellipse", { cx: 0, cy: 0, rx: 70, ry: 60, fill: `url(#fl${seed})`, class: "flare-glow" }, f);
    el("rect", { x: -2, y: -4, width: 4, height: 30, fill: "#2a2a2a" }, f);
    el("circle", { cx: 0, cy: -6, r: 5, fill: "#fff3d6", class: "flare-core" }, f);
    for (let k = 0; k < 3; k++) el("circle", { cx: 0, cy: -20, r: 18 + k * 6, fill: "rgb(200 190 180 / 0.13)", class: `smoke s${k}` }, f);
  }
  // the LED board along the front of the stand
  const board = document.createElement("div");
  board.className = "led";
  const line = `${text}  ●  `.repeat(6);
  const track = document.createElement("div");
  track.className = "led-track";
  for (let k = 0; k < 2; k++) { const sp = document.createElement("span"); sp.textContent = line; track.appendChild(sp); }
  board.appendChild(track);
  wrap.appendChild(board);
  return wrap;
}

/** The whole end goes up. */
export function roar(host) {
  const s = host?.querySelector?.(".stands") || host;
  if (!s?.classList) return;
  s.classList.remove("roar"); void s.offsetWidth; s.classList.add("roar");
  clearTimeout(s._roar);
  s._roar = setTimeout(() => s.classList.remove("roar"), 2600);
}
