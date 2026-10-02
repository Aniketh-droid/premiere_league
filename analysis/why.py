"""Why a match went the way it did: goal build-ups, momentum turning points, the deciding
factors, and where the key players spent the game. Everything comes from the cached FotMob
match page (shots with location, situation, body part, xG and xGOT; per-minute momentum;
per-player stats incl. physical metrics; per-player touch maps). No API calls.

    goal_stories     how each goal was made, how good the chance and the finish were, and what led to it
    turning_points   when control of the game changed hands, and what triggered it
    deciding_factors the handful of differences that explain the result, strongest first
    touch_maps       heat grids and a one-line read for each side's key players
"""
import math
from statistics import mean

from ingest import sources

SITUATION = {"RegularPlay": "open play", "FastBreak": "a counter-attack", "SetPiece": "a set piece",
             "FromCorner": "a corner", "FreeKick": "a direct free kick", "Penalty": "a penalty",
             "ThrowInSetPiece": "a throw-in routine"}
BODY = {"LeftFoot": "left foot", "RightFoot": "right foot", "Header": "header", "OtherBodyParts": "body"}
SET_PIECES = {"SetPiece", "FromCorner", "FreeKick", "ThrowInSetPiece"}


def _t(minute, added=None):
    return (minute or 0) + ((added or 0) if (minute or 0) in (45, 90) else 0)


def _placement(y, z):
    if y is None or z is None:
        return None
    # facing the goal: y runs from the left post (~30.7) to the right post (~37.3) in FotMob's frame
    side = "left" if y < 33.0 else "right" if y > 35.7 else "centre"
    height = "low" if z < 0.5 else "high" if z > 1.3 else "mid-height"
    if side == "centre":
        return {"low": "low through the middle", "mid-height": "straight down the middle", "high": "high into the middle of the net"}[height]
    return {"low": f"low into the {side} corner", "mid-height": f"into the {side} side of the net", "high": f"into the top {side} corner"}[height]


def _momentum_before(mom, t, team_is_home, window=6):
    vals = [v for m, v in mom if t - window <= m < t]
    if not vals:
        return None
    v = mean(vals) * (1 if team_is_home else -1)
    return v


