"""Learned match explanations: which differences in a game's numbers go with the margin.

The 'deciding factors' in why.py are ranked by hand-set weights. This module learns the
weights instead. A ridge regression maps the home-minus-away gap in each match statistic
to the final goal difference, trained only on seasons before the one being explained.
Goals themselves never enter as inputs, so the model can't just learn that the side
that scored more won.

For a linear model the SHAP value of a feature is exact: coefficient x (value - training
mean). Features are summed into seven readable factors, so each match gets 'chance
quality +0.9 goals, territory +0.3 ...' in units a reader can check against the score.

Two cautions shape the wording on the site:
  * These are associations, not causes. A side that leads early sits back, so possession
    can go *with* losing (game-state effects); the model reports it that way round.
  * Shot-on-target quality (xGOT) is the input closest to the goals themselves. It is kept,
    labelled 'finishing', because placement is a real reason matches are won.

    python -m analysis.explain            # fit, validate by season, print the report
"""
import sqlite3

import numpy as np

from ingest import sources
from ingest.constants import DB_PATH

SET_PIECES = {"SetPiece", "FromCorner", "FreeKick", "ThrowInSetPiece"}
RIDGE = 10.0

# feature -> factor. Distance, sprints and line-breaking passes only exist from 2025/26,
# so they stay in the hand-written factors (why.py) and out of the learned model.
FEATURES = {
    "xg_open":     "Chance quality",
    "big":         "Chance quality",
    "xg_sp":       "Set pieces",
    "finishing":   "Finishing",
    "box_touches": "Territory",
    "final_third": "Progression",
    "possession":  "Possession",
    "recoveries":  "Ball-winning",
    "duels":       "Ball-winning",
    "tackles":     "Ball-winning",
    "reds":        "Discipline",
}
FACTORS = list(dict.fromkeys(FEATURES.values()))


def _sum_stat(d, team_id, key):
    tot, seen = 0.0, False
    for p in (d["content"].get("playerStats") or {}).values():
        if p.get("teamId") != team_id:
            continue
        for g in p.get("stats") or []:
            s = (g.get("stats") or {}).get(key)
            if s and (s.get("stat") or {}).get("value") is not None:
                tot += float(s["stat"]["value"])
                seen = True
                break
    return tot if seen else None


def team_numbers(d, team_id):
    """One side's numbers from a FotMob match-details payload (None where FotMob has none)."""
    shots = [s for s in (d["content"].get("shotmap") or {}).get("shots") or []
             if s.get("teamId") == team_id and not s.get("isOwnGoal")]
    xg = sum(s.get("expectedGoals") or 0 for s in shots)
    sp = sum(s.get("expectedGoals") or 0 for s in shots if s.get("situation") in SET_PIECES)
    on = [s for s in shots if s.get("expectedGoalsOnTarget") is not None]
    dist = _sum_stat(d, team_id, "Distance covered")
    return {
        "xg": xg, "xg_open": xg - sp, "xg_sp": sp,
        "big": sum(1 for s in shots if (s.get("expectedGoals") or 0) >= 0.3),
        # placement: on-target quality minus the chance quality of those same shots
        "finishing": sum((s.get("expectedGoalsOnTarget") or 0) - (s.get("expectedGoals") or 0) for s in on),
        "box_touches": _sum_stat(d, team_id, "Touches in opposition box"),
        "final_third": _sum_stat(d, team_id, "Passes into final third"),
        "line_breaking": _sum_stat(d, team_id, "Line breaking passes"),
        "distance": None if dist is None else dist / 1000 if dist > 1000 else dist,
        "sprints": _sum_stat(d, team_id, "Number of sprints"),
        "recoveries": _sum_stat(d, team_id, "Recoveries"),
        "duels": _sum_stat(d, team_id, "Duels won"),
    }


def match_row(conn, m, d=None):
    """Home-minus-away feature gaps for one finished match, or None if data is missing."""
    d = d if d is not None else sources.match_details(m["match_id"])
    if not d:
        return None
    h, a = m["home_team_id"], m["away_team_id"]
    H, A = team_numbers(d, h), team_numbers(d, a)
    ts = {r["team_id"]: r for r in conn.execute(
        "SELECT team_id, possession_pct, pass_accuracy_pct, tackles FROM match_team_stats WHERE match_id=?", (m["match_id"],))}
    reds = {t: 0 for t in (h, a)}
    for r in conn.execute("SELECT team_id FROM cards WHERE match_id=? AND card_type IN ('red','yellow_red')", (m["match_id"],)):
        if r["team_id"] in reds:
            reds[r["team_id"]] += 1
    for t, T in ((h, H), (a, A)):
        s = ts.get(t)
        T["possession"] = s["possession_pct"] if s else None
        T["pass_acc"] = s["pass_accuracy_pct"] if s else None
        T["tackles"] = s["tackles"] if s else None
        T["reds"] = reds[t]
    x = {}
    for f in FEATURES:
        if H[f] is None or A[f] is None:
            return None
        x[f] = float(H[f]) - float(A[f])
    return {"match_id": m["match_id"], "season": m["season"], "x": x,
            "gd": m["home_goals_ft"] - m["away_goals_ft"], "home": H, "away": A}


