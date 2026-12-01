// Results: every played match of a season, round by round, each one a way into its full analysis.
// A round's numbers lead (goals, shocks, the side the chances favoured most), then its matches.
import { state, h, team, chip, crest, pairColours, num, date, icon, sign, note } from "./core.js";
import { flip, moving } from "./motion.js";
import { snd } from "./sound.js";
import { openPop } from "./pop.js";

export async function renderResults(main, rest) {
  const IDX = state.IDX;
  let season = rest[0] ? rest[0].replace("-", "/") : IDX.current;
  if (!IDX.matches.some((m) => m.season === season && m.status === "finished")) season = IDX.current;
  const played = (s) => IDX.matches.filter((m) => m.season === s && m.status === "finished");
  const rounds = (s) => [...new Set(played(s).map((m) => m.round))].sort((a, b) => a - b);
  let round = rest[1] ? +rest[1] : Math.max(...rounds(season));
  const seasons = [...new Set(IDX.matches.filter((m) => m.status === "finished").map((m) => m.season))].sort().reverse();
  const seasonSeg = h("div.seg", { role: "group", "aria-label": "Season" });
  const roundRail = h("div.round-rail", { role: "group", "aria-label": "Round" });
  const summary = h("div.rr-summary");
  const grid = h("ol.result-grid");
  function draw(animate = false) {
    const rs = rounds(season);
    if (!rs.includes(round)) round = rs[rs.length - 1];
    history.replaceState(null, "", `#results/${season.replace("/", "-")}/${round}`);
    seasonSeg.replaceChildren(...seasons.map((s) => h("button", { type: "button", "aria-pressed": s === season, onclick: () => { season = s; round = Math.max(...rounds(s)); draw(true); } }, s)));
    roundRail.replaceChildren(...rs.map((r) => h("button.rr-chip", { type: "button", "aria-pressed": r === round, "aria-label": `Round ${r}`, onclick: () => { round = r; draw(true); } }, r)));
    const ms = played(season).filter((m) => m.round === round).sort((a, b) => a.date.localeCompare(b.date));
    const goals = ms.reduce((a, m) => a + m.hg + m.ag, 0);
    const shocks = ms.filter((m) => m.upset);
    const xgTot = ms.filter((m) => m.xg?.[0] != null);
    const lucky = xgTot.map((m) => ({ m, gap: Math.max(Math.abs((m.hg - m.ag) - (m.xg[0] - m.xg[1]))) })).sort((a, b) => b.gap - a.gap)[0];
    summary.replaceChildren(
      h("div.rr-fig", h("b", goals), h("small", `goals in ${ms.length} matches`)),
      h("div.rr-fig", h("b", (goals / Math.max(1, ms.length)).toFixed(1)), h("small", "a game")),
      h("div.rr-fig", h("b", shocks.length), h("small", shocks.length === 1 ? "shock result" : "shock results")),
      lucky ? h("a.rr-fig.link", { href: `#m/${lucky.m.page}` }, h("b", `${team(lucky.m.home).code} ${lucky.m.hg}–${lucky.m.ag} ${team(lucky.m.away).code}`), h("small", `furthest from the chances (xG ${num(lucky.m.xg[0], 1)}–${num(lucky.m.xg[1], 1)})`)) : null);
    const fill = () => grid.replaceChildren(...ms.map((m) => {
      const [hc, ac] = pairColours(m.home, m.away);
      const res = m.hg > m.ag ? "h" : m.hg < m.ag ? "a" : "d";
      return h("li", { "data-flip-id": m.page }, h("article.result", { vars: { "--hc": hc, "--ac": ac }, "data-res": res },
        h("header.res-top", h("span", date(m.date)), m.upset ? h("span.res-shock", "Shock") : null),
        h("div.res-face",
          h("div.res-t", crest(m.home, 56), h("b", team(m.home).short)),
          h("div.res-s", h("b", m.hg), h("i", "–"), h("b", m.ag)),
          h("div.res-t", crest(m.away, 56), h("b", team(m.away).short))),
        m.xg?.[0] != null ? h("div.res-xg", { role: "img", "aria-label": `Expected goals ${num(m.xg[0], 2)} to ${num(m.xg[1], 2)}` },
          h("small", "xG"), h("span.res-xgbar", h("i", { style: { flexGrow: m.xg[0] }, vars: { "--c": hc } }), h("i", { style: { flexGrow: m.xg[1] }, vars: { "--c": ac } })), h("small", `${num(m.xg[0], 1)} – ${num(m.xg[1], 1)}`)) : null,
        h("footer.res-go",
          h("button.res-peek", { type: "button", onclick: () => { snd("open"); openPop(m.page); } }, "Quick look"),
          h("a.res-open", { href: `#m/${m.page}` }, "Full analysis", icon("arrow")))));
    }));
    animate && moving() ? flip(grid, fill, { selector: "[data-flip-id]" }) : fill();
  }
  main.replaceChildren(h("div.page.screen",
    h("header.screen-head", sign(null, "Results", { level: "h1" }), h("p.sec-lede", "Every match already played, round by round. Each opens its full analysis: what decided it, how the odds moved minute by minute, the players, the managers' changes, the shapes and the autopsy.")),
    h("div.controls", seasonSeg), roundRail, summary, grid,
    note("A shock is a result the model gave less than a one-in-four chance before kick-off.")));
  draw();
}
