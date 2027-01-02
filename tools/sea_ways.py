"""Ways over water that keep off the land (D-250), for lanes between seas and for the routes to the ports.

The rule, in km and the same for every map: a line at sea never touches land and stays off every shore: a lane
between two seas LANE_KM, a route to a port PORT_OFF_KM. Where
the water is too narrow for that it runs near the middle: it is at least MIDDLE of what the best place close by has.
Only near its own port a route comes closer. The way is the shortest one that pays extra for being close to land.
Used by build_shores.py (needs numpy and scipy); the check, `offences`, needs no library and is part of validate_map.py.
"""
import math

KEEP_KM = LANE_KM = 15    # off every shore, where there is room: the lanes between the seas
STRAIT_KM = 30        # this much of a line may lie nearer: straits and fjords
LAGOON_KM = 5         # this much of a route to a port may lie on land beyond its first 3 km: Venice's lagoon
PORT_OFF_KM = 8       # ... and the routes to the ports
MIDDLE = 0.5          # in narrow waters: this share of the most room there is within ROOM_KM
ROOM_KM = 9
PORT_KM = 22          # the last stretch to a port is free, but still over water
CELL = 0.028          # grid, degrees of longitude on a map whose cells are square
NEAR_COST = 9.0       # a km right at the shore costs this many more
CHECK_KM = 3


def merc(lat): return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))
def lat_of(v): return math.degrees(2 * math.atan(math.exp(math.radians(v))) - math.pi / 2)


class Shore:
    """How far a point at sea is from the nearest land, in km."""

    def __init__(self, m, land):
        self.land = land; self.bins = {}
        rings = [r for p in m["provinces"] for r in p["polygon"]] + [r for rs in m["background"]["offMap"].values() for r in rs]
        for r in rings:
            for a, b in zip(r, r[1:] + r[:1]):
                n = max(1, int(max(abs(a[0] - b[0]), abs(a[1] - b[1])) / 0.2))
                for i in range(n + 1):
                    c = (math.floor((a[0] + (b[0] - a[0]) * i / n) * 4), math.floor((a[1] + (b[1] - a[1]) * i / n) * 4))
                    self.bins.setdefault(c, set()).add((tuple(a), tuple(b)))

    def off(self, x, y, far=30):
        """0 on land, at most `far`."""
        if self.land.at(x, y) is not None: return 0.0
        kx, ky = 111.2 * math.cos(math.radians(y)), 111.2; best = far; cx, cy = math.floor(x * 4), math.floor(y * 4)
        rx, ry = math.ceil(far / kx * 4), math.ceil(far / ky * 4)
        for i in range(cx - rx, cx + rx + 1):
            for j in range(cy - ry, cy + ry + 1):
                for a, b in self.bins.get((i, j), ()):
                    ax, ay, bx, by = (a[0] - x) * kx, (a[1] - y) * ky, (b[0] - x) * kx, (b[1] - y) * ky
                    dx, dy = bx - ax, by - ay; n = dx * dx + dy * dy; t = max(0.0, min(1.0, -(ax * dx + ay * dy) / n)) if n else 0.0
                    best = min(best, math.hypot(ax + dx * t, ay + dy * t))
        return best

    def room(self, x, y):
        """The most distance from land there is within ROOM_KM."""
        kx, ky = 111.2 * math.cos(math.radians(y)), 111.2; best = 0
        for r in (ROOM_KM / 2, ROOM_KM):
            for i in range(12):
                best = max(best, self.off(x + r * math.cos(i * math.pi / 6) / kx, y + r * math.sin(i * math.pi / 6) / ky, KEEP_KM * 1.5))
        return best

    def offences(self, line, port=False):
        """(km over land, km too close to land) of a line at sea; `port`: it starts at a port."""
        from forks import at_km, km_of
        end = km_of(line); on = close = 0.0; s = 0.0; r = 0.5; keep = PORT_OFF_KM if port else LANE_KM
        while s <= end:
            if not port or s > 3:
                x, y = at_km(line, s)[0]
                if self.land.at(x, y) is not None: on += r
            s += r
        s = PORT_KM if port else 0.0
        while s <= end:
            x, y = at_km(line, s)[0]; d = self.off(x, y, keep)
            if d < keep and d < MIDDLE * self.room(x, y): close += CHECK_KM
            s += CHECK_KM
        return on, close

    def fine(self, line, port, old):
        """Is a line as good as the rule wants, or at least as good as the old one?"""
        on, close = self.offences(line, port)
        if on: return False
        return close == 0 or close <= self.offences(old, port)[1]


