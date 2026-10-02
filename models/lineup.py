"""Phase 3: lineup-aware player ratings (regularised plus-minus on xG).

The club-level Dixon-Coles model rates teams; the betting market prices the eleven
players who actually start. This model closes that gap.

1. Every match is cut into stints: stretches where the same players are on the pitch
   (a substitution or a sending-off starts a new stint). For each stint and each side we
   know who attacked, who defended, for how long, and how much xG the attack created.
2. A Poisson regression over all stints (log-linear, exposure = minutes) gives every
   player an attacking rating (xG his side creates with him on, relative to average) and
   a defensive rating (xG his side stops), adjusted for teammates and opponents:
       log E[xG] = log(minutes / 90) + c + home * h + sum(att of attackers)
                   - sum(def of defenders) + man_adv * (n_attackers - n_defenders)
   Ridge shrinkage keeps players with few minutes near average; time decay favours
   recent form. This is regularised adjusted plus-minus (RAPM), as used in basketball.
3. For a fixture, the two starting XIs give a player-level prediction (expected goals from
   the sum of the starters' ratings), and the final forecast is an ensemble: 70% the club
   Dixon-Coles score matrix, 30% the player model's.

What the backtest showed (1,570 matches, 2022/23-2026/27, XIs as announced before kick-off,
the same information the closing odds have):
   club model 0.1992 RPS, player model alone 0.2001, ensemble 0.1979, market 0.1952.
   The player model alone is noisier than the club model, but its errors differ, so the blend
   beats the club model by 0.0014 +/- 0.0010 RPS and cuts the gap to the market by a third.
   (Nudging the club model by "XI vs usual XI" instead gained only 0.0003 +/- 0.0007.)

    python -m backtest.walk_forward --all --lineups
"""
from collections import defaultdict
from datetime import datetime

import numpy as np
from scipy import sparse
from scipy.optimize import minimize

from models.poisson_baseline import DixonColes, MAX_GOALS, tau

MATCH_END = 93                  # nominal full time incl. stoppage, for stint lengths
DEFAULT_LINEUP_RIDGE = 10.0     # shrinkage on player ratings (per player); 10 beat 30 in the ensemble
DEFAULT_LINEUP_XI = 0.0015      # time decay per day for player ratings (half-life ~15 months)
PLAYER_WEIGHT = 0.3             # share of the ensemble taken from the player model


def _days(s):
    return datetime.fromisoformat(str(s)[:10]).toordinal()


