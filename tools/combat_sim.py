"""Reference combat simulator (Python) for balance work before the JS engine exists.

Implements GDD §9-§10 exactly: AoE-style armour/bonus hits, charge (weakened by the share of spears), ranged phase,
melee phase, siege phase, terrain class multipliers, defender bonus, forts, commanders, retreat at 30% HP.
Unit counts are continuous (a company at 40% HP deals 40% damage), which is what the engine should do too.

Usage (repo root):
  python3 tools/combat_sim.py            run every target in engine/data/balance_targets.json and print a report
  python3 tools/combat_sim.py --json     same, machine-readable (used by build_docs.py)
The M2 JS simulator must reproduce these numbers (a comparison test).
"""
import json, math, os, random, statistics, sys, copy

HERE = os.path.dirname(os.path.abspath(__file__))
D = lambda *p: os.path.join(HERE, "..", *p)
load = lambda p: json.load(open(p, encoding="utf-8"))
U = load(D("engine", "data", "units.json"))
T = load(D("engine", "data", "terrain.json"))
TG = load(D("engine", "data", "balance_targets.json"))
ECON = load(D("engine", "data", "economy.json"))
VAL = {k: v for k, v in ECON["resourceValue"].items() if k != "notes"}
C = U["combat"]
CORE_FIELD = TG["coreField"]


def unit(uid, units=None):
    """Resolved unit definition (core or unique) with value."""
    units = units or U
    if uid in units["units"]:
        u = copy.deepcopy(units["units"][uid])
    else:
        spec = units["uniqueUnits"][uid]
        base = spec.get("replaces") or spec.get("base")
        u = copy.deepcopy(units["units"][base])
        for k, v in spec.get("delta", {}).items():  # relative to the base unit, so uniques follow rebalancing
            if k == "bonus":
                for tag, dv in v.items(): u["bonus"][tag] = u["bonus"].get(tag, 0) + dv
            else:
                u[k] = u.get(k, 0) + v
        for k, v in spec.get("set", {}).items():
            u[k] = copy.deepcopy(v)
        u["name"] = uid.replace("_", " ").title()
        mult = spec.get("costMultiplier", 1.0)
        if "cost" in u:
            u["cost"] = {k: round(v * mult) for k, v in u["cost"].items()}
        if "balanceValue" in spec:
            u["balanceValue"] = spec["balanceValue"]
        elif "balanceValue" in u:
            u["balanceValue"] = round(u["balanceValue"] * mult)
    u["id"] = uid
    u.setdefault("bonus", {})
    u["value"] = u.get("balanceValue") or (sum(VAL[k] * v for k, v in u["cost"].items()) + VAL["manpower"] * u.get("manpower", 0))
    return u


def unit_class(u):
    if u.get("terrainClass"): return u["terrainClass"]
    tags = set(u["tags"])
    for rule in T["unitClasses"]["order"]:
        if set(rule["if"]) <= tags:
            return rule["class"]


def _army(shares, budget, units=None):
    out = {}
    for uid, sh in shares.items():
        u = unit(uid, units)
        out[uid] = {"u": u, "count": budget * sh / u["value"], "start": budget * sh / u["value"]}
    return out


def _share_tag(army, tag):
    tot = sum(x["count"] for x in army.values())
    return sum(x["count"] for x in army.values() if tag in x["u"]["tags"]) / tot if tot else 0


TRAITS = load(D("engine", "data", "traits.json"))["traits"]


def trait_effects(traits):
    """The effects of a commander's traits added up (mirrors engine/characters.js traitEffects)."""
    out = {}
    for t in traits:
        for k, v in TRAITS[t]["effects"].items(): out[k] = out.get(k, 0) + v
    return out


def _trait_damage(u, phase, fx, own_land):
    """Extra damage share of a unit from its commander's traits (mirrors engine/combat.js traitDamage)."""
    return (fx.get("damagePct", 0) + (fx.get("ownLandDamagePct", 0) if own_land else 0) + (fx.get("meleeDamagePct", 0) if phase == "melee" else 0)
            + (fx.get("cavalryDamagePct", 0) if "Cav" in u["tags"] else 0) + (fx.get("levyDamagePct", 0) if "Levy" in u["tags"] else 0))


