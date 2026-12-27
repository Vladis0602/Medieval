"""Find where each sea route meets the land (D-220): the place of the port icon and a line over water to the sea.

For every province on a sea zone this tool looks for a point on its own shore, near both the town and the sea,
from which a straight line reaches the zone's point without touching land. Where there is none it takes the
shortest way round over water. It stores in map.json:

  "seas": {..., "shores": {"prov_a|sea_b": {"at": [lon, lat], "via": [[lon, lat], ...], "land": [[lon, lat], ...], "km": 41}}}

at: the point on the shore. via: the bends between it and the zone's point, if there are any.
land: the bends of the coast road, from the town to the shore inside the province (D-221). km: its length.
Armies march along the coast road and can hold it, so km counts in the game. Sailing times stay as they are.

Usage (repo root):  python3 tools/build_shores.py europe_full [--write]
Run it after tools/build_shapes.py (the shapes editor does). No libraries needed. validate_map.py checks the result.
"""
from cut_map import refuse_cut
import heapq, json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_ways import Land, find_way, in_rings, rounded, walk
from untangle import untangle

CELL = 0.04          # grid cell for the ways round, degrees of latitude
MARGIN = 3.0         # how far around to look for one, degrees
STEP = 0.02          # how closely a line is checked for land, degrees
LEAVE = 0.06         # the first stretch from the shore isn't checked: the shore itself is ragged
TOWN = 0.9           # a point near the town is better, by this share of the distance
CLOSE_TOWN = 0.4     # ... but not on top of it: the city and its armies stand there
INLET_KM = 12        # a coast road may cross a creek this wide in all: nobody sees that on the map
NEXT_TO_TOWN = 0.2   # and never this near, if there is another place: the road needs room for a fort
CLOSE_BORDER = 0.2   # nor at the border, where it could belong to either province


def mainland(p):
    """The piece of a province its town stands on: armies walk to the shore, so islands off it don't count."""
    home = [r for r in p["polygon"] if in_rings([r], p["lon"], p["lat"])]
    return home or [min(p["polygon"], key=lambda r: min(math.hypot(x - p["lon"], y - p["lat"]) for x, y in r))]


def shore_points(m):
    """The corners of each province's mainland that no other land shares."""
    seen = {}
    lands = [(p["id"], p["polygon"]) for p in m["provinces"]] + list(m["background"]["offMap"].items())
    for name, rings in lands:
        for r in rings:
            for v in r:
                seen.setdefault(tuple(v), set()).add(name)
    shore = {p["id"]: list(dict.fromkeys(tuple(v) for r in mainland(p) for v in r if len(seen[tuple(v)]) == 1)) for p in m["provinces"]}
    border = {p["id"]: [v for r in p["polygon"] for v in map(tuple, r) if len(seen[v]) > 1] for p in m["provinces"]}
    return shore, border


def clear(land, a, b, leave=LEAVE):
    d = math.hypot((b[0] - a[0]) * land.kx, b[1] - a[1]); n = max(1, int(d / STEP))
    return all(i / n * d < leave or land.at(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) is None for i in range(n + 1))


def way_round(land, shore, score, sea):
    """The best shore point and the bends of the shortest way over water to it."""
    cx = CELL / land.kx
    x0, x1 = min([sea[0]] + [v[0] for v in shore]) - MARGIN, max([sea[0]] + [v[0] for v in shore]) + MARGIN
    y0, y1 = min([sea[1]] + [v[1] for v in shore]) - MARGIN, max([sea[1]] + [v[1] for v in shore]) + MARGIN
    mid = lambda c: ((c[0] + .5) * cx, (c[1] + .5) * CELL)
    cell = lambda v: (math.floor(v[0] / cx), math.floor(v[1] / CELL))
    wet = {}
    def water(c):
        if c not in wet:
            x, y = mid(c); wet[c] = x0 <= x <= x1 and y0 <= y <= y1 and land.at(x, y) is None
        return wet[c]
    start = cell(sea); best = {start: 0.0}; came = {}; heap = [(0.0, start)]
    ends = {}
    for v in shore:
        c = cell(v)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                ends.setdefault((c[0] + i, c[1] + j), []).append(v)
    goal, value = None, 1e9
    while heap:
        d, at = heapq.heappop(heap)
        if d > best[at]: continue
        if d > value: break
        for v in ends.get(at, []):
            if d + score(v) < value: goal, value = (at, v), d + score(v)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                c = (at[0] + i, at[1] + j); nd = d + CELL * math.hypot(i, j)
                if (i or j) and nd < best.get(c, 1e9) and water(c):
                    best[c] = nd; came[c] = at; heapq.heappush(heap, (nd, c))
    if not goal: return None
    pts = [goal[1], mid(goal[0])]; at = goal[0]
    while at != start: at = came[at]; pts.append(mid(at))
    pts.append(sea); kept = [pts[0]]; i = 0
    while i < len(pts) - 1:
        j = len(pts) - 1
        while j > i + 1 and not clear(land, pts[i], pts[j], LEAVE if i == 0 else 0): j -= 1
        kept.append(pts[j]); i = j
    return kept


