// The motion layer: smooth scrolling (Lenis), scroll-linked reveals, Flip re-ordering and the
// sector stinger (GSAP), counters, and the pointer effects. Everything is optional: without the
// vendor scripts, or with reduced motion on, the site renders its final state and scrolls natively.

import { ball } from "./core.js";

const G = window.gsap;
const RM = matchMedia("(prefers-reduced-motion: reduce)");
const FINE = matchMedia("(hover: hover) and (pointer: fine)");
export const moving = () => !!G && !RM.matches;

let lenis = null;
const HEAD = 170;                                        // header + status line + sticky sub-navs, as scroll-padding-top

export function initMotion() {
  if (!G) return;
  G.registerPlugin(...[window.ScrollTrigger, window.Flip, window.SplitText].filter(Boolean));
  if (!RM.matches && window.Lenis) {
    lenis = new window.Lenis({ duration: 1.05, easing: (t) => 1 - Math.pow(1 - t, 4), allowNestedScroll: true, anchors: false });
    lenis.on("scroll", () => window.ScrollTrigger?.update());
    G.ticker.add((t) => lenis.raf(t * 1000));
    G.ticker.lagSmoothing(0);
    // overlays lock the page: hand the wheel back to them
    new MutationObserver(() => (document.body.classList.contains("locked") ? lenis.stop() : lenis.start()))
      .observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  if (FINE.matches && !RM.matches) pointerEffects();
}

/** Scroll so `el` sits just under the sticky chrome. */
export function scrollToEl(el, offset = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--head-h")) || 98) + (document.querySelector(".match-nav") ? 56 : 8)) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  if (lenis) lenis.scrollTo(top, { duration: 1.1, lock: true, force: true });
  else window.scrollTo({ top, behavior: RM.matches ? "auto" : "smooth" });
}

export function scrollTop(immediate = false) {
  if (lenis) lenis.scrollTo(0, { immediate, force: true });
  else window.scrollTo({ top: 0, behavior: immediate || RM.matches ? "auto" : "smooth" });
}

// ---------------------------------------------------------------- reveals

const shown = (el) => el.getClientRects().length > 0;

/** Run after every render: signs draw their rule, titles rise, strips wipe in, figures count. */
export function reveal(root) {
  if (!moving() || !window.ScrollTrigger) return;
  window.ScrollTrigger.getAll().forEach((t) => t.vars.id === "rv" && t.kill());
  const once = (el, fn, start = "top 90%") => window.ScrollTrigger.create({ id: "rv", trigger: el, start, once: true, onEnter: fn });

  // the wayfinding sign: plate flips in, the title rises letter by letter, the hairline runs out
  [...root.querySelectorAll(".sign")].filter(shown).forEach((s) => {
    const num = s.querySelector(".sign-num"), title = s.querySelector(".sign-title");
    G.set(s, { "--rule": 0 });
    let split = null;
    if (window.SplitText && title && !title.dataset.split) {
      split = new window.SplitText(title, { type: "words,chars", mask: "chars" });
      title.dataset.split = "1";
      G.set(split.chars, { yPercent: 110 });
    }
    G.set(num, { rotateX: -90, transformPerspective: 400 });
    once(s, () => {
      const tl = G.timeline({ defaults: { ease: "expo.out" } });
      tl.to(num, { rotateX: 0, duration: 0.6 })
        .to(s, { "--rule": 1, duration: 1.1, ease: "power3.inOut" }, 0.05);
      if (split) tl.to(split.chars, { yPercent: 0, duration: 0.7, stagger: 0.014 }, 0.08);
    });
  });

  // broadcast strips and lower thirds wipe on from the left, one after another
  const strips = [...root.querySelectorAll(".rank-strip, .lt, .signature li")].filter(shown);
  if (strips.length) {
    G.set(strips, { clipPath: "inset(0 100% 0 0)" });
    window.ScrollTrigger.batch(strips, { id: "rv", start: "top 92%", once: true,
      onEnter: (els) => G.to(els, { clipPath: "inset(0 0% 0 0)", duration: 0.75, ease: "expo.out", stagger: 0.06, clearProps: "clipPath" }) });
  }

  // story panels and identity cards lift off the floor
  const panels = [...root.querySelectorAll(".story, .dossier-card, .spec-row, .scatter-host")].filter(shown);
  if (panels.length) {
    G.set(panels, { y: 24, opacity: 0 });
    window.ScrollTrigger.batch(panels, { id: "rv", start: "top 92%", once: true,
      onEnter: (els) => G.to(els, { y: 0, opacity: 1, duration: 0.8, ease: "expo.out", stagger: 0.05, clearProps: "transform,opacity" }) });
  }

  // award races: the tally fills, then the ball rolls out to where he's on course to finish
  [...root.querySelectorAll(".rl-proj")].filter(shown).forEach((el) => {
    const now = el.parentElement.querySelector(".rl-now"), range = el.parentElement.querySelector(".rl-range");
    G.set(el, { left: el.dataset.from, opacity: 0 }); G.set(now, { scaleX: 0, transformOrigin: "left" }); G.set(range, { opacity: 0 });
    once(el, () => G.timeline()
      .to(now, { scaleX: 1, duration: 0.7, ease: "expo.out" })
      .to(el, { opacity: 1, duration: 0.15 }, 0.5)
      .to(el, { left: el.dataset.to, duration: 1.5, ease: "power3.out" }, 0.55)
      .from(el.querySelector(".fb"), { rotation: -600, duration: 1.5, ease: "power3.out" }, 0.55)
      .to(range, { opacity: 1, duration: 0.6 }, 1.2), "top 88%");
  });
  // form board: each dot travels from his normal to where he is now
  [...root.querySelectorAll(".fb-now")].filter(shown).forEach((el) => {
    const to = el.style.left, arrow = el.parentElement.querySelector(".fb-arrow");
    G.set(el, { left: el.dataset.from }); G.set(arrow, { opacity: 0 });
    once(el, () => { G.to(el, { left: to, duration: 1.1, ease: "expo.out" }); G.to(arrow, { opacity: 1, duration: 0.6, delay: 0.4 }); }, "top 90%");
  });

  // the forecast terminal decodes its figures like a feed coming in
  [...root.querySelectorAll(".terminal td, .terminal .t-hi")].filter(shown).slice(0, 240).forEach((el, i) => setTimeout(() => scramble(el, { duration: 0.5 + (i % 12) * 0.02 }), (i % 60) * 12));

  root.querySelectorAll("[data-count], .rank-val, .kpi b, .asof b, .story-boot b, .dossier-fig b").forEach((el) => once(el, () => countUp(el), "top 95%"));
}

/** Terminal decode: digits churn, then settle left to right into the real figure. */
export function scramble(el, { duration = 0.7 } = {}) {
  if (!moving() || el.children.length) return;
  const text = el.textContent;
  if (!/\d/.test(text)) return;
  const o = { p: 0 };
  G.to(o, { p: 1, duration, ease: "power1.out", onUpdate: () => {
    const keep = Math.floor(o.p * text.length);
    el.textContent = [...text].map((ch, i) => (i < keep || !/\d/.test(ch) ? ch : String((Math.random() * 10) | 0))).join("");
  }, onComplete: () => { el.textContent = text; } });
}

/** Count a figure up from zero to the value already written in it, keeping its format. */
export function countUp(el, { duration = 1.1 } = {}) {
  if (!moving()) return;
  const text = el.textContent.trim();
  const m = text.match(/^([+−-]?)([\d,]*\d)(\.\d+)?(.*)$/);
  if (!m || el.children.length) return;
  const [, sign, int, dec = "", tail] = m;
  const target = parseFloat(int.replace(/,/g, "") + dec);
  if (!isFinite(target) || target === 0) return;
  const dp = dec ? dec.length - 1 : 0, commas = int.includes(",");
  const o = { v: 0 };
  el.style.minWidth = `${el.getBoundingClientRect().width}px`;     // no jitter while digits change
  G.to(o, { v: target, duration, ease: "expo.out", onUpdate: () => {
    let s = o.v.toFixed(dp);
    if (commas) s = Number(s).toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
    el.textContent = sign + s + tail;
  }, onComplete: () => { el.textContent = text; el.style.minWidth = ""; } });
}

/** Swap content in place and let the survivors glide to their new slots (GSAP Flip). */
export function flip(container, mutate, { selector = "[data-flip-id]", duration = 0.55 } = {}) {
  if (!moving() || !window.Flip) return mutate();
  const st = window.Flip.getState(container.querySelectorAll(selector));
  mutate();
  window.Flip.from(st, { targets: container.querySelectorAll(selector), duration, ease: "expo.out", absolute: false, nested: true,
    onEnter: (els) => G.fromTo(els, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" }),
    onLeave: (els) => G.to(els, { opacity: 0, duration: 0.2 }) });
}

// ---------------------------------------------------------------- the stinger between sectors

let stingerEl = null;
/** The stand sweeps across carrying the section name, its edge in the section colour. Resolves when covered. */
export function stingerIn(num, label) {
  if (!moving()) return Promise.resolve(false);
  if (!stingerEl) {
    stingerEl = document.createElement("div");
    stingerEl.className = "stinger";
    stingerEl.setAttribute("aria-hidden", "true");
    stingerEl.innerHTML = '<div class="stinger-panel"><div class="stinger-sign"><span class="stinger-num"></span><span class="stinger-label"></span></div></div>';
    stingerEl.querySelector(".stinger-num").append(ball());
    document.body.appendChild(stingerEl);
  }
    stingerEl.querySelector(".stinger-label").textContent = label;
  const panel = stingerEl.querySelector(".stinger-panel"), sign = stingerEl.querySelector(".stinger-sign");
  G.killTweensOf([panel, sign]);
  stingerEl.style.visibility = "visible";
  return new Promise((res) => {
    G.timeline({ onComplete: () => res(true) })
      .fromTo(panel, { xPercent: -101 }, { xPercent: 0, duration: 0.3, ease: "expo.inOut" })
      .fromTo(sign, { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.22, ease: "expo.out" }, 0.12)
      .fromTo(stingerEl.querySelector(".stinger-num .fb"), { rotate: -220 }, { rotate: 0, duration: 0.5, ease: "expo.out" }, 0.05);
  });
}

export function stingerOut() {
  if (!stingerEl || stingerEl.style.visibility !== "visible") return;
  const panel = stingerEl.querySelector(".stinger-panel"), sign = stingerEl.querySelector(".stinger-sign");
  G.timeline({ onComplete: () => { stingerEl.style.visibility = "hidden"; } })
    .to(sign, { x: 40, opacity: 0, duration: 0.18, ease: "power2.in" })
    .to(panel, { xPercent: 101, duration: 0.42, ease: "expo.inOut" }, 0.04);
}

// ---------------------------------------------------------------- pointer

const SPOT = ".card, .lt, .story, .rank-strip, .rp-chart, .dossier-card, .spec-row, .ticket, .derby-card, .cl-panel";
const MAGNET = ".btn.primary, .btn.flare, .find-open, .rp-play, .snd";

function pointerEffects() {
  // a soft floodlight follows the pointer across panels (warm light, never a shadow)
  document.addEventListener("pointermove", (e) => {
    const el = e.target.closest?.(SPOT);
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, { passive: true });

  // primary controls lean towards the pointer
  const bound = new WeakSet();
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest?.(MAGNET);
    if (!el || bound.has(el)) return;
    bound.add(el);
    const qx = G.quickTo(el, "x", { duration: 0.4, ease: "power3.out" }), qy = G.quickTo(el, "y", { duration: 0.4, ease: "power3.out" });
    el.addEventListener("pointermove", (ev) => { const r = el.getBoundingClientRect(); qx((ev.clientX - r.left - r.width / 2) * 0.22); qy((ev.clientY - r.top - r.height / 2) * 0.3); });
    el.addEventListener("pointerleave", () => { qx(0); qy(0); });
  });

  // scouting plates tilt under the hand, like a card lifted off the desk
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest?.(".pcard:not(.mini)");
    if (!el || bound.has(el)) return;
    bound.add(el);
    G.set(el, { transformPerspective: 900 });
    const rx = G.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" }), ry = G.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
    el.addEventListener("pointermove", (ev) => { const r = el.getBoundingClientRect(), fx = (ev.clientX - r.left) / r.width, fy = (ev.clientY - r.top) / r.height;
      ry((fx - 0.5) * 12); rx(-(fy - 0.5) * 9); el.style.setProperty("--mx", `${fx * 100}%`); el.style.setProperty("--my", `${fy * 100}%`); });
    el.addEventListener("pointerleave", () => { rx(0); ry(0); });
  });
}

