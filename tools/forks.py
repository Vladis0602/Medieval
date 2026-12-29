"""Routes that leave one place almost together share one line and fork (D-250).

Two routes from the same town, or from the same point at sea, that start in nearly the same direction or later run
side by side look like one smeared line. The one then follows the other for a while and turns off where the two would
be well apart anyway: as with untangle.py (D-237), but for routes that are close, not only for those that cross.
Only the drawing changes, except the length of a coast road (as before) and of a sea lane, which are measured along their lines.

build_shores.py --write runs it after untangle.py; validate_map.py refuses a map with routes that are too close.
"""
import math
from bisect import bisect_left

SPREAD = 0.42         # two routes must be this far apart, against the way since they parted (0.42: about 24 degrees) ...
LOOK_KM = (20, 40)    # ... measured this far on, or at SHARE of the shorter one
SHARE = 0.6
SHORT_KM = 18         # a route with less than this left is too short to matter
APART_KM = 6          # and from there on they never come nearer than this
FORK_OK = 12          # pairs less close than this pass: there was no better place to fork
SAME_KM = 0.8         # nearer than this is one line
STEP_KM = 3
CROSSED = 150         # what a crossing counts, in km too close


def scale(p):
    """Km per degree of longitude and latitude around a point."""
    return 111.2 * math.cos(math.radians(p[1])), 111.2


def dist(p, q):
    kx, ky = scale(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2))
    return math.hypot((p[0] - q[0]) * kx, (p[1] - q[1]) * ky)


def km_of(line):
    return sum(dist(p, q) for p, q in zip(line, line[1:]))


def at_km(line, s):
    """(the point s km along a line, the index of the segment it is on)"""
    for i, (p, q) in enumerate(zip(line, line[1:])):
        d = dist(p, q)
        if s <= d and d: return [p[0] + (q[0] - p[0]) * s / d, p[1] + (q[1] - p[1]) * s / d], i
        s -= d
    return list(line[-1]), len(line) - 2


def nearest(p, line):
    """(how far a point is from a line in km, how far along the line that is)"""
    kx, ky = scale(p); best = (1e9, 0.0); done = 0.0
    for a, b in zip(line, line[1:]):
        ax, ay, bx, by = (a[0] - p[0]) * kx, (a[1] - p[1]) * ky, (b[0] - p[0]) * kx, (b[1] - p[1]) * ky
        dx, dy = bx - ax, by - ay; n = dx * dx + dy * dy
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / n)) if n else 0.0
        d = math.hypot(ax + dx * t, ay + dy * t); ln = math.sqrt(n)
        if d < best[0]: best = (d, done + ln * t)
        done += ln
    return best


def flat(line, at):
    """A line in km around a point: much faster to measure with than degrees."""
    kx, ky = scale(at); return [((x - at[0]) * kx, (y - at[1]) * ky) for x, y in line]


def marks(line):
    """The km along a flat line at each of its points."""
    out = [0.0]
    for (ax, ay), (bx, by) in zip(line, line[1:]): out.append(out[-1] + math.hypot(bx - ax, by - ay))
    return out


def spot(line, km, s):
    i = min(max(bisect_left(km, s), 1), len(line) - 1); d = km[i] - km[i - 1]; t = min(1.0, (s - km[i - 1]) / d) if d else 0.0
    (ax, ay), (bx, by) = line[i - 1], line[i]
    return ax + (bx - ax) * t, ay + (by - ay) * t


def off_line(p, line):
    """How far a point is from a flat line."""
    px, py = p; best = 1e18; ax, ay = line[0]; ax -= px; ay -= py
    for bx, by in line[1:]:
        bx -= px; by -= py; dx = bx - ax; dy = by - ay; n = dx * dx + dy * dy
        t = -(ax * dx + ay * dy) / n if n else 0.0
        if t < 0: t = 0.0
        elif t > 1: t = 1.0
        x = ax + dx * t; y = ay + dy * t; d = x * x + y * y
        if d < best: best = d
        ax, ay = bx, by
    return math.sqrt(best)


def shared(A, B, km):
    """How far along flat line A the two lines, that start at one place, are one. A stretch of a km or three is only a narrow fork."""
    i = 0
    while i + 1 < min(len(A), len(B)) and A[i + 1] == B[i + 1]: i += 1
    s, end = float(int(km[i])), km[-1]
    while s + 1 <= end and off_line(spot(A, km, s + 1), B) < SAME_KM * (0.35 if s < 1 else 1): s += 1
    return s if s > 3 else 0.0


