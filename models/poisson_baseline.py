"""Phase 1: Dixon-Coles / Poisson baseline (architecture §6).

log(lambda_home) = mu + home_adv + attack[home] - defence[away]
log(lambda_away) = mu            + attack[away] - defence[home]
with the Dixon-Coles low-score correction rho and exponential time decay so
recent matches weigh more. Attack params are sum-to-zero constrained.

The likelihood blends goals and expected goals (xG): each match counts 30% as its
actual score and 70% as its xG, treated as a continuous Poisson observation.
Goals alone are noisy; xG alone ignores finishing skill.

Usage:
    python -m models.poisson_baseline                 # fit on all finished matches, print ratings
    python -m models.poisson_baseline --fixtures 10   # + scoreline matrices for next 10 fixtures
"""
import argparse
from dataclasses import dataclass
from datetime import datetime

import numpy as np
from scipy.optimize import minimize
from scipy.special import gammaln
from scipy.stats import poisson

MAX_GOALS = 10          # matrix covers 0..10 goals per side; mass beyond that is negligible
DEFAULT_XI = 0.003      # time decay per day; half-life ~230 days (Dixon & Coles used 0.0019)
DEFAULT_RIDGE = 1.0     # L2 shrinkage of attack/defence toward league average
DEFAULT_XG_WEIGHT = 0.7 # share of each match's likelihood taken from xG rather than goals (0 = goals only)
# All three chosen on the pooled walk-forward backtest (1,570 matches, 2022/23-2026/27) against
# Pinnacle closing odds: RPS 0.1992 vs market 0.1952 (+0.0041 ± 0.0025). Goals only with the old
# settings: +0.0076. Gains from tuning are small; history and the xG blend did most of the work.


def _days(date_str):
    return datetime.fromisoformat(str(date_str)[:10]).toordinal()


def tau(x, y, lam, mu, rho):
    """Dixon-Coles correction for 0-0, 1-0, 0-1, 1-1. Vectorised."""
    t = np.ones_like(lam)
    t = np.where((x == 0) & (y == 0), 1 - lam * mu * rho, t)
    t = np.where((x == 0) & (y == 1), 1 + lam * rho, t)
    t = np.where((x == 1) & (y == 0), 1 + mu * rho, t)
    t = np.where((x == 1) & (y == 1), 1 - rho, t)
    return t


@dataclass
class DixonColes:
    teams: list
    attack: np.ndarray
    defence: np.ndarray
    home_adv: float
    mu: float
    rho: float

    @classmethod
    def fit(cls, matches, as_of=None, xi=DEFAULT_XI, ridge=None, xg_weight=DEFAULT_XG_WEIGHT):
        """matches: iterable of (date, home_id, away_id, home_goals, away_goals[, home_xg, away_xg]).
        Matches without xG count fully as goals."""
        ridge = DEFAULT_RIDGE if ridge is None else ridge
        matches = list(matches)
        teams = sorted({m[1] for m in matches} | {m[2] for m in matches})
        idx = {t: i for i, t in enumerate(teams)}
        n = len(teams)
        h = np.array([idx[m[1]] for m in matches])
        a = np.array([idx[m[2]] for m in matches])
        x = np.array([m[3] for m in matches], dtype=float)
        y = np.array([m[4] for m in matches], dtype=float)
        hx = np.array([m[5] if len(m) > 6 and m[5] is not None else np.nan for m in matches], dtype=float)
        ax = np.array([m[6] if len(m) > 6 and m[6] is not None else np.nan for m in matches], dtype=float)
        has_xg = ~np.isnan(hx) & ~np.isnan(ax)
        hx, ax = np.where(has_xg, hx, 0.0), np.where(has_xg, ax, 0.0)
        wx = np.where(has_xg, xg_weight, 0.0)           # weight on the xG likelihood per match
        wg = 1.0 - wx
        days = np.array([_days(m[0]) for m in matches])
        ref = _days(as_of) if as_of else days.max()
        w = np.exp(-xi * np.maximum(ref - days, 0))

        def unpack(p):
            att = np.append(p[: n - 1], -p[: n - 1].sum())   # sum-to-zero
            dfn = p[n - 1: 2 * n - 1]
            return att, dfn, p[-3], p[-2], p[-1]

        def nll(p):
            att, dfn, home, mu0, rho = unpack(p)
            lam = np.exp(mu0 + home + att[h] - dfn[a])
            mu = np.exp(mu0 + att[a] - dfn[h])
            t = tau(x, y, lam, mu, rho)
            if np.any(t <= 0):
                return 1e12
            ll_goals = np.log(t) + poisson.logpmf(x, lam) + poisson.logpmf(y, mu)
            # xG as a continuous Poisson observation: k log(l) - l - log Gamma(k + 1)
            ll_xg = hx * np.log(lam) - lam - gammaln(hx + 1) + ax * np.log(mu) - mu - gammaln(ax + 1)
            ll = wg * ll_goals + wx * ll_xg
            return -(w * ll).sum() + (ridge + 1e-3) * ((att ** 2).sum() + (dfn ** 2).sum())

        p0 = np.concatenate([np.zeros(n - 1), np.zeros(n), [0.25, 0.3, -0.05]])
        bounds = [(None, None)] * (2 * n - 1) + [(None, None), (None, None), (-0.3, 0.3)]
        res = minimize(nll, p0, method="L-BFGS-B", bounds=bounds)
        att, dfn, home, mu0, rho = unpack(res.x)
        return cls(teams, att, dfn, float(home), float(mu0), float(rho))

    def _params(self, team_id):
        """(attack, defence); a team with no history gets the bottom-3 average (promoted-side prior)."""
        if team_id in self.teams:
            k = self.teams.index(team_id)
            return self.attack[k], self.defence[k]
        weakest = np.argsort(self.attack + self.defence)[:3]
        return self.attack[weakest].mean(), self.defence[weakest].mean()

    def rates(self, home_id, away_id):
        ah, dh = self._params(home_id)
        aa, da = self._params(away_id)
        lam = np.exp(self.mu + self.home_adv + ah - da)
        mu = np.exp(self.mu + aa - dh)
        return float(lam), float(mu)

    def score_matrix(self, home_id, away_id, max_goals=MAX_GOALS):
        """P(home=i, away=j), i,j in 0..max_goals, normalised."""
        lam, mu = self.rates(home_id, away_id)
        g = np.arange(max_goals + 1)
        m = np.outer(poisson.pmf(g, lam), poisson.pmf(g, mu))
        xx, yy = np.meshgrid(g, g, indexing="ij")
        m *= tau(xx, yy, np.full_like(m, lam), np.full_like(m, mu), self.rho)
        m = np.clip(m, 0, None)  # tau can dip below 0 at extreme rates
        return m / m.sum()