def load_stints(conn, before=None):
    """One row per (stint, attacking side): attackers, defenders, minutes, xG created."""
    where = "WHERE m.status = 'finished'" + (" AND m.date_utc < ?" if before else "")
    args = (before,) if before else ()
    matches = {r["match_id"]: dict(r) for r in conn.execute(
        f"SELECT match_id, date_utc, home_team_id, away_team_id FROM matches m {where}", args)}
    if not matches:
        return []
    ids = tuple(matches)
    q = lambda sql: conn.execute(sql.format(ids=",".join("?" * len(ids))), ids)
    starters, events, shots = defaultdict(lambda: defaultdict(set)), defaultdict(list), defaultdict(list)
    for r in q("SELECT match_id, team_id, player_id FROM match_lineups WHERE starter = 1 AND match_id IN ({ids})"):
        starters[r["match_id"]][r["team_id"]].add(r["player_id"])
    for r in q("SELECT match_id, team_id, minute, player_out_id, player_in_id FROM substitutions WHERE match_id IN ({ids})"):
        events[r["match_id"]].append((r["minute"], r["team_id"], r["player_out_id"], r["player_in_id"]))
    for r in q("SELECT match_id, team_id, minute, player_id FROM cards WHERE card_type != 'yellow' AND match_id IN ({ids})"):
        events[r["match_id"]].append((r["minute"], r["team_id"], r["player_id"], None))
    for r in q("SELECT match_id, team_id, minute, xg FROM shots WHERE xg IS NOT NULL AND match_id IN ({ids})"):
        shots[r["match_id"]].append((min(r["minute"] or 0, MATCH_END - 1), r["team_id"], r["xg"]))

    out = []
    for mid, m in matches.items():
        h, a = m["home_team_id"], m["away_team_id"]
        on = {h: set(starters[mid].get(h, ())), a: set(starters[mid].get(a, ()))}
        if len(on[h]) != 11 or len(on[a]) != 11:
            continue
        cuts = sorted({min(max(e[0], 1), MATCH_END - 1) for e in events[mid]} | {0, MATCH_END})
        evs = sorted(events[mid], key=lambda e: e[0])
        k = 0
        for start, end in zip(cuts, cuts[1:]):
            while k < len(evs) and min(max(evs[k][0], 1), MATCH_END - 1) <= start:
                _, team, out_id, in_id = evs[k]
                if team in on:
                    on[team].discard(out_id)
                    if in_id is not None:
                        on[team].add(in_id)
                k += 1
            dur = end - start
            if dur <= 0:
                continue
            for att, dfn, home in ((h, a, 1), (a, h, 0)):
                xg = sum(x for t, team, x in shots[mid] if team == att and start <= t < end)
                out.append({"match_id": mid, "date": m["date_utc"], "home": home, "minutes": dur, "xg": xg,
                            "att": tuple(on[att]), "dfn": tuple(on[dfn]), "n_adv": len(on[att]) - len(on[dfn])})
    return out


class LineupModel:
    def __init__(self, players, att, dfn, c, home, adv):
        self.index = {p: i for i, p in enumerate(players)}
        self.att, self.dfn, self.c, self.home_adv, self.adv = att, dfn, c, home, adv

    @classmethod
    def fit(cls, stints, as_of, ridge=DEFAULT_LINEUP_RIDGE, xi=DEFAULT_LINEUP_XI):
        players = sorted({p for s in stints for p in s["att"]} | {p for s in stints for p in s["dfn"]})
        idx = {p: i for i, p in enumerate(players)}
        n, P = len(stints), len(players)
        rows_a, cols_a, rows_d, cols_d = [], [], [], []
        for r, s in enumerate(stints):
            for p in s["att"]:
                rows_a.append(r); cols_a.append(idx[p])
            for p in s["dfn"]:
                rows_d.append(r); cols_d.append(idx[p])
        A = sparse.csr_matrix((np.ones(len(rows_a)), (rows_a, cols_a)), shape=(n, P))
        D = sparse.csr_matrix((np.ones(len(rows_d)), (rows_d, cols_d)), shape=(n, P))
        y = np.array([s["xg"] for s in stints])
        expo = np.array([s["minutes"] / 90 for s in stints])
        home = np.array([s["home"] for s in stints], float)
        adv = np.array([s["n_adv"] for s in stints], float)
        ref = _days(as_of)
        w = np.exp(-xi * np.maximum(ref - np.array([_days(s["date"]) for s in stints]), 0))

        def f(p):
            ta, td, c, hh, g = p[:P], p[P:2 * P], p[-3], p[-2], p[-1]
            eta = np.log(expo) + c + hh * home + g * adv + A @ ta - D @ td
            mu = np.exp(eta)
            resid = w * (mu - y)                       # d(-loglik)/d eta for Poisson
            loss = (w * (mu - y * eta)).sum() + ridge * (ta @ ta + td @ td)
            grad = np.concatenate([A.T @ resid + 2 * ridge * ta, -(D.T @ resid) + 2 * ridge * td,
                                   [resid.sum(), (resid * home).sum(), (resid * adv).sum()]])
            return loss, grad

        p0 = np.zeros(2 * P + 3)
        p0[-3] = np.log(max(y.sum() / expo.sum(), 1e-3))
        res = minimize(f, p0, jac=True, method="L-BFGS-B", options={"maxiter": 500})
        p = res.x
        return cls(players, p[:P], p[P:2 * P], p[-3], p[-2], p[-1])

    def strength(self, xi_ids):
        """(attack, defence) of a starting XI: sums of the players' ratings (unknown players = 0)."""
        a = sum(self.att[self.index[p]] for p in xi_ids if p in self.index)
        d = sum(self.dfn[self.index[p]] for p in xi_ids if p in self.index)
        return a, d


