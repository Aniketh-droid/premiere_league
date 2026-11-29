// Live matches: the match page's live view and the home desk's "Live now" channel.
// Both read static files written by `python -m ingest.live` on the author's machine; the site
// itself never calls an API. Files are re-read every 30 seconds (every few seconds in a demo).
import { h, team, chip, inkOn, pct, num, signed, icon, sign, note } from "./core.js";
import * as C from "./charts.js";
import { moving } from "./motion.js";

const STALE_MS = 3 * 60 * 1000;

/** The live file for a page, or null. Never served from cache. */
export async function liveFile(page) {
  try {
    const r = await fetch(`data/live/${page}.json?t=${Date.now()}`, { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function liveIndex() {
  try {
    const r = await fetch(`data/live.json?t=${Date.now()}`, { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** Is this live file worth showing? A demo always is; a real feed only while it is fresh, or for a few hours after full time. */
export function showable(L) {
  if (!L) return false;
  if (L.mode === "demo") return true;
  const age = Date.now() - Date.parse(L.updated);
  return L.status.phase === "finished" ? age < 4 * 3600 * 1000 : age < 30 * 60 * 1000;
}

const ago = (iso) => {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
};

const IMPACT = [["threat", "Threat", "xG + xA"], ["ball", "Ball", "touches"], ["progression", "Progression", "final-third passes, line-breakers, dribbles"], ["defence", "Defending", "tackles, interceptions, recoveries, blocks, clearances"]];

/** The live view of one match: a header band and the sections below it, refreshed in place. */
export function liveView(M, first) {
  const { m, hc, ac } = M;
  const col = (id) => (id === m.home ? hc : ac);
  const band = h("section.live-band", { vars: { "--hc": hc, "--ac": ac } });
  const body = h("div.live-body");
  const el = h("div.live-view", band, body);
  let statsPeriod = "All", timer = null, lastMinute = -1;

  function drawBand(L) {
    const stale = L.mode === "live" && Date.now() - Date.parse(L.updated) > STALE_MS && L.status.phase !== "finished";
    const goals = L.events.filter((e) => e.kind === "goal");
    const scorers = (id) => h("ul.hero-goals", goals.filter((g) => g.team_id === id).map((g) => h("li", `${g.player}${g.penalty ? " (pen)" : ""}${g.own_goal ? " (og)" : ""} ${g.label}`)));
    const slab = (id, c, side) => h(`div.bug-slab.${side}`, { vars: { "--c": c, "--ink": inkOn(c) } }, h("span.slab-code", team(id).code));
    const phase = L.status.phase === "finished" ? "FULL TIME" : L.status.phase === "halftime" ? "HALF-TIME" : "LIVE";
    band.replaceChildren(h("div.hero-inner",
      h("nav.crumbs", { "aria-label": "Breadcrumb" }, h("a", { href: "#/results" }, "Matches"), h("span", "›"), h("span", m.season), h("span", "›"), h("span", `Round ${m.round}`), h("span", "›"),
        h("span", { "aria-current": "page" }, `${team(m.home).short} ${L.score[0]}–${L.score[1]} ${team(m.away).short}`)),
      h("div.live-meta",
        h(`span.live-plate.${L.status.phase}`, L.status.phase === "live" ? h("i.live-dot") : null, phase),
        L.mode === "demo" ? h("span.live-demo", "Demo replay of a finished match") : null,
        L.status.var ? h("span.live-var", "VAR check in progress") : null,
        h(`span.live-fresh${stale ? ".stale" : ""}`, stale ? `Feed stopped ${ago(L.updated)}: the live job may not be running` : `Updated ${ago(L.updated)}`)),
      h("div.hero-bug", slab(m.home, hc, "home"),
        h("div.bug-core", h("span.hero-tab", { "data-tab": "live" }, L.status.label), h("div.hero-score", h("b", L.score[0]), h("span.hero-dash", "–"), h("b", L.score[1]))),
        slab(m.away, ac, "away")),
      h("div.hero-names",
        h("div.hero-name-col.home", h("span.hero-name", team(m.home).name), scorers(m.home)),
        h("div.hero-name-col.away", h("span.hero-name", team(m.away).name), scorers(m.away))),
      h("p.hero-facts", h("span", `xG ${num(L.xg[0], 2)} – ${num(L.xg[1], 2)}`), h("span", `on target ${num(L.xgot[0], 2)} – ${num(L.xgot[1], 2)}`),
        L.status.red_cards.some(Boolean) ? h("span", `Red cards ${L.status.red_cards[0]}–${L.status.red_cards[1]}`) : null)));
  }

  function nowCard(L) {
    const [pH, pD, pA] = L.now, pre = L.pre.probs;
    const seg = (p, cls, vars, label, was) => h(`span.lw-seg${cls}`, { style: { flexGrow: Math.max(p, 0.001) }, vars }, p >= 0.07 ? [h("b", pct(p)), h("small", label)] : null,
      was != null ? h("i.lw-was", { title: `before kick-off ${pct(was)}` }) : null);
    return h("div.card.lw-now",
      h("h3.card-title", "Who wins from here", h("small", "in-play model: pre-match expected goals, the score, the time left and red cards")),
      h("div.lw-bar", { role: "img", "aria-label": `${team(m.home).name} ${pct(pH)}, draw ${pct(pD)}, ${team(m.away).name} ${pct(pA)}` },
        seg(pH, "", { "--c": hc, "--ink": inkOn(hc) }, team(m.home).code),
        seg(pD, ".draw", {}, "draw"),
        seg(pA, "", { "--c": ac, "--ink": inkOn(ac) }, team(m.away).code)),
      pre?.[0] != null ? h("p.lw-pre", `Before kick-off: ${team(m.home).code} ${pct(pre[0])} · draw ${pct(pre[1])} · ${team(m.away).code} ${pct(pre[2])}`) : null,
      L.story?.length ? h("ul.lw-story", L.story.map((s) => h("li", icon("arrow"), h("span", s)))) : null);
  }

  function impactBoard(L) {
    const side = (id) => {
      const ps = L.players.filter((p) => p.team_id === id && (p.minutes || 0) > 0).slice(0, 6);
      const max = Math.max(0.05, ...ps.map((p) => p.impact.total));
      return h("div.card.lw-impact", { vars: { "--c": col(id), "--ink": inkOn(col(id)) } },
        h("h3.card-title", chip(id, col(id)), team(id).short, h("small", "share of the side's game so far")),
        h("ol.imp-rows", ps.map((p) => h("li",
          h("a.imp-who", { href: `#players/${p.id}` }, h("b", p.name),
            h("small", [`${Math.round(p.minutes)}'`, p.starter ? null : `on ${p.on_from}'`, p.on ? null : `off ${p.on_to}'`, p.momentum_on != null && !p.starter ? `momentum ${signed(p.momentum_on, 0)} since on` : null].filter(Boolean).join(" · "))),
          p.rating ? h(`span.imp-rating${p.rating >= 7.5 ? ".hi" : p.rating < 6.3 ? ".lo" : ""}`, num(p.rating, 1)) : h("span.imp-rating", "–"),
          h("span.imp-bar", { title: IMPACT.map(([k, l]) => `${l} ${pct(p.impact[k])}`).join(" · ") },
            IMPACT.map(([k]) => h(`i.ib-${k}`, { style: { width: `${(p.impact[k] * (k === "threat" ? 0.4 : k === "ball" ? 0.25 : k === "progression" ? 0.2 : 0.15) / max) * 100}%` } }))),
          h("b.imp-val", pct(p.impact.total)),
          h("small.imp-detail", [p.xg ? `${num(p.xg, 2)} xG` : null, p.xa ? `${num(p.xa, 2)} xA` : null, p.touches ? `${Math.round(p.touches)} touches` : null,
            p.final_third ? `${Math.round(p.final_third)} into final third` : null, (p.tackles || 0) + (p.interceptions || 0) + (p.recoveries || 0) ? `${Math.round((p.tackles || 0) + (p.interceptions || 0) + (p.recoveries || 0))} won back` : null,
            p.gk && p.saves ? `${Math.round(p.saves)} saves` : null].filter(Boolean).join(" · "))))));
    };
    return h("div.lw-impacts", side(m.home), side(m.away));
  }

  function statsTable(L) {
    const periods = Object.keys(L.stats);
    const rows = L.stats[statsPeriod] || L.stats.All || [];
    const seg = h("div.seg.sm", periods.map((p) => h("button", { type: "button", "aria-pressed": p === statsPeriod, onclick: () => { statsPeriod = p; draw(L); } },
      p === "All" ? "Match" : p === "FirstHalf" ? "1st half" : "2nd half")));
    const fmt = (k, v) => (v == null ? "–" : k === "possession" ? `${Math.round(v)}%` : k === "xg" || k === "xgot" ? num(v, 2) : k === "distance" ? `${num(v, 1)} km` : Math.round(v));
    return h("div.card.lw-stats",
      h("div.ph-head", h("h3.card-title", "The numbers so far"), periods.length > 1 ? seg : null),
      h("ol.ls-rows", rows.map((r) => {
        const tot = (r.h || 0) + (r.a || 0), sh = tot ? (r.h || 0) / tot : 0.5;
        return h("li", h("b.ls-h", fmt(r.key, r.h)),
          h("span.ls-mid", h("span.ls-label", r.label), h("span.ls-bar", h("i.h", { style: { width: `${sh * 100}%` }, vars: { "--c": hc } }), h("i.a", { style: { width: `${(1 - sh) * 100}%` }, vars: { "--c": ac } }))),
          h("b.ls-a", fmt(r.key, r.a)));
      })));
  }

  function feed(L) {
    const icons = { goal: "Goal", yellow: "Yellow", red: "Red", sub: "Sub", var: "VAR", half: "", added: "" };
    return h("div.card.lw-feed", h("h3.card-title", "As it happened"),
      h("ol.rp-feed", [...L.events].reverse().filter((e) => e.kind !== "half" || e.label).map((e) => h(`li.rp-ev.${e.kind}`, { vars: { "--c": e.team_id ? col(e.team_id) : "var(--line)" } },
        h("b", e.label),
        h("span", e.kind === "goal" ? [h("strong", `${icons.goal} ${e.score}`), ` ${e.player}${e.penalty ? " (pen)" : ""}${e.own_goal ? " (og)" : ""}${e.assist ? `, assisted by ${e.assist}` : ""}`]
          : e.kind === "sub" ? [h("strong", icons.sub), ` ${e.in} on for ${e.out}${e.injury ? " (injury)" : ""}`]
          : e.kind === "yellow" || e.kind === "red" ? [h("strong", icons[e.kind]), ` ${e.player}${e.reason ? `, ${e.reason.toLowerCase()}` : ""}`]
          : e.kind === "var" ? [h("strong", "VAR"), ` ${e.decision || "check"}`]
          : e.kind === "added" ? `${e.minutes} minutes added` : e.label)))));
  }

  function physical(L) {
    const top = (k, fmtv) => [m.home, m.away].map((id) => {
      const p = L.players.filter((x) => x.team_id === id && x[k] != null).sort((a, b) => b[k] - a[k])[0];
      return p ? h("li", chip(id, col(id)), h("span", p.name), h("b", fmtv(p[k]))) : null;
    });
    const has = L.players.some((p) => p.distance != null || p.top_speed != null);
    if (!has) return null;
    return h("div.card.lw-phys", h("h3.card-title", "Running", h("small", "FotMob tracking")),
      h("h4.sub-title", "Furthest so far"), h("ol.phys-list", top("distance", (v) => `${num(v, 1)} km`)),
      h("h4.sub-title", "Top speed"), h("ol.phys-list", top("top_speed", (v) => `${num(v, 1)} km/h`)));
  }

  function draw(L) {
    drawBand(L);
    const wpHost = h("div.chart.wp"), moHost = h("div.chart.mo"), xgHost = h("div.chart.xg"), shotHost = h("div.shotmap");
    const readout = h("p.shot-readout", "Hover or tap a shot for its details.");
    body.replaceChildren(h("div.page.match-page",
      h("section.msec#s-live", { "data-sec": "live" }, sign(null, L.status.phase === "finished" ? "How it finished" : "Live"),
        L.mode === "demo" ? note("Demo: a finished match replayed minute by minute from the cache. Whole-match team and player counts are scaled to the minute, so they are approximate; goals, cards, shots, xG and momentum are exact.") : null,
        h("div.lw-top", nowCard(L), statsTable(L)),
        h("div.lw-charts",
          h("figure.rp-chart", h("figcaption", "Chance of winning so far"), wpHost),
          h("figure.rp-chart", h("figcaption", "Momentum", h("small", " · FotMob's minute-by-minute pressure")), moHost),
          h("figure.rp-chart", h("figcaption", "Expected goals so far"), xgHost)),
        h("h3.lw-sub", "Who's driving it"),
        note("Each player's share of his side's threat (xG + xA), ball (touches), progression (passes into the final third, line-breaking passes, dribbles) and defending, weighted 40 / 25 / 20 / 15 into one share of the side's game. Ratings are FotMob's live ratings."),
        h("div.imp-key", IMPACT.map(([k, l, d]) => h("span", h(`i.ib-${k}`), h("b", l), ` ${d}`))),
        impactBoard(L),
        h("div.lw-bottom",
          h("div.card", h("h3.card-title", "Shots"), shotHost, readout),
          feed(L), physical(L)))));
    const end = Math.max(95, L.status.minute + 2);
    const marks = L.events.filter((e) => e.kind === "goal" || e.kind === "red").map((e) => ({ t: e.t, kind: e.kind, label: e.label, score: e.score }));
    const nm = [team(m.home).short, team(m.away).short];
    requestAnimationFrame(() => {
      const now = Math.min(L.status.minute, end);
      if (L.wp.length > 1) C.winProb(wpHost, L.wp, { hc, ac, end, events: marks, names: nm })?.cursor?.(now);
      if (L.momentum.length) C.momentum(moHost, L.momentum, { hc, ac, end, names: nm })?.cursor?.(now);
      C.xgRace(xgHost, L.shots, { home: m.home, hc, ac, end, names: [team(m.home).code, team(m.away).code] })?.cursor?.(now);
      const sm = C.shotMap(shotHost, L.shots, { home: m.home, hc, ac, codeOf: (id) => team(id).code, cine: true,
        onPick: (sh, text) => readout.replaceChildren(chip(sh.team_id, col(sh.team_id)), " ", text) });
      sm?.cursor?.(end);
      if (moving() && L.status.minute !== lastMinute && lastMinute >= 0) {
        window.gsap.from(band.querySelector(".hero-score"), { scale: 1.08, duration: 0.5, ease: "back.out(2)" });
      }
      lastMinute = L.status.minute;
    });
  }

  draw(first);
  const every = first.mode === "demo" ? 4000 : 30000;
  timer = setInterval(async () => {
    if (!el.isConnected) return clearInterval(timer);
    const L = await liveFile(M.page);
    if (!L) return;
    const goalsBefore = body.querySelectorAll(".rp-ev.goal").length;
    const y = window.scrollY;
    draw(L);
    window.scrollTo(0, y);                                // refreshing never moves the reader
    if (L.events.filter((e) => e.kind === "goal").length > goalsBefore && moving()) goalFlash(band, L.events.filter((e) => e.kind === "goal").at(-1), col);
    if (L.status.phase === "finished" && L.mode === "live") clearInterval(timer);
  }, every);
  return el;
}

/** A goal lands: the band flashes in the scoring side's colour and the score slots in. */
function goalFlash(band, g, col) {
  const f = h("div.goal-flash", { vars: { "--c": col(g.team_id) } }, h("b", "GOAL"), h("span", `${g.player} ${g.label}`));
  band.append(f);
  window.gsap.timeline({ onComplete: () => f.remove() })
    .fromTo(f, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.45, ease: "expo.out" })
    .to(f, { clipPath: "inset(0 0 0 100%)", duration: 0.45, ease: "expo.in" }, 2.4);
}

/** The home desk's live channel cells. */
export function liveCells(LI) {
  return (LI?.matches || []).map((x) => {
    const k = x.now[0] >= x.now[2] ? 0 : 2;
    return h("a.ld-cell.ld-live", { href: `#m/${x.page}` },
      h(`span.ld-ft.${x.phase}`, x.phase === "live" ? h("i.live-dot") : null, x.label),
      h("span.ld-main", h("b", `${team(x.home).code} ${x.score[0]}–${x.score[1]} ${team(x.away).code}`),
        h("small", x.var ? "VAR check" : x.phase === "finished" ? "full time" : `${team(k ? x.away : x.home).code} ${pct(x.now[k])} to win${x.mode === "demo" ? " · demo" : ""}`)));
  });
}
