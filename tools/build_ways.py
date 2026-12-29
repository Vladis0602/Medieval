"""Draw the roads of a map: each stays inside its two provinces and crosses their border once (D-207).

A road between two neighbouring seats is a straight line where that line runs through the first province and
then the second, and nothing else. Where it would cut through a third province, cross the border more than once
or cross water, this tool looks for the shortest way that doesn't. It stores in map.json, for every link:

  "ways": {"prov_a|prov_b": {"border": 0.42, "via": [[lon, lat], ...], "wet": [[from, to], ...]}}     (a < b)

border: the share of the line's length where it passes from a to b (on a strait the middle of the water).
via: the points between the two seats. wet: the shares that lie on water, for the straits (and any land
link whose shapes leave no dry way). Only looks: distances and marching times stay as they are.

Usage (repo root):  python3 tools/build_ways.py europe_full [--write]
Run it after tools/build_shapes.py (the shapes editor does). No libraries needed. validate_map.py checks the result.
"""
from cut_map import refuse_cut
import heapq, json, math, sys

CELL = 0.02           # grid cell, degrees of latitude (about 2 km)
MARGIN = 1.6          # how far around the two seats to look, degrees
OTHER_LAND = 150.0    # cost of going through a third province, off-map land or back over the border: only if there is no other way
WATER = {"land": 200.0, "pass": 200.0, "strait": 9.0}
SHORE = {1: 1.5, 2: 0.9, 3: 0.5, 4: 0.3, 5: 0.15}   # extra cost close to water or other land, by cells
OPEN_WATER_KM = 50    # a strait is at most this wide (D-236): a straight line over more looks for the narrows instead; so does validate_map.py
STRAIT_STRAIGHT_KM = 35   # over less water than this a strait may be a straight line
STRAIGHT_OK = 0.006   # share of a straight line in the wrong place that nobody sees


def in_rings(rings, x, y):
    inside = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            xi, yi = ring[i]; xj, yj = ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                inside = not inside
            j = i
    return inside


def box(rings):
    xs = [x for r in rings for x, _ in r]; ys = [y for r in rings for _, y in r]
    return min(xs), min(ys), max(xs), max(ys)


class Land:
    """Which land is where: exact for single points, a grid for the search."""

    def __init__(self, m):
        self.areas = []; self.water = self.corners = None      # sea_ways.Water and shore_points, where a tool keeps them
        for p in m["provinces"]:
            self._add(p["id"], p["polygon"])
        for name, rings in m.get("background", {}).get("offMap", {}).items():
            self._add("offmap:" + name, rings)
        # Lakes count as water for the roads (D-254); they are no part of `areas`, so the sea tools don't see a coast there.
        self.lakes = [(r["name"], [r["ring"]], box([r["ring"]])) for r in m.get("waters", {}).get("lakes", [])]
        self.rows = {}
        fr = m["background"]["frame"]
        self.kx = math.cos(math.radians((fr["latMin"] + fr["latMax"]) / 2))   # lengths as the map draws them

    def _add(self, name, rings):
        self.areas.append((name, rings, box(rings)))

    def lake(self, x, y):
        """The lake a point lies in, or None."""
        return next((name for name, rings, (x0, y0, x1, y1) in self.lakes if x0 <= x <= x1 and y0 <= y <= y1 and in_rings(rings, x, y)), None)

    def at(self, x, y):
        if self.lake(x, y): return None
        for name, rings, (x0, y0, x1, y1) in self.areas:
            if x0 <= x <= x1 and y0 <= y <= y1 and in_rings(rings, x, y):
                return name
        return None

    def row(self, iy):
        """The land along one line of latitude: [(x from, x to, name)]."""
        if iy not in self.rows:
            y = (iy + 0.5) * CELL; out = []
            for name, rings, (_, y0, _, y1) in [*self.areas, *((None, *l[1:]) for l in self.lakes)]:      # lakes last: they lie on the land
                if not y0 <= y <= y1:
                    continue
                xs = []
                for ring in rings:
                    j = len(ring) - 1
                    for i in range(len(ring)):
                        (xi, yi), (xj, yj) = ring[i], ring[j]
                        if (yi > y) != (yj > y):
                            xs.append((xj - xi) * (y - yi) / (yj - yi) + xi)
                        j = i
                xs.sort()
                out += [(xs[k], xs[k + 1], name) for k in range(0, len(xs) - 1, 2)]
            self.rows[iy] = out
        return self.rows[iy]


