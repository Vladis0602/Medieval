"""Search unit stats (within identity-preserving bounds) that meet the balance targets.

Usage:  python3 tools/tune_units.py [iterations] [--write]
Deterministic evaluation (no random factor) for speed; verify the result with combat_sim.py (100 seeds).
Bounds are design decisions: they keep each unit's role (spears cheap and fragile, knights hard-hitting, etc.).
"""
import copy, json, math, os, random, sys
import combat_sim as cs

HERE = os.path.dirname(os.path.abspath(__file__))
UNITS_PATH = os.path.join(HERE, "..", "engine", "data", "units.json")

# (unit, field, bonus-tag or None, low, high, integer?)
BOUNDS = [
 # Levy spearmen: cheap, fragile, a real anti-cavalry bonus (AoE2 spearman, CK3 pikemen)
 ("levy_spearmen", "hp", None, 60, 100, True), ("levy_spearmen", "melee", None, 4, 9, True),
 ("levy_spearmen", "meleeArmor", None, 0, 2, True), ("levy_spearmen", "pierceArmor", None, 0, 2, True),
 ("levy_spearmen", "bonus", "Cav", 7, 16, True),
 # Levy bowmen: unarmoured peasants with a self bow
 ("levy_bowmen", "hp", None, 40, 80, True), ("levy_bowmen", "pierce", None, 5, 10, True),
 ("levy_bowmen", "meleeArmor", None, 0, 1, True), ("levy_bowmen", "pierceArmor", None, 0, 1, True),
 ("levy_bowmen", "bonus", "Spear", 0, 5, True),
 # Men-at-arms: mail and shield, good against both blows and arrows
 ("men_at_arms", "hp", None, 90, 160, True), ("men_at_arms", "melee", None, 9, 20, True),
 ("men_at_arms", "meleeArmor", None, 4, 6, True), ("men_at_arms", "pierceArmor", None, 3, 5, True),
 ("men_at_arms", "bonus", "Spear", 0, 8, True),
 # Crossbowmen: armour-piercing, lightly protected
 ("crossbowmen", "hp", None, 50, 100, True), ("crossbowmen", "pierce", None, 7, 16, True),
 ("crossbowmen", "pierceArmor", None, 0, 2, True), ("crossbowmen", "bonus", "Heavy", 4, 12, True),
 ("crossbowmen", "meleeArmor", None, 0, 2, True), ("crossbowmen", "melee", None, 2, 6, True),
 # Light cavalry: fast, cheap, hunts archers and engines
 ("light_cavalry", "hp", None, 70, 140, True), ("light_cavalry", "melee", None, 5, 14, True),
 ("light_cavalry", "meleeArmor", None, 0, 3, True), ("light_cavalry", "pierceArmor", None, 2, 4, True),
 ("light_cavalry", "bonus", "Archer", 4, 12, True),
 # Knights: the hammer. Heavy armour, big hits (CK3 heavy cavalry: ~3x damage of heavy infantry)
 ("knights", "hp", None, 140, 300, True), ("knights", "melee", None, 18, 40, True),
 ("knights", "charge", None, 5, 30, True), ("knights", "meleeArmor", None, 4, 7, True),
 ("knights", "pierceArmor", None, 3, 6, True),
 ("@combat", "combatScale", None, 0.5, 6.0, False),
 ("@combat", "martialPctPerPointFromFive", None, 0.02, 0.06, False),
 ("@combat", "fortWallMultiplier2", None, 0.2, 0.9, False),
 ("@screen", "weight", None, 0.3, 0.7, False),
 # Price factors (±12% around the reference-game cost ratios)
 ("@price", "men_at_arms", None, 0.88, 1.12, False), ("@price", "crossbowmen", None, 0.88, 1.12, False),
 ("@price", "light_cavalry", None, 0.88, 1.12, False), ("@price", "knights", None, 0.88, 1.12, False),
]
ORIG = None
BASE_COST = {k: dict(v["cost"]) for k, v in cs.U["units"].items() if "cost" in v}
REG = 0.003
MARGIN_W = 0.5  # robustness: push results away from the edges of their ranges
# stat bounds above are written at the old scale; units.json now uses statScale 10
BOUNDS = [(u, f, t, lo * 10, hi * 10, i) if u[0] != "@" else (u, f, t, lo, hi, i) for (u, f, t, lo, hi, i) in BOUNDS]

TARGET_IDS = {"M01", "M02", "M03", "M04", "M06", "M07", "M08", "M09", "M10", "M11", "M12", "M13", "M15",
              "T1", "T2", "T4", "T5", "R1", "F1", "C1", "O1"}