class Ensemble:
    """The production forecaster: 70% club Dixon-Coles, 30% player model from the starting XIs.
    With no XI known (a fixture days away), each club's most recent XI stands in."""

    def __init__(self, conn, dc: DixonColes, lm: LineupModel, before, weight=PLAYER_WEIGHT):
        self.conn, self.dc, self.lm, self.before, self.weight = conn, dc, lm, before, weight

    def xi(self, match_id, team_id):
        return [r[0] for r in self.conn.execute(
            "SELECT player_id FROM match_lineups WHERE match_id = ? AND team_id = ? AND starter = 1", (match_id, team_id))]

    def last_xi(self, team_id):
        r = self.conn.execute("""SELECT l.match_id FROM match_lineups l JOIN matches m USING (match_id)
                                  WHERE l.team_id = ? AND l.starter = 1 AND m.date_utc < ?
                                  ORDER BY m.date_utc DESC LIMIT 1""", (team_id, self.before)).fetchone()
        return self.xi(r[0], team_id) if r else []

    def player_rates(self, home_xi, away_xi):
        ah, dh = self.lm.strength(home_xi)
        aa, da = self.lm.strength(away_xi)
        scale = MATCH_END / 90
        return (float(np.exp(self.lm.c + self.lm.home_adv + ah - da) * scale),
                float(np.exp(self.lm.c + aa - dh) * scale))

    def _matrix(self, lam, mu, max_goals):
        from scipy.stats import poisson
        g = np.arange(max_goals + 1)
        m = np.outer(poisson.pmf(g, lam), poisson.pmf(g, mu))
        xx, yy = np.meshgrid(g, g, indexing="ij")
        m *= tau(xx, yy, np.full_like(m, lam), np.full_like(m, mu), self.dc.rho)
        m = np.clip(m, 0, None)
        return m / m.sum()

    def _xis(self, home, away, home_xi, away_xi):
        return (home_xi if home_xi and len(home_xi) == 11 else self.last_xi(home),
                away_xi if away_xi and len(away_xi) == 11 else self.last_xi(away))

    def score_matrix(self, home, away, home_xi=None, away_xi=None, max_goals=MAX_GOALS):
        club = self.dc.score_matrix(home, away, max_goals)
        home_xi, away_xi = self._xis(home, away, home_xi, away_xi)
        if len(home_xi) != 11 or len(away_xi) != 11:
            return club                                  # a club with no lineup history: club model only
        return (1 - self.weight) * club + self.weight * self._matrix(*self.player_rates(home_xi, away_xi), max_goals)

    def rates(self, home, away, home_xi=None, away_xi=None):
        """Expected goals of the ensemble (the mixture's mean)."""
        lam, mu = self.dc.rates(home, away)
        home_xi, away_xi = self._xis(home, away, home_xi, away_xi)
        if len(home_xi) != 11 or len(away_xi) != 11:
            return lam, mu
        pl, pm = self.player_rates(home_xi, away_xi)
        w = self.weight
        return (1 - w) * lam + w * pl, (1 - w) * mu + w * pm


def ensemble_for(conn, before, dc=None):
    """Fit both halves on everything before `before` and return the ensemble."""
    from models.poisson_baseline import load_finished
    dc = dc or DixonColes.fit(load_finished(conn, before=before), as_of=before)
    return Ensemble(conn, dc, LineupModel.fit(load_stints(conn, before=before), before), before)
