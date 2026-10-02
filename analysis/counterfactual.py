"""The counterfactual: what if a manager had started someone else?

For a played match, the production ensemble (club model + player model, fitted on
everything before kick-off) prices the match with the XIs that actually started. Swapping
one starter for a bench player in the same position group and re-pricing gives the
starting-XI effect the player model estimates for that choice.

Honest limits, shown with the result: the player model carries 30% of the forecast, so
single swaps move probabilities by a few points at most; a player the model has no minutes
for is treated as league-average; and it prices the XI, not what the substitute would have
done on the day.
"""
import numpy as np

POS_GROUP = {"Keeper": "GK", "Defender": "DEF", "Midfielder": "MID", "Attacker": "FWD"}


def _probs(m):
    return [round(float(np.tril(m, -1).sum()), 3), round(float(np.trace(m)), 3), round(float(np.triu(m, 1).sum()), 3)]


def counterfactual(conn, ens, match, names):
    """Every same-position one-for-one swap of a starter for a named substitute, priced before kick-off."""
    if ens is None:
        return None
    mid, home, away = match["match_id"], match["home_team_id"], match["away_team_id"]
    rows = conn.execute("""SELECT l.team_id, l.player_id, l.starter, p.position FROM match_lineups l
                           LEFT JOIN players p USING (player_id) WHERE l.match_id = ?""", (mid,)).fetchall()
    xi = {home: [r[1] for r in rows if r[0] == home and r[2]], away: [r[1] for r in rows if r[0] == away and r[2]]}
    if len(xi[home]) != 11 or len(xi[away]) != 11:
        return None
    pos = {r[1]: POS_GROUP.get(r[3] or "", "?") for r in rows}
    lm = ens.lm

    def rating(p):
        if p not in lm.index:
            return None
        i = lm.index[p]
        return {"att": round(float(lm.att[i]), 3), "def": round(float(lm.dfn[i]), 3)}

    base = _probs(ens.score_matrix(home, away, xi[home], xi[away]))
    teams = {}
    for t, side in ((home, 0), (away, 2)):
        bench = [r[1] for r in rows if r[0] == t and not r[2]]
        person = lambda p: {"id": p, "name": names.get(p, "?"), "pos": pos.get(p, "?"), "rating": rating(p)}
        swaps = {}
        for s in xi[t]:
            for b in bench:
                if pos.get(s) != pos.get(b) or pos.get(s) == "?":
                    continue
                new = [b if p == s else p for p in xi[t]]
                hx, ax = (new, xi[away]) if t == home else (xi[home], new)
                swaps[f"{s}-{b}"] = _probs(ens.score_matrix(home, away, hx, ax))
        ranked = sorted(swaps.items(), key=lambda kv: -(kv[1][side] - base[side]))
        teams[str(t)] = {
            "starters": [person(p) for p in xi[t]], "bench": [person(p) for p in bench], "swaps": swaps,
            "best": [{"swap": k, "gain": round(v[side] - base[side], 3)} for k, v in ranked[:3] if v[side] > base[side]],
            "worst": [{"swap": k, "gain": round(v[side] - base[side], 3)} for k, v in ranked[::-1][:3] if v[side] < base[side]],
        }
    return {"base": base, "teams": teams, "weight": ens.weight}