def get(units, b):
    uid, f, tag = b[0], b[1], b[2]
    if uid == "@price": return units["units"][f]["cost"]["gold"] / BASE_COST[f]["gold"]
    if uid == "@combat": return units["combat"].get(f, 0.5)
    if uid == "@screen": return units["combat"]["screen"]["weight"]
    return units["units"][uid][f][tag] if tag else units["units"][uid][f]


def put(units, b, v):
    uid, f, tag = b[0], b[1], b[2]
    v = round(v) if b[5] else round(v, 3)
    if uid == "@price":
        units["units"][f]["cost"] = {k: round(c * v / 10) * 10 for k, c in BASE_COST[f].items()}; return
    if uid == "@screen": units["combat"]["screen"]["weight"] = v; return
    if uid == "@combat": units["combat"][f] = v
    elif tag: units["units"][uid][f][tag] = v
    else: units["units"][uid][f] = v


def _margin_pen(v, lo, hi):
    """Zero when the value sits comfortably inside its range; grows near the edges."""
    if lo is not None and hi is not None and hi < 999:
        x = (math.log(v) - math.log(lo)) / (math.log(hi) - math.log(lo))
        m = min(x, 1 - x)
        return max(0.0, 0.25 - m) ** 2
    if lo is not None and (hi is None or hi >= 999):
        return max(0.0, math.log(1.15) - math.log(v / lo)) ** 2 if v < float("inf") else 0.0
    if hi is not None:
        return max(0.0, math.log(1.15) - math.log(hi / v)) ** 2
    return 0.0


def penalty(units):
    res = [r for r in cs.run_all(units=units, seeds=0, skip={"U1"}) if r["id"] in TARGET_IDS]
    p = 0.0
    if ORIG is not None:  # stay close to the original design where possible
        for b in BOUNDS:
            if b[0] in ("@combat", "@price", "@screen"): continue
            p += REG * ((get(units, b) - min(b[4], max(b[3], get(ORIG, b)))) / (b[4] - b[3])) ** 2
    for r in res:
        if r["id"] == "O1":
            for v in r["detail"].values():
                if v < r["min"]: p += (math.log(v / r["min"])) ** 2
                if v > r["max"]: p += (math.log(v / r["max"])) ** 2
                p += MARGIN_W * _margin_pen(v, r["min"], r["max"])
            continue
        if r["id"] == "R1":
            for v in r["detail"].values():
                lo, hi = r.get("eachMin", r["min"]), r.get("eachMax", r["max"])
                if v < lo: p += 0.3 * (math.log(v / lo)) ** 2
                if v > hi: p += 0.3 * (math.log(v / hi)) ** 2
            continue
        v = max(r["value"], 1e-6)
        lo, hi = r.get("min"), r.get("max")
        if lo is not None and v < lo: p += (math.log(v / lo)) ** 2
        if hi is not None and v > hi: p += (math.log(v / hi)) ** 2
        p += MARGIN_W * _margin_pen(v, lo, hi)
        if r["id"] == "M15":
            for dv in r["detail"].values():
                if dv < r["floor"]: p += (math.log(dv / r["floor"])) ** 2
    return p, res


def tune(iterations=1500, seed=1):
    global ORIG
    rnd = random.Random(seed)
    ORIG = copy.deepcopy(cs.U)
    best = copy.deepcopy(cs.U)
    for b in BOUNDS:  # start inside the bounds
        put(best, b, min(b[4], max(b[3], get(best, b))))
    best_p, _ = penalty(best)
    temp = 0.5
    for i in range(iterations):
        cand = copy.deepcopy(best)
        for _ in range(rnd.choice([1, 1, 2, 3])):
            b = rnd.choice(BOUNDS)
            cur = get(cand, b)
            span = b[4] - b[3]
            step = rnd.gauss(0, span * temp * 0.35)
            if b[5] and abs(step) < 1: step = rnd.choice([-1, 1])
            put(cand, b, min(b[4], max(b[3], cur + step)))
        p, _ = penalty(cand)
        if p <= best_p:
            best, best_p = cand, p
        temp = max(0.08, 0.5 * (1 - i / iterations))
        if i % 250 == 0:
            print(f"  iter {i:5}  penalty {best_p:.4f}", flush=True)
        if best_p == 0: break
    return best, best_p


if __name__ == "__main__":
    it = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 1500
    best, p = tune(it)
    print(f"final penalty {p:.4f}")
    for b in BOUNDS:
        print(f"  {b[0]:15} {b[1]:28} {b[2] or '':7} {get(best, b)}")
    if "--write" in sys.argv:
        json.dump(best, open(UNITS_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("wrote", UNITS_PATH)