def walk(land, line, step=0.01):
    """What a line runs over: [(from, to, name of the land or None for water)], as shares of its length."""
    k = land.kx
    lens = [math.hypot((b[0] - a[0]) * k, b[1] - a[1]) for a, b in zip(line, line[1:])]
    total = sum(lens) or 1; done = 0; out = []
    for (a, b), d in zip(zip(line, line[1:]), lens):
        n = max(1, int(d / step))
        for i in range(n):
            f = (i + 0.5) / n
            out.append(((done + d * i / n) / total, (done + d * (i + 1) / n) / total, land.at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)))
        done += d
    return out


def judge(land, line, a, b, step=0.01):
    """How a line from seat a to seat b lies: {wet, spans, astray, border}. astray: the share in a third land, or in
    a or b on the wrong side of the one place where it should pass from a to b (border)."""
    marks = walk(land, line, step); spans = []
    for s, e, name in marks:
        if name is None:
            if spans and s - spans[-1][1] < 1e-9:
                spans[-1][1] = e
            else:
                spans.append([s, e])
    third = sum(e - s for s, e, name in marks if name not in (None, a, b))
    # The border is where the least of the line is on the wrong side.
    wrong = sum(e - s for s, e, name in marks if name == a); best, border, tie = wrong, 0.0, 0.0
    for s, e, name in marks:
        wrong += (e - s) * ((name == b) - (name == a))
        if wrong < best - 1e-12:
            best, border, tie = wrong, e, e
        elif wrong <= best + 1e-12 and name is None and abs(tie - s) < 1e-9:
            tie = e                       # water after a's shore: the border is in the middle of it
    return {"wet": sum(e - s for s, e in spans), "spans": spans, "astray": third + best, "border": (border + tie) / 2}


def find_way(land, p, q, link):
    """The cheapest way between two seats over the grid, as [lon, lat] points with both seats."""
    k = math.cos(math.radians((p["lat"] + q["lat"]) / 2)); cx = CELL / k
    x0 = min(p["lon"], q["lon"]) - MARGIN / k; y0 = min(p["lat"], q["lat"]) - MARGIN
    ix0, iy0 = int(math.floor(x0 / cx)), int(math.floor(y0 / CELL))
    w = int((abs(p["lon"] - q["lon"]) + 2 * MARGIN / k) / cx) + 2; h = int((abs(p["lat"] - q["lat"]) + 2 * MARGIN) / CELL) + 2
    owner = [[None] * w for _ in range(h)]
    for r in range(h):
        for a, b, name in land.row(iy0 + r):
            for c in range(max(0, int(math.ceil(a / cx - 0.5)) - ix0), min(w, int(math.floor(b / cx - 0.5)) - ix0 + 1)):
                owner[r][c] = name

    def costs(home):
        """Going through one of the two provinces: its own land is cheap, less so near its shores and other lands."""
        away = {p["id"], q["id"]} - {home}
        cost = [[WATER[link] if n is None else 1.0 if n == home else OTHER_LAND for n in row] for row in owner]
        edge = [(r, c) for r in range(h) for c in range(w) if owner[r][c] != home and owner[r][c] not in away]
        far = {rc: 0 for rc in edge}
        for d in SHORE:
            nxt = []
            for r, c in edge:
                for rr, cc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                    if 0 <= rr < h and 0 <= cc < w and (rr, cc) not in far:
                        far[(rr, cc)] = d; nxt.append((rr, cc))
            edge = nxt
        for (r, c), d in far.items():
            if d:
                cost[r][c] += SHORE[d]
        return cost
    cost = [costs(p["id"]), costs(q["id"])]     # before and after the border
    cell = lambda s: (int(math.floor(s["lat"] / CELL)) - iy0, int(math.floor(s["lon"] / cx)) - ix0)
    start, goal = (*cell(p), 0), (*cell(q), 1)
    best = {start: 0.0}; came = {}; heap = [(0.0, start)]
    steps = [(a, b, math.hypot(a, b)) for a in (-2, -1, 0, 1, 2) for b in (-2, -1, 0, 1, 2) if (a or b) and math.gcd(a, b) == 1]
    while heap:
        d, at = heapq.heappop(heap)
        if at == goal:
            break
        if d > best[at]:
            continue
        ph = at[2]
        for a, b, ln in steps:
            r, c = at[0] + a, at[1] + b
            if not (0 <= r < h and 0 <= c < w):
                continue
            for to in ((0, 1) if ph == 0 and owner[r][c] == q["id"] else (ph,)):
                C = cost[to]; mr, mc = at[0] + int(a / 2), at[1] + int(b / 2)
                mid = min(cost[ph][mr][mc], C[mr][mc]) if ln > 1.5 else 0
                nd = d + ln * max(mid, (cost[ph][at[0]][at[1]] + C[r][c]) / 2)
                if nd < best.get((r, c, to), 1e18):
                    best[(r, c, to)] = nd; came[(r, c, to)] = at; heapq.heappush(heap, (nd, (r, c, to)))
    cells = [goal]
    while cells[-1] != start:
        cells.append(came[cells[-1]])
    cells.reverse()

    def along(a, b):
        ln = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(2, int(ln * 3)); ph = a[2]; s = 0
        for i in range(n):
            r, c = int(round(a[0] + (b[0] - a[0]) * (i + 0.5) / n)), int(round(a[1] + (b[1] - a[1]) * (i + 0.5) / n))
            if b[2] and owner[r][c] == q["id"]:
                ph = 1
            s += cost[ph][r][c]
        return s / n * ln
    # Pull the string tight: leave out every cell that a straight line does without, at hardly more cost.
    kept = [0]; i = 0
    while i < len(cells) - 1:
        j = len(cells) - 1
        while j > i + 1 and along(cells[i], cells[j]) > (best[cells[j]] - best[cells[i]]) * 1.04 + 0.05:
            j -= 1
        kept.append(j); i = j
    pts = [[(cells[i][1] + ix0 + 0.5) * cx, (cells[i][0] + iy0 + 0.5) * CELL] for i in kept]
    pts[0], pts[-1] = [p["lon"], p["lat"]], [q["lon"], q["lat"]]
    return pts


