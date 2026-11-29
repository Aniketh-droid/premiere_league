// The ground's sound: every effect is synthesised with Web Audio (no files). On by default, but browsers
// allow audio only after a gesture, so it starts on the visitor's first tap or key; off is remembered. A low crowd bed runs underneath while it is on; events ride on top.
// Exposed as snd(kind) and window.FT.snd(kind) so any view can cue the crowd.

let ctx = null, master = null, bed = null, on = false;
const listeners = new Set();
const KEY = "ft-sound";

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  return ctx;
}

// one shared second of pink-ish noise, the raw material of every crowd sound
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
  }
  return noiseBuf;
}
function noiseSrc(loop = true) { const s = ctx.createBufferSource(); s.buffer = noise(); s.loop = loop; return s; }
const env = (g, t, pts) => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(pts[0][1], t); for (const [dt, v] of pts.slice(1)) g.gain.linearRampToValueAtTime(v, t + dt); };

/** A crowd swell: band-passed noise whose filter and level follow the curve. */
function crowd({ dur = 2, peak = 0.6, from = 500, to = 1100, q = 0.8, shape = [[0, 0], [0.25, 1], [0.7, 0.8], [1, 0]] }) {
  const t = ctx.currentTime, src = noiseSrc(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
  bp.type = "bandpass"; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t); bp.frequency.linearRampToValueAtTime(to, t + dur * 0.35); bp.frequency.linearRampToValueAtTime(from * 1.1, t + dur);
  env(g, t, shape.map(([f, v]) => [f * dur, v * peak]));
  src.connect(bp).connect(g).connect(master);
  src.start(t); src.stop(t + dur + 0.05);
}

/** The referee's whistle: a pea whistle is a high tone with a fast warble. */
function whistle(blasts = [[0, 0.35]]) {
  const t0 = ctx.currentTime;
  for (const [at, len] of blasts) {
    const t = t0 + at, o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), hp = ctx.createBiquadFilter();
    o.type = "sine"; o.frequency.value = 2900;
    lfo.frequency.value = 38; lg.gain.value = 140; lfo.connect(lg).connect(o.frequency);
    hp.type = "highpass"; hp.frequency.value = 1500;
    env(g, t, [[0, 0], [0.02, 0.22], [len - 0.05, 0.2], [len, 0]]);
    o.connect(hp).connect(g).connect(master);
    o.start(t); lfo.start(t); o.stop(t + len + 0.02); lfo.stop(t + len + 0.02);
  }
}

function clap(count = 6, gap = 0.5, level = 0.35) {
  const t0 = ctx.currentTime;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 18; k++) {          // a stand of hands, not one pair
      const t = t0 + i * gap + Math.random() * 0.05, src = noiseSrc(false), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = 900 + Math.random() * 1600; bp.Q.value = 1.2;
      env(g, t, [[0, 0], [0.004, level / 6], [0.06, 0]]);
      src.connect(bp).connect(g).connect(master);
      src.start(t, Math.random()); src.stop(t + 0.08);
    }
  }
}

function tick(freq = 1800, len = 0.035, level = 0.12) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "triangle"; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + len);
  env(g, t, [[0, level], [len, 0]]);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
}

/** A sung chant: a few hundred voices on a simple falling phrase, sat under band-passed noise. */
function chant() {
  const t0 = ctx.currentTime, notes = [[0, 392], [0.42, 392], [0.84, 440], [1.26, 392], [1.9, 330], [2.5, 294]];
  for (const [at, f] of notes) for (let v = 0; v < 5; v++) {
    const t = t0 + at, o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.02); lp.type = "lowpass"; lp.frequency.value = 1100;
    env(g, t, [[0, 0], [0.06, 0.018], [0.36, 0.014], [0.42, 0]]);
    o.connect(lp).connect(g).connect(master); o.start(t); o.stop(t + 0.45);
  }
  crowd({ dur: 3, peak: 0.25, from: 400, to: 700 });
}