def load_rows(conn):
    rows = []
    for m in conn.execute("""SELECT * FROM matches WHERE status='finished' AND home_goals_ft IS NOT NULL
                             ORDER BY date_utc"""):
        r = match_row(conn, m)
        if r:
            rows.append(r)
    return rows


class Explainer:
    """Ridge on standardised gaps. Linear, so each feature's SHAP value is exact."""

    def __init__(self, rows):
        X = np.array([[r["x"][f] for f in FEATURES] for r in rows])
        y = np.array([r["gd"] for r in rows], dtype=float)
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-9
        Z = (X - self.mu) / self.sd
        k = Z.shape[1]
        # intercept unpenalised: it carries home advantage
        A = np.hstack([np.ones((len(Z), 1)), Z])
        P = np.eye(k + 1) * RIDGE
        P[0, 0] = 0
        w = np.linalg.solve(A.T @ A + P, A.T @ y)
        self.b0, self.w = w[0], w[1:]
        self.n = len(rows)
        self.seasons = sorted({r["season"] for r in rows})

    def predict(self, x):
        z = (np.array([x[f] for f in FEATURES]) - self.mu) / self.sd
        return float(self.b0 + z @ self.w)

    def contributions(self, x):
        """Goals of margin (home minus away) each factor accounts for, relative to an average match."""
        z = (np.array([x[f] for f in FEATURES]) - self.mu) / self.sd
        phi = z * self.w
        out = {f: 0.0 for f in FACTORS}
        for f, v in zip(FEATURES, phi):
            out[FEATURES[f]] += float(v)
        return out, float(self.b0)

    def weights(self):
        """Goal-difference change per one-standard-deviation gap, by feature."""
        return {f: round(float(w), 3) for f, w in zip(FEATURES, self.w)}


def _sign(v):
    """Predicted result: within half a goal counts as a draw."""
    return np.sign(np.where(np.abs(v) < 0.5, 0, v))


def _metrics(model, rows):
    pred = np.array([model.predict(r["x"]) for r in rows])
    y = np.array([r["gd"] for r in rows], dtype=float)
    r2 = 1 - ((y - pred) ** 2).sum() / ((y - y.mean()) ** 2).sum()
    return {"n": len(rows), "r2": float(r2), "mae": float(np.abs(y - pred).mean()),
            "result_acc": float((_sign(pred) == np.sign(y)).mean())}


def _gbm_check(rows):
    """Out-of-sample R^2 for gradient boosting on the same splits: does a non-linear model earn its opacity?"""
    try:
        from sklearn.ensemble import HistGradientBoostingRegressor
    except ImportError:
        return None
    F = list(FEATURES)
    seasons = sorted({r["season"] for r in rows})
    y, p = [], []
    for s in seasons[1:]:
        tr = [r for r in rows if r["season"] < s]
        te = [r for r in rows if r["season"] == s]
        g = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_depth=3, random_state=0)
        g.fit([[r["x"][f] for f in F] for r in tr], [r["gd"] for r in tr])
        y += [r["gd"] for r in te]
        p += list(g.predict([[r["x"][f] for f in F] for r in te]))
    y, p = np.array(y, dtype=float), np.array(p)
    return {"r2": float(1 - ((y - p) ** 2).sum() / ((y - y.mean()) ** 2).sum()),
            "result_acc": float((_sign(p) == np.sign(y)).mean())}


def validate(rows):
    """Season-by-season: train on every earlier season, test on the next. Returns per-season and pooled metrics."""
    seasons = sorted({r["season"] for r in rows})
    out, pooled_pred, pooled_xg, pooled_y = [], [], [], []
    for i, s in enumerate(seasons[1:], 1):
        train = [r for r in rows if r["season"] in seasons[:i]]
        test = [r for r in rows if r["season"] == s]
        if len(test) < 30:
            continue
        m = Explainer(train)
        # xG-only baseline fitted on the same training seasons
        xtr = np.array([r["x"]["xg_open"] + r["x"]["xg_sp"] for r in train])
        ytr = np.array([r["gd"] for r in train], dtype=float)
        bslope, bint = np.polyfit(xtr, ytr, 1)
        for r in test:
            pooled_pred.append(m.predict(r["x"]))
            pooled_xg.append(bint + bslope * (r["x"]["xg_open"] + r["x"]["xg_sp"]))
            pooled_y.append(r["gd"])
        out.append({"season": s, **_metrics(m, test)})
    y, p, b = map(np.array, (pooled_y, pooled_pred, pooled_xg))
    tss = ((y - y.mean()) ** 2).sum()
    sign = _sign
    pooled = {"n": len(y),
              "r2": float(1 - ((y - p) ** 2).sum() / tss), "r2_xg_only": float(1 - ((y - b) ** 2).sum() / tss),
              "result_acc": float((sign(p) == np.sign(y)).mean()), "result_acc_xg_only": float((sign(b) == np.sign(y)).mean())}
    return out, pooled