def outcome_probs(m):
    return float(np.tril(m, -1).sum()), float(np.trace(m)), float(np.triu(m, 1).sum())


def derived_markets(m):
    """Markets off the same matrix (§6): O/U 2.5, BTTS, clean sheets."""
    g = np.arange(m.shape[0])
    total = g[:, None] + g[None, :]
    return {
        "over_2.5": float(m[total > 2.5].sum()),
        "btts": float(m[1:, 1:].sum()),
        "home_clean_sheet": float(m[:, 0].sum()),
        "away_clean_sheet": float(m[0, :].sum()),
    }


def load_finished(conn, before=None, seasons=None):
    q = """SELECT date_utc, home_team_id, away_team_id, home_goals_ft, away_goals_ft, home_xg, away_xg
             FROM matches WHERE status = 'finished' AND home_goals_ft IS NOT NULL"""
    params = []
    if before:
        q += " AND date_utc < ?"
        params.append(before)
    if seasons:
        q += f" AND season IN ({','.join('?' * len(seasons))})"
        params += list(seasons)
    return [tuple(r) for r in conn.execute(q + " ORDER BY date_utc", params)]


def main():
    from ingest import db

    ap = argparse.ArgumentParser()
    ap.add_argument("--fixtures", type=int, default=0, help="show predictions for next N fixtures")
    args = ap.parse_args()

    conn = db.connect()
    matches = load_finished(conn)
    if len(matches) < 50:
        raise SystemExit(f"only {len(matches)} finished matches in the db — run ingest.fotmob first")
    model = DixonColes.fit(matches)
    names = dict(conn.execute("SELECT team_id, name FROM teams").fetchall())

    print(f"fit on {len(matches)} matches | home_adv={model.home_adv:.3f} rho={model.rho:.3f}\n")
    print(f"{'team':<28}{'attack':>8}{'defence':>9}")
    for k in np.argsort(-(model.attack + model.defence)):
        print(f"{names.get(model.teams[k], model.teams[k]):<28}{model.attack[k]:>8.3f}{model.defence[k]:>9.3f}")

    if args.fixtures:
        upcoming = conn.execute(
            """SELECT date_utc, home_team_id, away_team_id FROM matches
               WHERE status = 'scheduled' ORDER BY date_utc LIMIT ?""", (args.fixtures,)).fetchall()
        print()
        for d, hid, aid in upcoming:
            m = model.score_matrix(hid, aid)
            ph, pd, pa = outcome_probs(m)
            i, j = np.unravel_index(m.argmax(), m.shape)
            mk = derived_markets(m)
            print(f"{d[:10]}  {names.get(hid):>22} v {names.get(aid):<22} "
                  f"H {ph:.0%} D {pd:.0%} A {pa:.0%} | likeliest {i}-{j} ({m[i, j]:.0%}) "
                  f"| O2.5 {mk['over_2.5']:.0%} BTTS {mk['btts']:.0%}")


if __name__ == "__main__":
    main()
