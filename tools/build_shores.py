"""Find where each sea route meets the land (D-220): the place of the port icon and a line over water to the sea.

For every province on a sea zone this tool takes the point on its own shore nearest its town (D-241), with the
shortest way over water from there to the zone's point. A long way round counts a little against a point. A province
on several seas has one port for all of them, or ports at least PORTS_KM apart where its coasts face different ways
(D-253). It stores in map.json:

  "seas": {..., "shores": {"prov_a|sea_b": {"at": [lon, lat], "via": [[lon, lat], ...], "land": [[lon, lat], ...], "km": 41}}}

at: the point on the shore. via: the bends between it and the zone's point, if there are any.
Routes of one province with the same `at` start at one port; their `land` and `km` are the same.
land: the bends of the coast road, from the town to the shore inside the province (D-221). km: its length.
Armies march along the coast road and can hold it, so km counts in the game. Sailing times stay as they are.

Usage (repo root):  python3 tools/build_shores.py europe_full [--write]
Then the lines are led off the land (sea_ways.py) and routes that are too close share a stretch (forks.py, D-250).
Run it after tools/build_shapes.py (the shapes editor does). Needs numpy and scipy, like that tool. validate_map.py checks the result.
"""
from cut_map import refuse_cut
import json, math, os, sys
from itertools import permutations
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_ways import Land, find_way, in_rings, rounded, walk
from fixed_routes import keys_of, load, part_keys, put_km, put_lanes, shore_entry
from forks import dist
from untangle import crossings, cuts, lines_of, untangle

STEP = 0.02          # how closely a line is checked for land, degrees
LEAVE = 0.06         # the first stretch from the shore isn't checked: the shore itself is ragged
SEA = 0.2            # what a way over water counts against one over land: ports lie near their town (D-241)
CLOSE_TOWN = 0.22    # ... but not on top of it: the city and its armies stand there
INLET_KM = 12        # a coast road may cross a creek this wide in all: nobody sees that on the map
NEXT_TO_TOWN = 0.13   # and never this near, if there is another place: the road needs room for a fort
CLOSE_BORDER = 0.1   # nor at the border, where it could belong to either province
ACROSS = 3           # water or foreign land between the town and its port counts this many times: the road goes round it
PORTS_KM = 60        # two ports of one province are at least this far apart, else it has one for both seas (D-253)
ONE_MORE = 0.11      # what a second port must gain, in degrees, before a province gets one
ELSEWHERE = 0.2      # a port whose sea route crosses another looks for a place at least this far away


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


def same_port(shores, key):
    """The routes that start at the port of this one, itself among them (D-253)."""
    pid = key.split("|")[0]; return [k for k in shores if k.split("|")[0] == pid and shores[k]["at"] == shores[key]["at"]]


def splits(zones):
    """Every way to share out some seas among ports."""
    if not zones: yield []; return
    first, rest = zones[0], zones[1:]
    for s in splits(rest):
        yield [[first], *s]
        for i in range(len(s)): yield [*s[:i], [first, *s[i]], *s[i + 1:]]