def closeness(A, B):
    """0 for two routes from one place that are well apart, else how badly they aren't."""
    at = A[0]; A, B = flat(A, at), flat(B, at); km, other = marks(A), marks(B)
    if km[-1] > other[-1]: A, B, km = B, A, other
    f = shared(A, B, km); end = km[-1]; left = end - f
    if left < SHORT_KM: return 0.0
    bad = 0.0
    for look in sorted({min(k, SHARE * left) for k in LOOK_KM}):
        d = off_line(spot(A, km, f + look), B)
        if d < SPREAD * look: bad += look - d / SPREAD
    s = f + look + STEP_KM
    while s < end:
        d = off_line(spot(A, km, s), B)
        if d < APART_KM: bad += STEP_KM; s += STEP_KM
        else: s += STEP_KM * max(1, math.ceil((d - APART_KM) / STEP_KM))        # it can't come near sooner
    return bad


def follow_to(A, B, fork, on):
    """Route A along B for `fork` km, then straight over to its own line, `on` km along it."""
    x, j = at_km(B, fork); y, i = at_km(A, on)
    out = []
    for p in [*B[:j + 1], x, y, *A[i + 1:]]:
        p = [round(c, 3) for c in p]
        if not out or p != out[-1]: out.append(p)
    return out


def between(line, s, e):
    """The part of a line from km s to km e."""
    (a, i), (b, j) = at_km(line, s), at_km(line, e); out = [a, *line[i + 1:j + 1], b]
    return [q for k, q in enumerate(out) if not k or q != out[k - 1]]


def cross_count(line, others):
    from untangle import cuts
    return sum(len(cuts(line, o)) for o in others)


def quick(f, grid=0.005):
    """Look a place up once: the same answer for places in one cell of about half a km."""
    known = {}
    def g(x, y, *more):
        key = (round(x / grid), round(y / grid), *more)
        if key not in known: known[key] = f(key[0] * grid, key[1] * grid, *more)
        return known[key]
    return g