def goal_stories(d, match, subs, names):
    """One story per goal, in order."""
    c = d["content"]
    home, away = match["home_team_id"], match["away_team_id"]
    shots = [s for s in (c.get("shotmap") or {}).get("shots") or []]
    events = [e for e in (c.get("matchFacts") or {}).get("events", {}).get("events") or [] if e["type"] == "Goal"]
    mom = [(p["minute"], p["value"]) for p in ((c.get("momentum") or {}).get("main") or {}).get("data") or []]
    out, score = [], [0, 0]
    for e in events:
        if e.get("isPenaltyShootoutEvent"):
            continue
        new = e.get("newScore") or score
        team = home if new[0] > score[0] else away
        before = list(score)
        score = list(new)
        pid, minute = e.get("playerId"), e.get("time")
        shot = next((s for s in shots if s.get("eventType") == "Goal" and s.get("playerId") == pid
                     and abs((s.get("min") or 0) - (minute or 0)) <= 1), None)
        own = bool(e.get("ownGoal"))
        name = (e.get("player") or {}).get("name") or "?"
        label = f"{minute}'" + (f"+{e['overloadTime']}" if e.get("overloadTime") else "")
        story = {"label": label, "t": _t(minute, e.get("overloadTime")), "team_id": team, "player": name,
                 "score": f"{score[0]}-{score[1]}", "own_goal": own}
        bits = []
        if own:
            bits.append(f"An own goal by {name}.")
        elif shot:
            sit = SITUATION.get(shot.get("situation"), "open play")
            body = BODY.get(shot.get("shotType"), "shot")
            dist = math.hypot(105 - shot["x"], 34 - shot["y"]) if shot.get("x") is not None else None
            xg, xgot = shot.get("expectedGoals"), shot.get("expectedGoalsOnTarget")
            story.update({"situation": sit, "body": body, "xg": xg, "xgot": xgot, "distance": round(dist) if dist else None,
                          "gy": shot.get("goalCrossedY"), "gz": shot.get("goalCrossedZ"),
                          "sx": shot.get("x"), "sy": shot.get("y")})
            where = f"from {round(dist)} m" if dist else ""
            place = _placement(shot.get("goalCrossedY"), shot.get("goalCrossedZ"))
            lead = f"From {sit}: {name}'s {body} {where}".strip()
            bits.append(lead + (f", {place}." if place else "."))
            if xg is not None:
                odds = f"about {round(xg * 100)}%" if xg >= 0.05 else "under 5%"
                kind = ("a chance you expect to be scored" if xg >= 0.5 else "a good chance" if xg >= 0.2
                        else "a half-chance" if xg >= 0.08 else "a long shot")
                bits.append(f"It was {kind}: {odds} of such shots go in (xG {xg:.2f}).")
                if xgot is not None:
                    add = xgot - xg
                    if add >= 0.3:
                        bits.append(f"The finish made it: the placement lifted it to {xgot:.2f} xG on target, a shot keepers rarely stop.")
                    elif add <= -0.2 and xg >= 0.2:
                        bits.append(f"A saveable finish (xGOT {xgot:.2f}); the keeper will feel he should have done better.")
        if e.get("assistInput") and not own:
            bits.append(f"Set up by {e['assistInput']}.")
        # what led to it: a substitute's impact, a spell of pressure, the game state
        scorer_sub = next((s for s in subs if s["player_in_id"] == pid and s["team_id"] == team), None)
        if scorer_sub:
            bits.append(f"{name.split(' ')[-1]} had come off the bench at {scorer_sub['minute']}', {max(0, minute - scorer_sub['minute'])} minutes earlier.")
        m = _momentum_before(mom, story["t"], team == home) if mom else None
        if m is not None:
            if m >= 25:
                bits.append("It came at the end of a spell of sustained pressure.")
            elif m <= -25:
                bits.append("It came against the run of play: the opponents had been on top.")
        us, them = (before[0], before[1]) if team == home else (before[1], before[0])
        if us < them:
            bits.append("It pulled them back into the game.")
        elif us == them:
            bits.append("It broke the deadlock." if us == 0 else "It put them ahead.")
        story["text"] = " ".join(bits)
        out.append(story)
    return out


def turning_points(d, match, goals, cards, subs, names, codes):
    """Moments when control of the game changed hands (FotMob momentum, 5-minute smoothing)."""
    mom = [(p["minute"], p["value"]) for p in (((d["content"].get("momentum") or {}).get("main") or {}).get("data") or [])]
    if len(mom) < 20:
        return []
    home, away = match["home_team_id"], match["away_team_id"]
    sm = []
    for i, (m, _) in enumerate(mom):
        window = [v for mm, v in mom[max(0, i - 4):i + 1]]
        sm.append((m, mean(window)))
    # dominant side per minute: +1 home, -1 away, 0 even
    side = [(m, 1 if v >= 20 else -1 if v <= -20 else 0) for m, v in sm]
    spells, cur, start = [], None, None
    for m, s in side:
        if s != cur:
            if cur and start is not None and m - start >= 5:
                spells.append((start, m - 1, cur))
            cur, start = s, m
    if cur and start is not None and side[-1][0] - start >= 5:
        spells.append((start, side[-1][0], cur))
    events = ([(g["t"], "goal", g) for g in goals] + [(c["t"], "red card", c) for c in cards if c["card_type"] != "yellow"]
              + [(s["t"], "substitution", s) for s in subs])
    out = []
    for i, (a, b, s) in enumerate(spells):
        if i and spells[i - 1][2] == s:
            continue
        team = home if s > 0 else away
        trig = [e for e in events if a - 6 <= e[0] <= a + 1]
        trig.sort(key=lambda e: (e[1] != "goal", e[1] != "red card", abs(e[0] - a)))
        if a in range(44, 50) and not trig:
            why = "straight after half-time: the interval changed something"
        elif trig:
            t, kind, e = trig[0]
            if kind == "goal":
                who = codes.get(e["team_id"], "")
                why = (f"after {who}'s goal at {e['label']}" if e["team_id"] == team else f"after conceding at {e['label']}, a response")
            elif kind == "red card":
                why = f"after {codes.get(e['team_id'], '')} lost a player at {e['label']}"
            else:
                inn = names.get(e["player_in_id"], "a substitute")
                why = (f"after {codes.get(e['team_id'], '')} brought on {inn} at {e['label']}")
        else:
            why = "with no single trigger: a gradual shift"
        out.append({"from": a, "to": b, "team_id": team, "text": f"{a}'–{b}': {codes.get(team, '')} took control, {why}."})
    return out[:6]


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