class Ports:
    """Where the ports of each province go: near the town, not far round to the seas they serve, and no two of one
    province within PORTS_KM of each other. One port serves several seas where a second would gain little (D-253)."""

    def __init__(self, m, land, src=None):
        self.drawn = (src or {}).get("shores", {})       # fixed by hand (fixed_routes.py)
        self.fixed = keys_of({"roads": {}, "lanes": {}, **(src or {}), "shores": self.drawn}); land.corners = land.corners or shore_points(m); self.m, self.land, self.scores, self.wet = m, land, {}, {}
        self.by = {p["id"]: p for p in m["provinces"]}; self.sea = {z["id"]: (z["lon"], z["lat"]) for z in m["seas"]["zones"]}
        self.shore, self.border = land.corners
        for pid, p in self.by.items():
            self.shore[pid] = [v for v in self.shore[pid] if self.far(v, (p["lon"], p["lat"])) >= NEXT_TO_TOWN] or self.shore[pid]

    def far(self, a, b): return math.hypot((a[0] - b[0]) * self.land.kx, a[1] - b[1])

    def score(self, pid, v):
        if (pid, v) not in self.scores:
            p = self.by[pid]; town = (p["lon"], p["lat"]); d = self.far(v, town)
            self.scores[pid, v] = d + 3 * max(0, CLOSE_TOWN - d) + (0.15 if any(self.far(v, e) < CLOSE_BORDER for e in self.border[pid]) else 0) + ACROSS * d * stray(self.land, [town, v], pid)
        return self.scores[pid, v]

    def sail(self, v, z):
        """The way over water from a point of the shore to a sea, in degrees; dearer close to land."""
        if v not in self.wet: self.wet[v] = self.land.water.beside(v)
        return 1e6 if self.wet[v] is None else min(1e6, self.land.water.far(self.sea[z], self.wet[v]) / 111.2)

    def choose(self, pid, zones, gone=(), others=(), split=True):
        """[(point, its seas)], or None. gone: [(point, how far to stay away)]; others: ports of the province that stay."""
        vs = [v for v in self.shore[pid] if all(self.far(v, g) >= d for g, d in gone) and all(dist(v, o) >= PORTS_KM for o in others)]
        best = None; land = {v: self.score(pid, v) for v in vs}; at_sea = {z: {v: SEA * self.sail(v, z) for v in vs} for z in zones}
        for blocks in splits(zones) if split else [[list(zones)]]:
            cost = [{v: len(b) * land[v] + sum(at_sea[z][v] for z in b) for v in vs} for b in blocks]; ranked = [sorted(vs, key=lambda v: (c[v], v)) for c in cost]
            for order in permutations(range(len(blocks))) if len(blocks) > 1 else [(0,)]:
                for first in ranked[order[0]][:1 if len(blocks) == 1 else 60]:
                    got = {order[0]: first}
                    for i in order[1:]:
                        v = next((v for v in ranked[i] if all(dist(v, o) >= PORTS_KM for o in got.values())), None)
                        if v is None: break
                        got[i] = v
                    if len(got) < len(blocks): continue
                    total = sum(cost[i][v] for i, v in got.items()) + ONE_MORE * (len(blocks) - 1)
                    if best is None or total < best[0] - 1e-9: best = (total, [(got[i], blocks[i]) for i in range(len(blocks))])
        return best[1] if best and best[0] < 1e5 else None

    def entries(self, pid, zones, gone=(), others=(), split=True):
        """The shores of a province towards these seas, {key: entry}: the first places whose routes stay off the land."""
        gone, best = list(gone), None
        for _ in range(8):
            ports = self.choose(pid, zones, gone, others, split)
            if not ports: break
            ways = {z: self.land.water.way(v, self.sea[z], True) for v, b in ports for z in b}
            dry = {v: sum(self.land.water.shore.offences(ways[z], True)[0] if ways[z] else 1e9 for z in b) for v, b in ports}
            if best is None or sum(dry.values()) < best[0]: best = (sum(dry.values()), ports, ways)
            if not best[0]: break
            gone += [(v, 0.02) for v, d in dry.items() if d]
        if not best or best[0] >= 1e9: return {}
        out = {}
        for v, b in best[1]:
            at = [round(c, 3) for c in v]; road, km = coast_road(self.land, self.by[pid], v)
            for z in b:
                e = out[f"{pid}|{z}"] = {"at": at, "km": km}; way = best[2][z]
                if len(way) > 2: e["via"] = [[round(c, 3) for c in q] for q in way[1:-1]]
                if road: e["land"] = [[round(c, 3) for c in q] for q in road]
        return out

    def all(self):
        """Every shore of the map in the order of its seas, and the coasts without a way over water."""
        seas = {}; got = {}
        for z in self.m["seas"]["zones"]:
            for pid in z["coasts"]: seas.setdefault(pid, []).append(z["id"])
        for pid, zones in seas.items():
            mine = {k: shore_entry(s) for k, s in self.drawn.items() if k.split("|")[0] == pid}
            got.update(mine or self.entries(pid, zones))
        keys = [f"{pid}|{z['id']}" for z in self.m["seas"]["zones"] for pid in z["coasts"]]
        return {k: got[k] for k in keys if k in got}, [k for k in keys if k not in got]


