"""Crossroads (D-237): no two routes of a map cut through each other.

Works on the lines that build_ways.py (roads, crossings) and build_shores.py (coast roads, sea routes) made.
Where two of them that leave the same town cross, the one follows the other up to that place and forks off there:
one shared stretch, then a fork. Only the drawing changes: armies still march from town to town, and distances
between towns stay as they are. (A coast road's own length is measured along its line, as before.)

build_shores.py --write runs it, or build_ways.py --write on a map without seas. validate_map.py refuses a map with routes that cross.
"""
import math

ROUNDS = 400


def lines_of(m):
    """Every route as {key: [points]}: "a|b" for a road, "a|sea_b" for the coast road and the sea route after it."""
    P = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; out = {}
    for k, w in m.get("ways", {}).items():
        a, b = k.split("|")
        if a in P and b in P: out[k] = [P[a], *w.get("via", []), P[b]]
    Z = {z["id"]: [z["lon"], z["lat"]] for z in m.get("seas", {}).get("zones", [])}
    for k, s in m.get("seas", {}).get("shores", {}).items():
        a, z = k.split("|")
        if a in P and z in Z: out[k] = [P[a], *s.get("land", []), s["at"], *s.get("via", []), Z[z]]
    return out


def side(p, q, r):
    return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])


def cuts(a, b):
    """Where line a cuts line b: [(place along a, segment of a, segment of b, point)], in order along a."""
    out = []
    for i, (p, q) in enumerate(zip(a, a[1:])):
        for j, (r, s) in enumerate(zip(b, b[1:])):
            if max(p[0], q[0]) < min(r[0], s[0]) or max(r[0], s[0]) < min(p[0], q[0]) or max(p[1], q[1]) < min(r[1], s[1]) or max(r[1], s[1]) < min(p[1], q[1]):
                continue
            d1, d2, d3, d4 = side(p, q, r), side(p, q, s), side(r, s, p), side(r, s, q)
            if d1 * d2 < -1e-15 and d3 * d4 < -1e-15:
                f = d3 / (d3 - d4)
                out.append((i + f, i, j, [round(p[0] + (q[0] - p[0]) * f, 3), round(p[1] + (q[1] - p[1]) * f, 3)]))
    return sorted(out)


def ferry(m, L, a, b):
    """Is it only a ship that passes a road on the water: over a strait, or where a road crosses the mouth of a river? That may be (D-250, D-253)."""
    if "sea_" in a: a, b = b, a
    if "sea_" in a or "sea_" not in b: return False
    k = shore_index(m, b); return all(j >= k for _, _, j, _ in cuts(L[a], L[b]))


def crossings(m):
    """The pairs of routes that cut through each other."""
    L = lines_of(m); keys = sorted(L)
    box = {k: (min(x for x, _ in L[k]), min(y for _, y in L[k]), max(x for x, _ in L[k]), max(y for _, y in L[k])) for k in keys}
    out = []
    for i, a in enumerate(keys):
        for b in keys[i + 1:]:
            A, B = box[a], box[b]
            if A[0] <= B[2] and B[0] <= A[2] and A[1] <= B[3] and B[1] <= A[3] and cuts(L[a], L[b]) and not ferry(m, L, a, b):
                out.append((a, b))
    return out


def tidy(pts):
    """No point twice in a row, and no going out and back the same way."""
    out = []
    for p in pts:
        if out and out[-1] == p: continue
        if len(out) > 1 and out[-2] == p: out.pop(); continue
        out.append(p)
    return out


def shore_index(m, key):
    """The place of the shore point in a coast route's line; None for a road."""
    s = m.get("seas", {}).get("shores", {}).get(key)
    return None if s is None else 1 + len(s.get("land", []))


def store(m, key, line, k_shore=None):
    """Write a route's line back. A coast route keeps its shore point and its way over water."""
    if k_shore is None:
        w = m["ways"][key]; w.pop("via", None)
        if len(line) > 2: w["via"] = line[1:-1]
        return
    s = m["seas"]["shores"][key]; s.pop("land", None); s.pop("via", None); s["at"] = line[k_shore]
    if k_shore > 1: s["land"] = line[1:k_shore]
    if k_shore < len(line) - 2: s["via"] = line[k_shore + 1:-1]