class Net:
    """The routes of a map as parts from place to place: roads, coast roads (town to port), sea routes (port to sea) and lanes."""

    def __init__(self, m, water=None, fixed=frozenset()):
        from build_ways import Land
        self.m = m; self.land = Land(m); self.water = water; self.fixed = fixed; self.parts = {}; self.ends = {}; self.known = {}; self.boxes = {}; self.ports = {}
        P = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; self.links = {f"{p['id']}|{n['id']}": n for p in m["provinces"] for n in p["neighbors"]}
        for k, w in m.get("ways", {}).items():
            a, b = k.split("|"); self._add(("road", k), a, b, [P[a], *w.get("via", []), P[b]])
        seas = m.get("seas", {}); Z = {z["id"]: [z["lon"], z["lat"]] for z in seas.get("zones", [])}
        shores = seas.get("shores", {})
        for k, s in shores.items():             # one port, one road to the town, and a route to each of its seas (D-253)
            a, z = k.split("|"); port = f"port {a} {s['at'][0]} {s['at'][1]}"
            if port not in self.ports: self._add(("coast", k), a, port, [P[a], *s.get("land", []), s["at"]])
            self.ports.setdefault(port, []).append(k)
            self._add(("sea", k), port, z, [s["at"], *s.get("via", []), Z[z]])
        for l in seas.get("links", []):
            if "stubs" not in l: self._add(("lane", l["a"] + "|" + l["b"]), l["a"], l["b"], [Z[l["a"]], *l.get("via", []), Z[l["b"]]])

    def _add(self, key, a, b, line):
        self.parts[key] = [[float(x), float(y)] for x, y in line]; self.ends[key] = (a, b)

    def out_of(self, key, place, line=None):
        """A part's line, read from one of its ends."""
        line = line or self.parts[key]
        return line if self.ends[key][0] == place else line[::-1]

    def at(self, place):
        return sorted(k for k, e in self.ends.items() if place in e)

    def close(self, place, a, b):
        """closeness() of two parts as they lie now, kept until one of them changes."""
        key = (place, a, b) if a < b else (place, b, a)
        if key not in self.known: self.known[key] = closeness(self.out_of(a, place), self.out_of(b, place))
        return self.known[key]

    def change(self, key, line):
        self.parts[key] = line; self.known = {k: v for k, v in self.known.items() if key not in k[1:]}

    def pairs(self):
        """Every two parts from one place that are too close: [(how badly, place, part, part)], the worst first."""
        out = []
        for place in sorted({e for es in self.ends.values() for e in es}):
            ks = self.at(place)
            for i, a in enumerate(ks):
                for b in ks[i + 1:]:
                    c = self.close(place, a, b)
                    if c > 0: out.append((c, place, a, b))
        return sorted(out, reverse=True)

    def trouble(self, key, line=None, enough=1e9):
        """How badly a part lies (with this line): too close to others from its two places, or across other routes. Counted up to `enough`."""
        now = line is None; line = line or self.parts[key]; bad = 0.0
        for place in self.ends[key]:
            mine = self.out_of(key, place, line)
            for k in self.at(place):
                if k != key: bad += self.close(place, key, k) if now else closeness(mine, self.out_of(k, place))
                if bad >= enough: return bad
        return bad + CROSSED * self.crossing(key, line)

    def crossing(self, key, line=None):
        """How often a part cuts other routes."""
        line = line or self.parts[key]; crossed = []
        box = lambda l: (min(p[0] for p in l), min(p[1] for p in l), max(p[0] for p in l), max(p[1] for p in l)); A = box(line)
        for k, l in self.parts.items():
            if k == key or {k[0], key[0]} in ({"road", "lane"}, {"road", "sea"}): continue        # a crossing and a ship's way may meet: one strait, two ways
            if self.boxes.get(k, (None,))[0] is not l: self.boxes[k] = (l, box(l))
            B = self.boxes[k][1]
            if A[0] <= B[2] and B[0] <= A[2] and A[1] <= B[3] and B[1] <= A[3]: crossed.append(l)
        return cross_count(line, crossed)

    def fits(self, key, line):
        """Does a part keep to its land, or to the water, as well as it does now?"""
        from build_ways import judge
        old, (kind, k) = self.parts[key], key; a, b = k.split("|")
        if kind == "road":
            j, was = judge(self.land, line, a, b), judge(self.land, old, a, b)
            return j["astray"] <= max(0.012, was["astray"]) + 0.004 and j["wet"] <= max(0.004, was["wet"]) + 0.006
        if kind == "coast":
            from build_shores import stray
            return stray(self.land, line, a) <= stray(self.land, old, a) + 0.01
        return self.water is not None and self.water.fine(line, kind == "sea", old)

    def fork(self, place, a, b):
        """Let one of two parts follow the other for a while. True if that made things better."""
        best = None
        for x, y in ((a, b), (b, a)):
            if x in self.fixed: continue            # drawn by hand (fixed_routes.py)
            if x[0] == "road" and self.links[x[1]]["link"] == "strait" and y[0] == "coast": continue
            X, Y = self.out_of(x, place), self.out_of(y, place); lx, ly = km_of(X), km_of(Y); now = self.trouble(x); options = []
            short = min(lx, ly)
            for fork in sorted(k for k in {8, 15, 24, 34, 46, 60, 80, 105, 140, 180, 230, 290, 360, 20, 175, 200, short - 18, short - 30, short - 45} if 6 < k < short - 5):
                x0 = nearest(at_km(Y, fork)[0], X)[1]                       # where X is beside the fork
                for on in sorted({2, 4, 8, 16, 30, 55, lx - x0 - 2}):
                    if on < 2 or x0 + on > lx - 1: continue
                    new = follow_to(X, Y, fork, x0 + on); longer = km_of(new) - lx
                    if longer > max(12, 0.12 * lx): continue
                    extra = 0.12 * max(0, longer) + 0.015 * fork
                    options.append((closeness(new, Y) + extra, extra, new))
            for least, extra, new in sorted(options, key=lambda o: o[0])[:45]:
                line = new if self.ends[x][0] == place else new[::-1]; limit = now - 0.5 + (min(0, best[0] + 0.5) if best else 0)
                if least >= limit: break
                value = self.trouble(x, line, limit - extra) + extra
                if value < limit and self.fits(x, line): best = (value - now, x, line)
        if best: self.change(best[1], best[2])
        return best is not None

    def gather(self):
        """Fork every pair that is too close; returns the pairs left. Where that got stuck, the routes of that place start anew
        from the lines they had, the worst pair first, and the better outcome stays."""
        first = dict(self.parts); self.land.at = quick(self.land.at)
        if self.water: self.water.off = quick(self.water.off)
        self.settle()
        tried = set()
        while True:
            left = [p for p in self.pairs() if p[0] > FORK_OK and p[1:] not in tried]
            if not left: return self.pairs()
            _, place, a, b = left[0]; tried.add((place, a, b)); best = (self.total(), dict(self.parts))
            for again in ({a, b}, set(self.at(place))):
                self.parts = {**best[1], **{k: first[k] for k in again}}; self.known = {}
                if not self.fork(place, a, b): self.parts = best[1]; continue
                self.settle({(e, k) for k in again for e in self.ends[k]}); now = self.total()
                if now < best[0] - 1: best = (now, dict(self.parts))
            self.parts = best[1]; self.known = {}

    def total(self):
        return sum(p[0] for p in self.pairs()) + CROSSED * sum(self.crossing(k) for k in self.parts) / 2

    def settle(self, only=None, tries=600):
        stuck = set(); moved = False
        for _ in range(tries):
            todo = [p for p in self.pairs() if p[1:] not in stuck and (only is None or any((p[1], k) in only for k in p[2:]))]
            if not todo:
                if not moved: break
                stuck = set(); moved = False; continue      # what others did since may have made room
            _, place, a, b = todo[0]
            if not self.fork(place, a, b): stuck.add((place, a, b)); continue
            stuck = {s for s in stuck if not {a, b} & {s[1], s[2]}}; moved = True

    def sea_cuts(self):
        """The routes at sea that cut through each other: [(part, part)], lanes last in a pair (D-253)."""
        from untangle import cuts
        ks = sorted((k for k in self.parts if k[0] in ("sea", "lane")), key=lambda k: (k[0] == "lane", k)); box = {}
        for k in ks: xs, ys = zip(*self.parts[k]); box[k] = min(xs), min(ys), max(xs), max(ys)
        over = lambda a, b: box[a][0] <= box[b][2] and box[b][0] <= box[a][2] and box[a][1] <= box[b][3] and box[b][1] <= box[a][3]
        return [(a, b) for i, a in enumerate(ks) for b in ks[i + 1:] if over(a, b) and cuts(self.parts[a], self.parts[b])]

    def weave(self):
        """Where two routes at sea still cut through each other the one joins the other for a stretch and leaves it again: a
        junction, no crossing (D-253). Returns the pairs left."""
        from untangle import cuts
        for pair in self.sea_cuts():
            options = []
            for a, b in (pair, pair[::-1]):
                if a in self.fixed: continue
                A, B = self.parts[a], self.parts[b]; found = cuts(A, B)
                if not found: break
                lb = km_of(B); la = km_of(A); p = found[0][3]; s, t = nearest(p, A)[1], nearest(found[-1][3], B)[1]; e = nearest(found[-1][3], A)[1]
                shared_end = set(self.ends[a]) & set(self.ends[b])
                for end in shared_end:                      # they end at one place anyway: stay together from there on
                    X, Y = self.out_of(a, end), self.out_of(b, end); far = nearest(p, Y)[1]; x = nearest(p, X)[1]
                    for on in (0.5, 5, 15, 30):
                        if x + on < la - 1: line = follow_to(X, Y, max(1, far), x + on); options.append((a, line if self.ends[a][0] == end else line[::-1], b, B))
                for off in (12, 25, 40, 60):
                    for along in (12, 25, 40):
                        for way in (1, -1):
                            t0, t1 = t - way * along / 2, t + way * along / 2
                            if s - off < 1 or e + off > la - 1 or min(t0, t1) < 1 or max(t0, t1) > lb - 1: continue
                            r = lambda pts: [[round(c, 3) for c in q] for q in pts]; lo, hi = min(t0, t1), max(t0, t1); stretch = r(between(B, lo, hi))
                            options.append((a, r([*between(A, 0, s - off), *stretch[::way], *between(A, e + off, la)]), b, r([*between(B, 0, lo), *stretch[1:-1], *between(B, hi, lb)])))
            best = None
            for k, line, o, other in options:
                if not self.fits(k, line): continue
                was = self.parts[k], self.parts[o]; self.parts[k], self.parts[o] = line, other; left = len(self.sea_cuts())
                value = (left, sum(closeness(self.out_of(k, e, line), self.out_of(x, e)) for e in self.ends[k] for x in self.at(e) if x != k) + max(0, km_of(line) - km_of(was[0])))
                self.parts[k], self.parts[o] = was
                if best is None or value < best[0]: best = (value, k, line, o, other)
            if best and best[0][0] < len(self.sea_cuts()): self.change(best[1], best[2]); self.change(best[3], best[4])
        return self.sea_cuts()

    def store(self):
        """Write the lines back into the map."""
        from build_ways import judge
        m = self.m; r = lambda pts: [[round(x, 3), round(y, 3)] for x, y in pts]; Z = {}
        for (kind, k), line in self.parts.items():
            mid = r(line[1:-1]); a, b = k.split("|")
            if kind == "road":
                w = m["ways"][k]
                if mid == w.get("via", []): continue
                w.pop("via", None); w.pop("wet", None); j = judge(self.land, line, a, b); w["border"] = round(j["border"], 3)
                if mid: w["via"] = mid
                spans = [[round(s, 3), round(e, 3)] for s, e in j["spans"] if e - s > 0.004]
                if spans: w["wet"] = spans
            elif kind == "lane":
                next(l for l in m["seas"]["links"] if (l["a"], l["b"]) == (a, b))["via"] = mid
            else:
                name = "land" if kind == "coast" else "via"
                for one in self.ports[self.ends[kind, k][1]] if kind == "coast" else [k]:
                    s = m["seas"]["shores"][one]; s.pop(name, None)
                    if mid: s[name] = mid
                    if kind == "coast": s["km"] = max(1, round(km_of(line)))