def _km(total):
    """FotMob reports distance per player in metres; a team's total runs to ~110,000."""
    return None if total is None else total / 1000 if total > 1000 else total


def deciding_factors(d, match, names):
    """The differences that explain the result, strongest first, each a sentence."""
    home, away = match["home_team_id"], match["away_team_id"]
    hg, ag = match["home_goals_ft"], match["away_goals_ft"]
    shots = (d["content"].get("shotmap") or {}).get("shots") or []
    teams = {home: {}, away: {}}
    for t in teams:
        mine = [s for s in shots if s.get("teamId") == t and not s.get("isOwnGoal")]
        teams[t] = {
            "xg": sum(s.get("expectedGoals") or 0 for s in mine),
            "sp_xg": sum(s.get("expectedGoals") or 0 for s in mine if s.get("situation") in SET_PIECES),
            "big": sum(1 for s in mine if (s.get("expectedGoals") or 0) >= 0.3),
            "xgot": sum(s.get("expectedGoalsOnTarget") or 0 for s in mine),
            "box_touches": _sum_stat(d, t, "Touches in opposition box"),
            "final_third": _sum_stat(d, t, "Passes into final third"),
            "line_breaking": _sum_stat(d, t, "Line breaking passes"),
            "distance": _km(_sum_stat(d, t, "Distance covered")),
            "sprints": _sum_stat(d, t, "Number of sprints"),
            "recoveries": _sum_stat(d, t, "Recoveries"),
            "duels": _sum_stat(d, t, "Duels won"),
        }
    goals = {home: hg, away: ag}
    winner = home if hg > ag else away if ag > hg else None
    loser = (away if winner == home else home) if winner else None
    n = names
    out = []

    def add(weight, text):
        out.append((weight, text))

    H, A = teams[home], teams[away]
    # chance quality
    if max(H["big"], A["big"]) >= 2 and H["big"] != A["big"]:
        more = home if H["big"] > A["big"] else away
        add(abs(H["big"] - A["big"]) * 0.6, f"{n[more]} made more clear chances ({max(H['big'], A['big'])} to {min(H['big'], A['big'])} shots worth 0.3 xG or more).")
    # finishing and goalkeeping
    for t, o in ((home, away), (away, home)):
        fin = goals[t] - teams[t]["xg"]
        if fin >= 1.0:
            add(fin, f"{n[t]}'s finishing outran their chances: {goals[t]} goals from {teams[t]['xg']:.1f} xG.")
        elif fin <= -1.0:
            add(-fin, f"{n[t]} wasted what they made: {goals[t]} from {teams[t]['xg']:.1f} xG.")
        kept = teams[o]["xgot"] - goals[o]           # t's keeper faced o's on-target quality
        if kept >= 1.0:
            add(kept * 0.9, f"{n[t]}'s goalkeeper saved them roughly {kept:.1f} goals: {teams[o]['xgot']:.1f} xG on target faced, {goals[o]} conceded.")
    # set pieces
    for t in (home, away):
        tt = teams[t]
        if tt["xg"] >= 0.6 and tt["sp_xg"] / tt["xg"] >= 0.45:
            add(0.8, f"{n[t]} lived off set pieces: {tt['sp_xg']:.1f} of their {tt['xg']:.1f} xG came from dead balls.")
    # territory and progression
    for key, label, unit, w in (("box_touches", "touches in the opposition box", "", 0.02),
                                ("line_breaking", "line-breaking passes", "", 0.02),
                                ("final_third", "passes into the final third", "", 0.015)):
        a, b = H[key], A[key]
        if a is not None and b is not None and max(a, b) >= 10 and abs(a - b) / max(a, b) >= 0.35:
            more = home if a > b else away
            add(abs(a - b) * w, f"{n[more]} dominated the {label}: {round(max(a, b))} to {round(min(a, b))}.")
    # physical output
    if H["distance"] and A["distance"]:
        diff = H["distance"] - A["distance"]
        if abs(diff) >= 3:
            more = home if diff > 0 else away
            add(abs(diff) * 0.15, f"{n[more]} out-ran their opponents by {abs(diff):.1f} km.")
    if H["sprints"] and A["sprints"] and abs(H["sprints"] - A["sprints"]) >= 25:
        more = home if H["sprints"] > A["sprints"] else away
        add(0.5, f"{n[more]} made {round(abs(H['sprints'] - A['sprints']))} more sprints.")
    if H["recoveries"] and A["recoveries"] and abs(H["recoveries"] - A["recoveries"]) >= 12:
        more = home if H["recoveries"] > A["recoveries"] else away
        add(0.4, f"{n[more]} won the ball back more ({round(max(H['recoveries'], A['recoveries']))} recoveries to {round(min(H['recoveries'], A['recoveries']))}).")
    out.sort(key=lambda x: -x[0])
    verdict = None
    xg_lead = home if H["xg"] > A["xg"] + 0.4 else away if A["xg"] > H["xg"] + 0.4 else None
    if winner and xg_lead == winner:
        verdict = f"{n[winner]} deserved it: they made the better chances and took them."
    elif winner and xg_lead == loser:
        verdict = f"{n[winner]} won against the run of the chances: {n[loser]} created more but couldn't turn it into goals."
    elif winner:
        verdict = f"A tight game on chances, settled by {n[winner]}'s moments."
    elif xg_lead:
        verdict = f"A draw {n[xg_lead]} will feel they should have won on the chances."
    else:
        verdict = "An even game on chances, and an even result."
    return {"verdict": verdict, "factors": [t for _, t in out[:5]], "numbers": {str(k): v for k, v in teams.items()}}