def rounded(pts):
    """Corners cut (Chaikin), ends kept."""
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        out += [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]
    return out + [pts[-1]]


def build(m, drawn=None):
    """Every road of a map; `drawn`: the bends of those fixed by hand (fixed_routes.py)."""
    from fixed_routes import put_road
    drawn = drawn or {}; own = {**m, "ways": {}}
    land = Land(m); by = {p["id"]: p for p in m["provinces"]}; ways = {}; wet = []; astray = []
    for p in sorted(m["provinces"], key=lambda x: x["id"]):
        for n in sorted(p["neighbors"], key=lambda x: x["id"]):
            if p["id"] > n["id"]:
                continue
            q = by[n["id"]]; key = p["id"] + "|" + n["id"]
            if key in drawn: put_road(own, land, key, drawn[key]); ways[key] = own["ways"][key]; continue
            line = [[p["lon"], p["lat"]], [q["lon"], q["lat"]]]; j = judge(land, line, p["id"], q["id"])
            strait = n["link"] == "strait"
            narrow = strait and j["astray"] == 0 and len(j["spans"]) == 1 and j["wet"] * n["km"] <= STRAIT_STRAIGHT_KM
            if j["astray"] + (0 if narrow else j["wet"]) > STRAIGHT_OK:
                line = find_way(land, p, q, n["link"]); j = judge(land, line, p["id"], q["id"])
                for _ in range(2):
                    r = rounded(line); k = judge(land, r, p["id"], q["id"])
                    if len(line) > 2 and k["wet"] + k["astray"] <= j["wet"] + j["astray"] + 0.003:
                        line, j = r, k
            way = {"border": round(j["border"], 3)}
            if len(line) > 2:
                way["via"] = [[round(x, 3), round(y, 3)] for x, y in line[1:-1]]
            spans = [[round(a, 3), round(b, 3)] for a, b in j["spans"] if b - a > 0.004]
            if spans:
                way["wet"] = spans
                if not strait:
                    wet.append((p["id"], q["id"], round(j["wet"] * n["km"])))
            if j["astray"] > 0.01:
                astray.append((p["id"], q["id"], round(j["astray"] * n["km"])))
            ways[p["id"] + "|" + q["id"]] = way
    return ways, wet, astray


if __name__ == "__main__":
    mid = sys.argv[1]; refuse_cut(mid); path = f"map/{mid}/map.json"
    m = json.load(open(path, encoding="utf-8"))
    from fixed_routes import keys_of, load, part_keys
    src = load(mid); ways, wet, astray = build(m, src["roads"]); bent = [w["via"] for w in ways.values() if "via" in w]
    print(f"{mid}: {len(ways)} roads, {len(bent)} bent, {sum(len(v) for v in bent)} points; km on water off the straits: {wet or 'none'}; km outside their two provinces: {astray or 'none'}")
    if "--write" in sys.argv:
        m["ways"] = ways
        if "seas" not in m:                # with seas build_shores.py does it, once the coast roads are there
            from untangle import untangle
            print("still crossing:", untangle(m, fixed=keys_of(src))[1] or "none")
            from forks import Net
            net = Net(m, fixed=part_keys(src)); print("too close to each other:", [(a[1], b[1]) for _, _, a, b in net.gather()] or "none"); net.store()
        json.dump(m, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"wrote {path}")