def _hits(att, deff, phase, rnd, terrain, mult, def_armor_add, fx={}, own_land=False, in_border_fort=False, ranks={}, theirs={}):
    """Damage from side att to each unit type of side deff in one phase. Returns {uid: damage}.
    in_border_fort: side deff holds one (some units are better armoured there, D-232).
    ranks, theirs: {uid: average rank} of both sides, from experience (D-302)."""
    X = C["experience"]
    tot_def = sum(x["count"] for x in deff.values())
    if tot_def <= 0: return {}
    # Screening: in melee, ranged units and engines stand behind a melee line and are hit less often.
    scr = SCREEN[0]
    melee_share = sum(x["count"] for x in deff.values() if not ({"Ranged", "Siege"} & set(x["u"]["tags"]))) / tot_def
    def weight(x):
        if phase == "melee" and melee_share >= scr["minMeleeShare"] and ({"Ranged", "Siege"} & set(x["u"]["tags"])):
            return x["count"] * scr["weight"]
        return x["count"]
    tot_w = sum(weight(x) for x in deff.values())
    # Spearmen take a part off the charge: the bigger their share, the more; at spearChargeStopShare all of it.
    charge = max(0.0, 1 - _share_tag(deff, "Spear") / C["spearChargeStopShare"]) if rnd == 1 else 0.0
    out = {k: 0.0 for k in deff}
    for a in att.values():
        u, n = a["u"], a["count"]
        if n <= 0: continue
        cls = unit_class(u)
        if phase == "ranged":
            if "Ranged" not in u["tags"] and not (rnd == 1 and u.get("javelinRound1Pierce")): continue
            if "Siege" in u["tags"]: continue
            atk = u.get("pierce", 0) if "Ranged" in u["tags"] else u["javelinRound1Pierce"]
            if atk <= 0: continue
            armor_key = "pierceArmor"
        elif phase == "melee":
            if "Siege" in u["tags"] or u.get("melee", 0) <= 0: continue
            atk = u["melee"] + (u.get("charge", 0) * T["charge"][terrain] * charge)
            armor_key = "meleeArmor"
        else:  # siege phase vs units (no fort)
            if "Siege" not in u["tags"]: continue
            atk = u.get("pierce", 0) if "Ranged" in u["tags"] else u.get("melee", 0)
            armor_key = "pierceArmor" if "Ranged" in u["tags"] else "meleeArmor"
            if atk <= 0: continue
        tmult = T["combat"][cls][terrain] * u.get("terrainDamage", {}).get(terrain, 1.0)
        boost = (1 + _trait_damage(u, phase, fx, own_land)) * (1 + X["damagePctPerRank"] * ranks.get(u["id"], 0))
        for k, d in deff.items():
            if d["count"] <= 0: continue
            t = d["u"]
            armor = t[armor_key] + def_armor_add + (t.get("borderFortArmorBonus", 0) if in_border_fort else 0)
            hit = max(U["combat"]["minHit"], atk - armor) + sum(v for tag, v in u["bonus"].items() if tag in t["tags"])
            out[k] += (n * hit * (weight(d) / tot_w) * tmult * mult * boost) / (1 + X["defencePctPerRank"] * theirs.get(k, 0))
    return out


def _apply(side, dmg, divisor):
    for k, v in dmg.items():
        x = side[k]
        hp_total = max(0.0, x["count"] * x["u"]["hp"] - v / divisor)
        x["count"] = hp_total / x["u"]["hp"]


def _hp(side): return sum(x["count"] * x["u"]["hp"] for x in side.values())
def _retreat_share(side, hp0, at):
    """HP share below which a side retreats, lowered by units that hold out longer (mirrors engine/combat.js retreatShare)."""
    less = 0.0
    for x in side.values():
        if "retreatShareMultiplier" in x["u"] and hp0 > 0: less += (x["start"] * x["u"]["hp"] / hp0) * (1 - x["u"]["retreatShareMultiplier"])
    return at * (1 - less)


def _lost_value(side): return sum((x["start"] - x["count"]) * x["u"]["value"] for x in side.values())


SCREEN = [U["combat"].get("screen", {"weight": 1.0, "minMeleeShare": 1.1})]