const KINDS = {
  goal: () => { crowd({ dur: 4.2, peak: 0.95, from: 450, to: 1500, shape: [[0, 0], [0.08, 1], [0.5, 0.85], [1, 0]] }); setTimeout(() => clap(5, 0.42, 0.4), 1800); },
  near: () => crowd({ dur: 1.6, peak: 0.55, from: 380, to: 900, shape: [[0, 0], [0.3, 1], [0.55, 0.9], [1, 0]] }),
  groan: () => crowd({ dur: 1.8, peak: 0.45, from: 700, to: 260, q: 1.2, shape: [[0, 0], [0.15, 1], [1, 0]] }),
  whistle: () => whistle([[0, 0.3]]),
  kickoff: () => { whistle([[0, 0.7]]); crowd({ dur: 2.4, peak: 0.4, from: 400, to: 800 }); },
  halftime: () => whistle([[0, 0.35], [0.5, 0.6]]),
  fulltime: () => { whistle([[0, 0.35], [0.5, 0.35], [1.0, 0.9]]); setTimeout(() => clap(8, 0.36, 0.35), 1500); },
  card: () => { whistle([[0, 0.22]]); crowd({ dur: 1.4, peak: 0.3, from: 300, to: 500 }); },
  sub: () => clap(4, 0.5, 0.25),
  clap: () => clap(6, 0.45, 0.35),
  chant,
  roar: () => crowd({ dur: 2.6, peak: 0.8, from: 500, to: 1300 }),
  click: () => tick(),
  open: () => tick(1200, 0.06, 0.09),
};

function startBed() {
  if (bed) return;
  const src = noiseSrc(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
  lp.type = "lowpass"; lp.frequency.value = 650;
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 1.5);
  lfo.frequency.value = 0.13; lg.gain.value = 0.025; lfo.connect(lg).connect(g.gain);   // the murmur rises and falls
  src.connect(lp).connect(g).connect(master); src.start(); lfo.start();
  bed = { src, g, lfo };
}
function stopBed() {
  if (!bed) return;
  const { src, g, lfo } = bed; bed = null;
  g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  setTimeout(() => { try { src.stop(); lfo.stop(); } catch { /* already stopped */ } }, 900);
}

export const soundOn = () => on;
export function setSound(v) {
  on = !!v; stored = on ? "1" : "0";
  try { localStorage.setItem(KEY, stored); } catch { /* storage blocked */ }
  if (on) { if (!audio()) { on = false; return; } ctx.resume(); startBed(); KINDS.kickoff(); }
  else if (ctx) stopBed();
  listeners.forEach((f) => f(on));
}
export const onSound = (f) => { listeners.add(f); return () => listeners.delete(f); };

/** Cue a sound: goal, near, groan, whistle, kickoff, halftime, fulltime, card, sub, clap, chant, roar, click, open. */
export function snd(kind) {
  if (!on || !ctx || !KINDS[kind]) return;
  if (ctx.state === "suspended") ctx.resume();
  try { KINDS[kind](); } catch { /* audio is never worth an error */ }
}
window.FT = Object.assign(window.FT || {}, { snd });

// on unless the visitor turned it off; browsers need a gesture before audio may start, so arm on the first one
let stored = null;
try { stored = localStorage.getItem(KEY); } catch { /* storage blocked */ }
export const soundWanted = () => stored !== "0";
if (soundWanted()) {
  const arm = () => { window.removeEventListener("pointerdown", arm); window.removeEventListener("keydown", arm); if (!on && stored !== "0") setSound(true); };
  window.addEventListener("pointerdown", arm, { once: true }); window.addEventListener("keydown", arm, { once: true });
}

// every press answers: a soft click, and a short buzz on phones that support it
window.addEventListener("click", (e) => {
  if (!e.target.closest?.("button, a, [role=tab], summary, select, label.toggle")) return;
  snd("click");
  try { navigator.vibrate?.(8); } catch { /* not allowed */ }
}, true);