def follow(m, a, b):
    """Let route a follow route b from their common town to the last place where they cut. False if that can't be done."""
    town = next((t for t in a.split("|") if t in b.split("|") and not t.startswith("sea_")), None)
    if not town: return False
    L = lines_of(m); A, B = L[a], L[b]
    sa, sb = shore_index(m, a), shore_index(m, b)
    if a.split("|")[0] != town: A = A[::-1]
    if b.split("|")[0] != town: B = B[::-1]
    hit = cuts(A, B)
    if not hit: return False
    _, i, j, x = hit[-1]
    on_water = sb is not None and j >= sb
    if sa is not None and (i >= sa or on_water): return False       # a sea route keeps its own port
    if sa is None and on_water: return False                        # a road or crossing doesn't sail along (D-241): the port moves instead
    new = tidy([*B[:j + 1], x, *A[i + 1:]])
    if sa is None:
        store(m, a, new if a.split("|")[0] == town else new[::-1])
    else:
        store(m, a, new, new.index(A[sa]))
    # The place of the fork is a point of both lines: rounding must not part them again.
    if x not in B:
        Bn = [*B[:j + 1], x, *B[j + 1:]]
        store(m, b, Bn if b.split("|")[0] == town else Bn[::-1], None if sb is None else sb + (1 if j < sb else 0))
    return True


def at_sea(m, land, a, b, fixed=frozenset()):
    """Two sea routes that cut on the water: from one town they swap ports, to one sea they join before it. False if neither helps."""
    if a in fixed: a, b = b, a
    if a in fixed: return False              # b may only get a point where a joins it
    S = m["seas"]["shores"]; (pa, za), (pb, zb) = a.split("|"), b.split("|")
    if pa == pb and b in fixed: return False
    if pa == pb:            # each goes on from the last place where they cut as the other began
        was = S[a], S[b]
        for _ in range(8):
            L = lines_of(m); A, B = L[a][shore_index(m, a):], L[b][shore_index(m, b):]; hit = cuts(A, B)
            if not hit: return True
            _, i, j, x = hit[-1]; old = S[a], S[b]
            for k, other, head, tail in ((a, old[1], B[:j + 1], A[i + 1:]), (b, old[0], A[:i + 1], B[j + 1:])):
                line = tidy([*head, x, *tail]); S[k] = {**{n: v for n, v in other.items() if n != "via"}, **({"via": line[1:-1]} if len(line) > 2 else {})}
        S[a], S[b] = was; return False
    if za != zb: return False
    L = lines_of(m); A, B = L[a][::-1], L[b][::-1]; hit = cuts(A, B)
    if not hit: return False
    _, i, j, x = hit[-1]
    if len(A) - 1 - shore_index(m, a) <= i or len(B) - 1 - shore_index(m, b) <= j: return False
    ka, kb = shore_index(m, a), shore_index(m, b)
    store(m, a, tidy([*B[:j + 1], x, *A[i + 1:]])[::-1], ka); store(m, b, tidy([*B[:j + 1], x, *B[j + 1:]])[::-1], kb)
    return True


def length(land, line):
    return sum(math.hypot((q[0] - p[0]) * land.kx, q[1] - p[1]) for p, q in zip(line, line[1:]))


def untangle(m, land=None, fixed=frozenset()):
    """Fork every pair that can be; returns the pairs still crossing. land: a Land, with its `water` (sea_ways.py) if that is known.
    fixed: the keys of routes drawn by hand; they stay, others go round them (fixed_routes.py)."""
    from build_ways import Land, judge
    land = land or Land(m); km = {p["id"] + "|" + n["id"]: n["km"] for p in m["provinces"] for n in p["neighbors"]}; strait = {p["id"] + "|" + n["id"] for p in m["provinces"] for n in p["neighbors"] if n["link"] == "strait"}
    touched = set(); hopeless = set()
    for _ in range(ROUNDS):
        todo = [p for p in crossings(m) if p not in hopeless]; done = False
        for a, b in todo:
            L = lines_of(m); first, second = (a, b) if length(land, L[a]) >= length(land, L[b]) else (b, a)
            if "sea_" in first and "sea_" not in second: first, second = second, first    # rather the road than the port
            for x, y in ((first, second), (second, first)):
                if x not in fixed and follow(m, x, y): touched |= {x, y}; done = True; break
            if not done and "sea_" in a and "sea_" in b and at_sea(m, land, a, b, fixed): touched |= {a, b}; done = True
            if done:
                hopeless = {p for p in hopeless if not {a, b} & set(p)}; break
            hopeless.add((a, b))
        if not done: break
    by = {p["id"]: p for p in m["provinces"]}
    for k in sorted(touched):
        line = lines_of(m)[k]; a, b = k.split("|")
        if "sea_" in k:
            s = m["seas"]["shores"][k]; f = math.cos(math.radians(by[a]["lat"])); pts = line[:shore_index(m, k) + 1]
            s["km"] = max(1, round(sum(math.hypot((q[0] - p[0]) * f, q[1] - p[1]) for p, q in zip(pts, pts[1:])) * 111.2))
        else:
            j = judge(land, line, a, b); w = m["ways"][k]; w["border"] = round(j["border"], 3); w.pop("wet", None)
            spans = [[round(s, 3), round(e, 3)] for s, e in j["spans"] if e - s > 0.004]
            if spans: w["wet"] = spans
    return sorted(touched), crossings(m)