def battle(a_shares, b_shares, terrain="plains", fort=0, martial=(5, 5), seed=None, budget=None, units=None, max_rounds=60, traits=((), ()), border_fort=0, ranks=({}, {})):
    """A attacks, B defends on its own land; traits: each commander's; border_fort: level of the one B holds; ranks: {uid: rank} of both. Returns dict(eff, rounds, lostA, lostB)."""
    units = units or U
    cs = units["combat"]
    SCREEN[0] = cs.get("screen", {"weight": 1.0, "minMeleeShare": 1.1})
    budget = budget or TG["budget"]
    A, B = _army(a_shares, budget, units), _army(b_shares, budget, units)
    hpA0, hpB0 = _hp(A), _hp(B)
    rng = random.Random(seed) if seed is not None else None
    r = lambda: rng.uniform(*cs["randomRange"]) if rng else 1.0
    cm = lambda m: 1 + cs["martialPctPerPointFromFive"] * (m - 5)
    fxA, fxB = trait_effects(traits[0]), trait_effects(traits[1])
    morale = lambda fx: 1 + fx.get("armyMoraleAdd", 0) / 100
    fortdef = 1.0
    fort_armor = 0
    if fort:
        lv = next(l for l in load(D("engine", "data", "buildings.json"))["fortifications"]["levels"] if l["level"] == fort)
        fortdef = 1 + lv["defenderBonus"]; fort_armor = cs["fort"]["defenderArmorPerLevel"] * fort
    wall = cs.get("fortWallMultiplier2", 1.0) ** (fort / 2) if fort else 1.0  # attackers fighting over intact walls
    def_div = T["defenderBonus"][terrain] * fortdef
    border = load(D("engine", "data", "buildings.json"))["borderForts"]["levels"][border_fort - 1]["defenderBonus"] if border_fort else 0
    rounds = 0
    for rnd in range(1, max_rounds + 1):
        rounds = rnd
        for phase in ("ranged", "melee", "siege"):
            mA = cs["combatScale"] * cm(martial[0]) * r() * wall * morale(fxA) * (1 + fxB.get("damageTakenPct", 0)) * (1 / (1 + border))
            mB = cs["combatScale"] * cm(martial[1]) * r() * morale(fxB) * (1 + fxA.get("damageTakenPct", 0))
            # Engines hit the walls, not the garrison behind them (GDD §10).
            dA = {} if phase == "siege" and fort else _hits(A, B, phase, rnd, terrain, mA, fort_armor, fxA, in_border_fort=bool(border), ranks=ranks[0], theirs=ranks[1])
            dB = _hits(B, A, phase, rnd, terrain, mB, 0, fxB, True, ranks=ranks[1], theirs=ranks[0])
            _apply(B, dA, def_div); _apply(A, dB, 1.0)
        if _hp(A) < _retreat_share(A, hpA0, fxA.get("retreatAtHpShare", cs["retreatAtHpShare"])) * hpA0 or _hp(B) < _retreat_share(B, hpB0, fxB.get("retreatAtHpShare", cs["retreatAtHpShare"])) * hpB0:
            break
    la, lb = _lost_value(A), _lost_value(B)
    return {"eff": lb / la if la > 0 else float("inf"), "rounds": rounds, "lostA": la, "lostB": lb}


def median_battle(a, b, seeds=None, **kw):
    seeds = TG["seeds"] if seeds is None else seeds
    if seeds == 0:
        return battle(a, b, **kw)
    rs = [battle(a, b, seed=s, **kw) for s in range(seeds)]
    return {"eff": statistics.median(x["eff"] for x in rs), "rounds": statistics.median(x["rounds"] for x in rs)}


def siege_hours(engine, count, fort_level, terrain="plains", units=None):
    units = units or U
    b = load(D("engine", "data", "buildings.json"))
    fc = units["combat"]["fort"]
    hp = fc["hpPerLevel"] * fort_level * T["forts"]["hpMultiplier"][terrain]
    armor = fc["armorPerLevel"] * fort_level
    u = unit(engine, units)
    if "Siege" in u["tags"]:
        atk = u.get("pierce", 0) if "Ranged" in u["tags"] else u.get("melee", 0)
        per = (max(units["combat"]["minHit"], atk - armor) + u["bonus"].get("Fort", 0))
        if "Ranged" not in u["tags"]: per *= T["forts"]["ramDamageMultiplier"][terrain]  # rams (melee siege), not trebuchets
    else:
        per = (max(units["combat"]["minHit"], u["melee"] - armor) + u["bonus"].get("Fort", 0)) * fc["nonSiegeDamageByLevel"][fort_level - 1]
    return hp / (per * count)