def touch_maps(match_id, match, players, ratings, lineup_team, cols=21, rows=14):
    """Heat grids for up to three key players per side: the best rated plus anyone who scored or assisted."""
    hm = sources.heatmap(match_id)
    if not hm:
        return None
    home, away = match["home_team_id"], match["away_team_id"]
    out = {}
    for team in (home, away):
        mine = [p for p in players if p["team_id"] == team and p["player_id"] in hm and len(hm[p["player_id"]]) >= 15]
        mine.sort(key=lambda p: (-(p.get("goals") or 0) - (p.get("assists") or 0), -(p.get("rating") or 0)))
        picks = mine[:3]
        maps = []
        for p in picks:
            pts = hm[p["player_id"]]
            grid = [[0] * cols for _ in range(rows)]
            for x, y in pts:
                grid[min(rows - 1, int(y / 68 * rows))][min(cols - 1, int(x / 105 * cols))] += 1
            ax, ay = mean(x for x, _ in pts), mean(y for _, y in pts)
            final_third = sum(1 for x, _ in pts if x > 70) / len(pts)
            box = sum(1 for x, y in pts if x > 88.5 and 13.85 < y < 54.15) / len(pts)
            lane = "the left" if ay < 24 else "the right" if ay > 44 else "the middle"
            depth = "high up the pitch" if ax > 62 else "deep" if ax < 40 else "in midfield"
            read = f"{len(pts)} touches, mostly {depth} and down {lane}; {round(final_third * 100)}% in the final third"
            if box >= 0.08:
                read += f", {round(box * 100)}% in the opposition box"
            maps.append({"player_id": p["player_id"], "name": p["name"], "pos": p.get("pos"), "rating": p.get("rating"),
                         "grid": grid, "touches": len(pts), "read": read + "."})
        out[str(team)] = maps
    return out