class SeasonExplainers:
    """One model per season, each fitted only on the seasons before it."""

    def __init__(self, conn, rows=None):
        self.rows = rows if rows is not None else load_rows(conn)
        self.by_id = {r["match_id"]: r for r in self.rows}
        self._models = {}

    def model_for(self, season):
        if season not in self._models:
            train = [r for r in self.rows if r["season"] < season]
            self._models[season] = Explainer(train) if len(train) >= 300 else None
        return self._models[season]


# ------------------------------------------------------------------ readable output

def _say(factor, team, other, row, home_side):
    """One sentence per factor, from the named side's point of view."""
    T, O = (row["home"], row["away"]) if home_side else (row["away"], row["home"])
    if factor == "Chance quality":
        return f"better chances: {T['xg_open']:.1f} open-play xG to {O['xg_open']:.1f}, {T['big']} clear {'chance' if T['big'] == 1 else 'chances'} (xG 0.3 or more) to {O['big']}"
    if factor == "Set pieces":
        return f"set pieces: {T['xg_sp']:.1f} xG from dead balls to {O['xg_sp']:.1f}"
    if factor == "Finishing":
        return f"shot placement: where their shots on target went was worth {T['finishing']:+.1f} xG over the chances themselves, {O['finishing']:+.1f} for {other}"
    if factor == "Territory":
        return f"territory: {T['box_touches']:.0f} touches in the opposition box to {O['box_touches']:.0f}"
    if factor == "Progression":
        return f"moving the ball forward: {T['final_third']:.0f} passes into the final third to {O['final_third']:.0f}"
    if factor == "Possession":
        return f"possession {T['possession']:.0f}% to {O['possession']:.0f}%"
    if factor == "Ball-winning":
        return f"winning the ball: {T['recoveries']:.0f} recoveries and {T['duels']:.0f} duels won to {O['recoveries']:.0f} and {O['duels']:.0f}"
    if factor == "Discipline":
        return f"red cards: {T['reds']} to {O['reds']}" if T['reds'] != O['reds'] else "no red-card gap"
    return factor


def explain_match(se, conn, m, names, d=None):
    """The learned breakdown for one played match, or None without a model or data."""
    model = se.model_for(m["season"])
    if model is None:
        return None
    row = se.by_id.get(m["match_id"]) or match_row(conn, m, d)
    if row is None:
        return None
    contrib, base = model.contributions(row["x"])
    h, a = m["home_team_id"], m["away_team_id"]
    bars = []
    for f, v in sorted(contrib.items(), key=lambda kv: -abs(kv[1])):
        if abs(v) < 0.1:            # under a tenth of a goal isn't worth a line
            continue
        home_side = v > 0
        team, other = (h, a) if home_side else (a, h)
        text = _say(f, names[team], names[other], row, home_side)
        # possession and similar can run against the side that has more of it (game state)
        if f in ("Possession", "Progression", "Territory") and \
                ((row["x"][{"Possession": "possession", "Progression": "final_third",
                            "Territory": "box_touches"}[f]] > 0) != home_side):
            text += " (having less of it tends to go with winning, as sides that lead sit deeper)"
        bars.append({"factor": f, "team_id": team, "goals": round(abs(v), 2), "text": text})
    return {
        "bars": bars,
        "home_edge": round(base, 2),
        "expected_gd": round(model.predict(row["x"]), 2),
        "actual_gd": row["gd"],
        "trained_on": f"{model.n} matches, {model.seasons[0]} to {model.seasons[-1]}",
    }


def report(conn=None):
    """Validation numbers and weights for the model section of the site."""
    conn = conn or sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = load_rows(conn)
    per, pooled = validate(rows)
    full = Explainer(rows)
    by_factor = {f: 0.0 for f in FACTORS}
    for f, w in full.weights().items():
        by_factor[FEATURES[f]] += abs(w)
    total = sum(by_factor.values())
    return {"per_season": per, "pooled": pooled, "rows": len(rows), "gbm": _gbm_check(rows),
            "weights": full.weights(),
            "importance": {f: round(v / total, 3) for f, v in sorted(by_factor.items(), key=lambda kv: -kv[1])}}


if __name__ == "__main__":
    import json
    r = report()
    print(json.dumps(r, indent=1))