def one_road(shores):
    """One port has one road to its town: the first of its seas says which."""
    for key in shores:
        for k in same_port(shores, key)[1:]:
            shores[k].pop("land", None); shores[k].update({x: shores[key][x] for x in ("km", "land") if x in shores[key]})


def settle(m, shores, ports, tries=4):
    """Fork the routes (untangle.py). Where a sea route still crosses another route, its port moves to a place from where it doesn't."""
    gone = {}
    for _ in range(tries):
        plain = json.loads(json.dumps(m)); plain["seas"]["shores"] = json.loads(json.dumps(shores))
        forked, left = untangle(plain, ports.land, ports.fixed)
        if not left: break
        moved = False; L = lines_of(plain)
        for pair in left:
            options = []
            for key in [k for k in pair if k in shores and k not in ports.drawn]:
                group = same_port(shores, key); pid = key.split("|")[0]; now = shores[key]; ban = list(gone.get(key, []))
                others = {tuple(e["at"]) for k, e in shores.items() if k.split("|")[0] == pid and k not in group}
                for _ in range(4):
                    ban.append((now["at"], ELSEWHERE)); new = ports.entries(pid, [k.split("|")[1] for k in group], ban, others, split=False)
                    if not new: break
                    now = new[key]; mine = lines_of({**plain, "ways": {}, "seas": {**plain["seas"], "shores": new}})
                    hits = sum(bool(cuts(line, l)) for line in mine.values() for k, l in L.items() if k not in group and pid not in k.split("|")) + bool(cuts(mine[key], L[pair[pair[0] == key]]))
                    options.append((hits, now["km"], key, new, list(ban)))
                    if not hits: break
            if options:
                _, _, key, new, ban = min(options, key=lambda o: o[:3])
                for k in new: gone[k] = ban
                shores = {**shores, **new}; moved = True; print(f"  {key}: moved to {new[key]['at']}, its route crossed another")
                break
        if not moved: break
    one_road(plain["seas"]["shores"]); m.update(plain)
    return forked, left


if __name__ == "__main__":
    from forks import FORK_OK, Net
    from sea_ways import Shore, Water
    mid = sys.argv[1]; refuse_cut(mid); path = f"map/{mid}/map.json"
    m = json.load(open(path, encoding="utf-8")); src = load(mid)
    if "seas" not in m: sys.exit(f"{mid}: no seas")
    land = Land(m); land.water = water = Water(m, land, Shore(m, land)); place = {z["id"]: [z["lon"], z["lat"]] for z in m["seas"]["zones"]}
    for l in m["seas"]["links"]:                 # the lanes between the seas (D-250)
        way = water.way(place[l["a"]], place[l["b"]])
        if way: l["via"] = way[1:-1]
        elif l["a"] + "|" + l["b"] not in src["lanes"]: print(f"{mid}: no way over water from {l['a']} to {l['b']}: a closed strait? Open it with `channels` in shapes_src.json")
    put_lanes(m, src)
    ports = Ports(m, land, src); shores, lost = ports.all()
    town = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}
    off = [(k, round(w)) for k, e in shores.items() if (w := wet_km(land, town, k, e)) > INLET_KM]
    km = sorted(e["km"] for e in shores.values())
    print(f"{mid}: coast roads {km[0]} to {km[-1]} km, middle {km[len(km) // 2]}; more than {INLET_KM} km outside their province: {off or 'none'}")
    print(f"{mid}: {len(shores)} routes to {len({(k.split('|')[0], *e['at']) for k, e in shores.items()})} ports; no way over water: {lost or 'none'}")
    if "--write" in sys.argv:
        forked, left = settle(m, shores, ports)
        net = Net(m, water.shore, part_keys(src)); before = len(net.pairs()); near = net.gather(); cut = net.weave(); near = net.pairs(); net.store(); put_km(m, src)
        print(f"{mid}: {len(forked)} routes fork instead of crossing; still crossing: {crossings(m) or 'none'}")
        print(f"{mid}: routes at sea that cut through each other: {cut or 'none'}")
        print(f"{mid}: routes too close to each other: {before} pairs, now {len(near)}: {[(round(c), a[1], b[1]) for c, _, a, b in near if c > FORK_OK] or 'none worth forking'}")
        json.dump(m, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"wrote {path}")