def run_all(units=None, seeds=None, skip=()):
    units = units or U
    res = []
    for m in TG["matchups"]:
        if m["a"] == "mixed":
            effs = {k: median_battle(TG["mixedArmy"], {k: 1}, seeds=seeds, units=units)["eff"] for k in CORE_FIELD}
            agg = statistics.median(effs.values())
            ok = m["min"] <= agg <= m["max"] and min(effs.values()) >= m["floor"]
            res.append({**m, "value": agg, "detail": effs, "ok": ok})
        else:
            r = median_battle(m["a"], m["b"], seeds=seeds, units=units)
            res.append({**m, "value": r["eff"], "ok": m["min"] <= r["eff"] <= m["max"] or (r["eff"] == float("inf") and m["max"] >= 999)})
    for t in TG["terrainTargets"]:
        r = median_battle(t["a"], t["b"], terrain=t["terrain"], seeds=seeds, units=units)
        ok = (r["eff"] >= t.get("min", -1)) and (r["eff"] <= t.get("max", 1e9))
        res.append({**t, "value": r["eff"], "ok": ok})
    for o in TG["otherTargets"]:
        if o["type"] == "overall_strength":
            core = o["units"]
            M = {(a, b): median_battle({a: 1}, {b: 1}, seeds=seeds, units=units)["eff"] for a in core for b in core}
            det = {a: math.exp(statistics.mean([math.log(M[(a, b)]) for b in core] + [-math.log(M[(b, a)]) for b in core])) for a in core}
            res.append({**o, "value": None, "detail": det, "matrix": {f"{a}|{b}": v for (a, b), v in M.items()},
                        "ok": all(o["min"] <= v <= o["max"] for v in det.values())})
            continue
        if o["type"] == "mirror_rounds":
            rr = {k: median_battle({k: 1}, {k: 1}, seeds=seeds, units=units)["rounds"] for k in o["units"]}
            med = statistics.median(rr.values())
            res.append({**o, "value": med, "detail": rr,
                        "ok": o["min"] <= med <= o["max"] and all(o.get("eachMin", o["min"]) <= v <= o.get("eachMax", o["max"]) for v in rr.values())})
        elif o["type"] == "fort_assault":
            r = median_battle(o["a"], o["b"], fort=o["fortLevel"], seeds=seeds, units=units)
            v = 1 / r["eff"]
            res.append({**o, "value": v, "ok": v >= o["min"]})
        elif o["type"] == "commander":
            r = median_battle(o["units"], o["units"], martial=(o["martialA"], o["martialB"]), seeds=seeds, units=units)
            res.append({**o, "value": r["eff"], "ok": o["min"] <= r["eff"] <= o["max"]})
        elif o["type"] == "trait":
            det = {}
            for t, spec in o["traits"].items():
                on_a = spec["side"] == "a"
                e = median_battle(spec["units"], spec["units"], traits=((t,), ()) if on_a else ((), (t,)), seeds=seeds, units=units)["eff"]
                det[t] = e if on_a else 1 / e
            res.append({**o, "value": statistics.median(det.values()), "detail": det, "ok": all(o["min"] <= v <= o["max"] for v in det.values())})
        elif o["type"] == "veteran":
            det = {k: median_battle(o["units"], o["units"], ranks=({u: r for u in o["units"]}, {}), seeds=seeds, units=units)["eff"] for k, r in o["ranks"].items()}
            res.append({**o, "value": statistics.median(det.values()), "detail": det, "ok": all(o["min"] <= v <= o["max"] for v in det.values())})
        elif o["type"] == "siege_time":
            h = siege_hours(o["engine"], o["count"], o["fortLevel"], units=units)
            res.append({**o, "value": h, "ok": o["minHours"] <= h <= o["maxHours"]})
        elif o["type"] == "siege_time_equal_cost":
            e, a = unit(o["engine"], units), unit(o["alt"], units)
            n = o["count"] * e["value"] / a["value"]
            h = siege_hours(o["alt"], n, o["fortLevel"], units=units)
            res.append({**o, "value": h, "ok": h >= o["minHours"]})
        elif o["type"] == "unique_vs_core" and o["id"] not in skip:
            det = {}
            for uid, spec in units["uniqueUnits"].items():
                base = spec.get("replaces") or spec.get("base")
                ratios = []
                for opp in CORE_FIELD:
                    e_u = median_battle({uid: 1}, {opp: 1}, seeds=seeds, units=units)["eff"]
                    e_b = median_battle({base: 1}, {opp: 1}, seeds=seeds, units=units)["eff"]
                    ratios.append(e_u / e_b)
                det[uid] = {"median": statistics.median(ratios), "max": max(ratios), "min": min(ratios)}
            ok = all(1 - o["tolerance"] <= d["median"] <= 1 + o["tolerance"] for d in det.values())
            res.append({**o, "value": None, "detail": det, "ok": ok})
    return res