def coast_road(land, p, at):
    """The bends of the way from the town to a point on its shore, inside the province, and its length in km."""
    pts = [[p["lon"], p["lat"]], list(at)]
    if stray(land, pts, p["id"]) > 0:
        pts = find_way(land, p, {"id": p["id"], "lon": at[0], "lat": at[1]}, "land")
        for _ in range(2):
            r = rounded(pts)
            if len(pts) > 2 and stray(land, r, p["id"]) <= stray(land, pts, p["id"]): pts = r
    k = math.cos(math.radians(p["lat"]))
    km = sum(math.hypot((b[0] - a[0]) * k, b[1] - a[1]) for a, b in zip(pts, pts[1:])) * 111.2
    return pts[1:-1], max(1, round(km))


def stray(land, pts, pid):
    """The share of a coast road outside its province; the last stretch isn't counted, the shore is ragged."""
    total = sum(math.hypot((b[0] - a[0]) * land.kx, b[1] - a[1]) for a, b in zip(pts, pts[1:])) or 1
    return sum(e - s for s, e, name in walk(land, pts) if name != pid and (1 - e) * total > LEAVE)


def wet_km(land, town, key, e):
    """Km of a stored coast road outside its province."""
    pid = key.split("|")[0]
    return e["km"] * stray(land, [town[pid], *e.get("land", []), e["at"]], pid)


def build(m):
    land = Land(m); shore, border = shore_points(m); by = {p["id"]: p for p in m["provinces"]}; out = {}; bent = []; lost = []
    far = lambda a, b: math.hypot((a[0] - b[0]) * land.kx, a[1] - b[1])
    for pid, vs in shore.items():
        shore[pid] = [v for v in vs if far(v, (by[pid]["lon"], by[pid]["lat"])) >= NEXT_TO_TOWN] or vs
    for z in m["seas"]["zones"]:
        sea = (z["lon"], z["lat"])
        for pid in z["coasts"]:
            town = (by[pid]["lon"], by[pid]["lat"]); edge = border[pid]
            memo = {}
            def score(v):
                if v not in memo:
                    memo[v] = TOWN * far(v, town) + 3 * max(0, CLOSE_TOWN - far(v, town)) + (0.4 if any(far(v, e) < CLOSE_BORDER for e in edge) else 0)
                return memo[v]
            line = next(([v, sea] for v in sorted(shore[pid], key=lambda v: (far(v, sea) + score(v), v)) if clear(land, v, sea)), None)
            round_ = None if line and far(line[0], sea) + score(line[0]) < 2.5 * min(far(v, sea) + score(v) for v in shore[pid]) else way_round(land, shore[pid], score, sea)
            line = round_ or line
            if not line: lost.append((pid, z["id"])); continue
            e = {"at": [round(c, 3) for c in line[0]]}
            if len(line) > 2: e["via"] = [[round(c, 3) for c in v] for v in line[1:-1]]; bent.append(f"{pid}|{z['id']}")
            road, e["km"] = coast_road(land, by[pid], line[0])
            if road: e["land"] = [[round(c, 3) for c in v] for v in road]
            out[f"{pid}|{z['id']}"] = e
    return out, bent, lost


if __name__ == "__main__":
    mid = sys.argv[1]; refuse_cut(mid); path = f"map/{mid}/map.json"
    m = json.load(open(path, encoding="utf-8"))
    if "seas" not in m: sys.exit(f"{mid}: no seas")
    shores, bent, lost = build(m)
    land = Land(m)
    town = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}
    off = [(k, round(w)) for k, e in shores.items() if (w := wet_km(land, town, k, e)) > INLET_KM]
    km = sorted(e["km"] for e in shores.values())
    print(f"{mid}: coast roads {km[0]} to {km[-1]} km, middle {km[len(km) // 2]}; more than {INLET_KM} km outside their province: {off or 'none'}")
    print(f"{mid}: {len(shores)} shores, {len(bent)} with a bend: {', '.join(bent) or 'none'}; no way over water: {lost or 'none'}")
    if "--write" in sys.argv:
        m["seas"]["shores"] = shores
        forked, left = untangle(m)
        print(f"{mid}: {len(forked)} routes share a stretch and fork; still crossing: {left or 'none'}")
        json.dump(m, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"wrote {path}")