// ---------------------------------------------------------------- the floodlight haze

/** A slow floodlit haze behind the hero, lit by the leader's colour. WebGL, paused off-screen. */
export function haze(host, hex) {
  const canvas = document.createElement("canvas");
  canvas.className = "kick-haze";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false });
  if (!gl) return null;
  const vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fs = `precision mediump float;uniform vec2 r;uniform float t;uniform vec3 c;
  vec3 hash(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx)-.5;}
  float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(dot(hash(i),f),dot(hash(i+vec3(1,0,0)),f-vec3(1,0,0)),f.x),mix(dot(hash(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash(i+vec3(1,1,0)),f-vec3(1,1,0)),f.x),f.y),
               mix(mix(dot(hash(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash(i+vec3(1,0,1)),f-vec3(1,0,1)),f.x),mix(dot(hash(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash(i+vec3(1,1,1)),f-vec3(1,1,1)),f.x),f.y),f.z);}
  void main(){vec2 uv=gl_FragCoord.xy/r;vec2 q=uv*vec2(r.x/r.y,1.)*1.6;
    float a=n(vec3(q*.9,t*.05))+.5*n(vec3(q*2.1+3.,t*.08));
    float b=n(vec3(q*1.3+7.,t*.04));
    vec3 ground=vec3(.03,.035,.035),deep=vec3(.07,.075,.07);
    vec3 col=mix(ground,deep,smoothstep(-.25,.55,a));
    float lamp=smoothstep(.15,.65,b)*smoothstep(1.3,.2,distance(uv,vec2(.82,.62)));
    col=mix(col,c*.55+deep*.45,lamp*.32);
    col*=1.-.35*smoothstep(.3,1.1,distance(uv,vec2(.7,.5)));
    gl_FragColor=vec4(col,1.);}`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(pr, "r"), uT = gl.getUniformLocation(pr, "t"), uC = gl.getUniformLocation(pr, "c");
  const rgb = (hex || "#3a5bd9").replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255);
  gl.uniform3f(uC, ...rgb);
  host.prepend(canvas);
  let raf = 0, visible = true, t0 = performance.now();
  const size = () => {
    const s = 0.5;                                                  // half resolution: it is a haze
    canvas.width = Math.max(2, host.clientWidth * s); canvas.height = Math.max(2, host.clientHeight * s);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uR, canvas.width, canvas.height);
  };
  const frame = (now) => {
    gl.uniform1f(uT, RM.matches ? 12 : (now - t0) / 1000 + 12);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!RM.matches && visible && !document.hidden && canvas.isConnected) raf = requestAnimationFrame(frame);
  };
  const start = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
  new ResizeObserver(() => { size(); start(); }).observe(host);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(host);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && canvas.isConnected) start(); });
  canvas.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 1400, easing: "ease-out" });
  return canvas;
}