SHIPS = load(D("engine", "data", "ships.json"))
FLEET_UNITS = {"units": SHIPS["ships"], "uniqueUnits": SHIPS["uniqueShips"], "combat": {**C, **SHIPS["combat"]}}
_WATERS = [w for w in SHIPS["waters"] if w != "notes"]
SEA_TERRAIN = {"combat": {c: {w: SHIPS["waters"][w][c] for w in _WATERS} for c in ("Light", "Oared", "Tall")},
               "defenderBonus": {w: 1.0 for w in _WATERS}, "charge": {w: 0.0 for w in _WATERS}}


def sea_battle(a, b, waters, seeds=None):
    """The same battle at sea (ships.json): waters in place of terrain (mirrors engine/ships.js seaRules)."""
    global T
    land, T = T, SEA_TERRAIN
    try:
        return median_battle(a, b, seeds=seeds, terrain=waters, units=FLEET_UNITS)
    finally:
        T = land


def run_sea(seeds=None):
    res = []
    eff = lambda a, b, w: sea_battle({a: 1}, {b: 1}, w, seeds)["eff"]
    for t in TG["seaTargets"]:
        w = t["waters"]
        if t["type"] == "matchup":
            v = sea_battle(t["a"], t["b"], w, seeds)["eff"]
            res.append({**t, "value": v, "ok": t["min"] <= v <= t["max"]})
        elif t["type"] == "overall":
            S = t["ships"]
            M = {(a, b): eff(a, b, w) for a in S for b in S}
            det = {a: math.exp(statistics.mean([math.log(M[(a, b)]) for b in S] + [-math.log(M[(b, a)]) for b in S])) for a in S}
            res.append({**t, "value": None, "detail": det, "ok": all(t["min"] <= v <= t["max"] for v in det.values()) and max(det, key=det.get) == t["best"]})
        elif t["type"] == "mirror_rounds":
            det = {a: sea_battle({a: 1}, {a: 1}, w, seeds)["rounds"] for a in t["ships"]}
            res.append({**t, "value": statistics.median(det.values()), "detail": det, "ok": all(t["min"] <= v <= t["max"] for v in det.values())})
        elif t["type"] == "unique":
            det = {}
            for uid, spec in SHIPS["uniqueShips"].items():
                det[uid] = statistics.median(eff(uid, o, w) / eff(spec["replaces"], o, w) for o in SHIPS["ships"])
            res.append({**t, "value": None, "detail": det, "ok": all(1 - t["tolerance"] <= v <= 1 + t["tolerance"] for v in det.values())})
    return res


def print_report(res):
    bad = 0
    for r in res:
        v = r["value"]
        vs = "—" if v is None else f"{v:.2f}"
        rng = f"[{r.get('min', r.get('minHours', '')):}–{r.get('max', r.get('maxHours', ''))}]"
        print(f"{'✅' if r['ok'] else '❌'} {r['id']:5} {vs:>6} {rng:14} {r.get('why', '')}")
        if not r["ok"]: bad += 1
        if r["id"].startswith("N") and r.get("detail"):
            print("        " + ", ".join(f"{k} {v:.2f}" for k, v in r["detail"].items()))
        if r["id"] == "O1":
            for k, d in r["detail"].items():
                print(f"        {k:22} overall {d:.2f}{'' if r['min'] <= d <= r['max'] else '  ← outside'}")
        if r["id"] == "U1":
            for k, d in r["detail"].items():
                flag = "" if 0.8 <= d["median"] <= 1.2 else "  ← outside ±20%"
                print(f"        {k:22} median {d['median']:.2f} (min {d['min']:.2f}, max {d['max']:.2f}){flag}")
    print(f"\n{len(res) - bad}/{len(res)} targets met")
    return bad


if __name__ == "__main__":
    res = run_all() + run_sea()
    if "--json" in sys.argv:
        print(json.dumps(res, default=str, ensure_ascii=False))
    else:
        print_report(res)