class Water:
    """The sea of a map as a grid, to look for ways in."""

    def __init__(self, m, land, shore):
        import numpy as np
        from scipy import ndimage, sparse
        self.np, self.land, self.shore = np, land, shore; f = m["background"]["frame"]
        pts = [(z["lon"], z["lat"]) for z in m["seas"]["zones"]]
        self.x0, x1 = min([f["lonMin"]] + [p[0] - 2 for p in pts]) - 1, max([f["lonMax"]] + [p[0] + 1 for p in pts]) + 1
        self.v0, v1 = merc(min([f["latMin"]] + [p[1] for p in pts]) - 1), merc(max([f["latMax"]] + [p[1] for p in pts]) + 1)
        self.w, self.h = int((x1 - self.x0) / CELL) + 1, int((v1 - self.v0) / CELL) + 1
        dry = np.zeros((self.h, self.w), bool); lats = [lat_of(self.v0 + (r + .5) * CELL) for r in range(self.h)]
        for _, rings, (_, y0, _, y1) in land.areas:
            for r, y in enumerate(lats):
                if not y0 <= y <= y1: continue
                xs = sorted((q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0] for ring in rings for p, q in zip(ring, ring[1:] + ring[:1]) if (p[1] > y) != (q[1] > y))
                for a, b in zip(xs[::2], xs[1::2]):
                    dry[r, max(0, math.ceil((a - self.x0) / CELL - .5)):max(0, math.floor((b - self.x0) / CELL - .5) + 1)] = True
        cell = np.array([CELL * 111.2 * math.cos(math.radians(y)) for y in lats])[:, None]
        self.off = ndimage.distance_transform_edt(~dry) * cell; self.dry = dry
        self.cost = 1 + NEAR_COST * np.clip(1 - self.off / np.clip(self.rooms(cell), 1, KEEP_KM * 1.3), 0, 1) ** 1.5
        idx = np.arange(self.w * self.h).reshape(self.h, self.w); wet = ~dry; I, J, D = [], [], []
        for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)):
            a = (slice(0, self.h - dr), slice(max(0, -dc), self.w - max(0, dc))); b = (slice(dr, self.h), slice(max(0, dc), self.w - max(0, -dc)))
            ok = wet[a] & wet[b]
            I.append(idx[a][ok]); J.append(idx[b][ok]); D.append((math.hypot(dr, dc) * cell * (self.cost / 2))[a][ok] + (math.hypot(dr, dc) * cell * (self.cost / 2))[b][ok])
        self.graph = sparse.csr_matrix((np.concatenate(D), (np.concatenate(I), np.concatenate(J))), shape=(self.w * self.h,) * 2); self.trees = {}; self.cells = {}
        parts, _ = ndimage.label(~dry, structure=np.ones((3, 3))); self.open = parts == np.bincount(parts[~dry]).argmax()    # no lakes

    def rooms(self, cell):
        """The most distance from land around every cell: in a strait its middle isn't dear."""
        from scipy import ndimage
        out = self.np.zeros_like(self.off); step = 80
        for r in range(0, self.h, step):
            k = max(1, int(ROOM_KM / float(cell[min(self.h - 1, r + step // 2), 0]))); top = max(0, r - k)
            y, x = self.np.ogrid[-k:k + 1, -k:k + 1]
            out[r:r + step] = ndimage.maximum_filter(self.off[top:r + step + k], footprint=x * x + y * y <= k * k)[r - top:r - top + step]
        return out

    def cell(self, p):
        p = tuple(p)
        if p not in self.cells: self.cells[p] = self._cell(p)
        return self.cells[p]

    def _cell(self, p):
        """The wet cell a point is let into the water by: over as little land as can be, and near."""
        c, r = int((p[0] - self.x0) / CELL), int((merc(p[1]) - self.v0) / CELL); best = None
        for i in range(-4, 5):
            for j in range(-4, 5):
                if 0 <= r + i < self.h and 0 <= c + j < self.w and self.open[r + i, c + j]:
                    q = self.point((r + i) * self.w + c + j)
                    d = math.hypot(i, j) + 3 * sum(self.land.at(p[0] + (q[0] - p[0]) * k / 12, p[1] + (q[1] - p[1]) * k / 12) is not None for k in range(1, 12))
                    if best is None or d < best[0]: best = (d, (r + i) * self.w + c + j)
        return best and best[1]

    def point(self, n):
        r, c = divmod(int(n), self.w); return [self.x0 + (c + .5) * CELL, lat_of(self.v0 + (r + .5) * CELL)]

    def price(self, a, b):
        n = max(2, int(math.hypot((b[0] - a[0]) / CELL, (merc(b[1]) - merc(a[1])) / CELL) * 2)); s = 0
        from forks import dist
        for i in range(n):
            f = (i + .5) / n; x, y = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            s += self.cost[min(self.h - 1, max(0, int((merc(y) - self.v0) / CELL))), min(self.w - 1, max(0, int((x - self.x0) / CELL)))]
        return s / n * dist(a, b)

    def dry_between(self, a, b, free=0.0):
        """Does a straight line touch land, `free` km from its start on?"""
        from forks import dist
        d = dist(a, b); n = max(1, int(d / 0.5))
        return any(i / n * d >= free and self.land.at(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) is not None for i in range(n + 1))

    def tree(self, g):
        """(how far every cell is from cell g over water, where the way there comes from)"""
        from scipy.sparse.csgraph import dijkstra
        if g not in self.trees: self.trees[g] = dijkstra(self.graph, directed=False, indices=g, return_predecessors=True)
        return self.trees[g]

    def far(self, sea, n):
        """Km over water from the point of a sea to cell n; a km close to land counts more."""
        return float(self.tree(self.cell(sea))[0][n])

    def beside(self, p, reach=3):
        """The open water next to a point of the shore, or None."""
        c, r = int((p[0] - self.x0) / CELL), int((merc(p[1]) - self.v0) / CELL)
        near = [(i * i + j * j, (r + i) * self.w + c + j) for i in range(-reach, reach + 1) for j in range(-reach, reach + 1) if 0 <= r + i < self.h and 0 <= c + j < self.w and self.open[r + i, c + j]]
        return min(near)[1] if near else None

    def way(self, start, goal, port=False):
        """The points of the way from a place (a port or the point of a sea) to the point of a sea; None if there is none."""
        g = self.cell(goal); s = self.cell(start)
        if g is None or s is None: return None
        back, cells = self.tree(g)[1], [s]
        while cells[-1] != g:
            n = back[cells[-1]]
            if n < 0: return None
            cells.append(n)
        pts = [list(start), *map(self.point, cells[1:-1] if len(cells) > 2 else []), list(goal)]
        leg = [0.0]
        for a, b in zip(pts, pts[1:]): leg.append(leg[-1] + self.price(a, b))
        kept, i = [pts[0]], 0
        while i < len(pts) - 1:
            j = len(pts) - 1
            while j > i + 1 and (self.price(pts[i], pts[j]) > (leg[j] - leg[i]) * 1.02 + 0.3 or self.dry_between(pts[i], pts[j], 3.0 if port and i == 0 else 0)):
                j = i + max(1, (j - i) * 7 // 8)
            kept.append(pts[j]); i = j
        from build_ways import rounded
        for _ in range(2):
            r = rounded(kept)
            if len(kept) < 3 or any(self.dry_between(a, b, 3.0 if port and k == 0 else 0) for k, (a, b) in enumerate(zip(r, r[1:]))): break
            if self.shore.offences(r, port)[1] > self.shore.offences(kept, port)[1]: break
            kept = r
        return self.eased([[round(x, 3), round(y, 3)] for x, y in kept], port)

    def eased(self, line, port):
        """The line pushed off the land where it still comes too close: the grid is coarser than a strait."""
        from forks import at_km, km_of, nearest
        best, value = line, self.badness(line, port)
        for _ in range(8):
            if value == 0: break
            new = []; end = km_of(best); s = 0.0; stops = [0.0]
            for p, q in zip(best, best[1:]): stops.append(stops[-1] + km_of([p, q]))
            marks = sorted({round(x, 1) for x in stops} | {round(k * 3.0, 1) for k in range(1, int(end / 3)) if self.tight(at_km(best, k * 3.0)[0], port)})
            for s in marks:
                p = at_km(best, s)[0]
                if 0 < s < end - 0.2 and (not port or s > 4) and self.tight(p, port):
                    kx, ky = 111.2 * math.cos(math.radians(p[1])), 111.2
                    p = max(([p[0] + d * math.cos(i * math.pi / 4) / kx, p[1] + d * math.sin(i * math.pi / 4) / ky] for d in (0, 1, 2.5) for i in range(8)), key=lambda q: self.shore.off(*q, 20))
                new.append([round(p[0], 3), round(p[1], 3)])
            got = self.badness(new, port)
            if got >= value and new != best and _ > 3: break
            best, value = (new, got) if got <= value else (best, value)
        return best

    def tight(self, p, port):
        d = self.shore.off(*p, KEEP_KM); return d < (PORT_OFF_KM if port else LANE_KM) and d < 0.75 * self.shore.room(*p)

    def badness(self, line, port):
        on, close = self.shore.offences(line, port); return on * 10 + close
