"""Import a real coastline into map/<id>/shapes_src.json from Natural Earth (public domain).

Replaces the `land` polygons of the shapes source with Natural Earth 1:10m land, cut to the map
frame, simplified, and without islands below a minimum area. Seeds and off-map areas are kept.
Then run tools/build_shapes.py <id> (or the shapes editor) to rebuild the province shapes.

Standard library only. The data file is downloaded once (pinned release, checked by SHA-256)
into a cache folder outside the repo, or read from --source.

Usage (repo root):
  python3 tools/import_coast.py europe [--write] [--source FILE] [--tolerance 0.012] [--min-island-km2 100]
Without --write it only prints what it would do.
"""
import argparse, hashlib, json, math, os, sys, tempfile, urllib.request

NE_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_land.geojson"
NE_SHA256 = "1ac90796408bc6ad6911d69448485d3c4dbf2190370080368a09976e1c9f7416"
NE_NAME = "Natural Earth 1:10m land, v5.1.2 (public domain, naturalearthdata.com)"
TOP_KEYS = ["schemaVersion", "notes", "coastSource", "frame", "channels", "land", "extraSeeds", "offMap"]  # as tools/shapes_server.py
DECIMALS = 2          # same rounding as the shapes editor (0.01 deg)
KM_PER_DEG = 111.32


# ---------- geometry (lon/lat; x distances scaled by cos(mid latitude)) ----------

def ring_area_km2(ring, kx):
    """Absolute area of a closed ring (first point not repeated)."""
    s = 0.0
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        s += x0 * y1 - x1 * y0
    return abs(s) / 2 * kx * KM_PER_DEG ** 2


def dp(points, tol, kx):
    """Douglas-Peucker on an open polyline (endpoints kept), iterative; tol in degrees of latitude."""
    n = len(points)
    if n < 3:
        return list(points)
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        ax, ay = points[i][0] * kx, points[i][1]
        bx, by = points[j][0] * kx, points[j][1]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        best, k = -1.0, -1
        for m in range(i + 1, j):
            px, py = points[m][0] * kx, points[m][1]
            d = abs(dx * (py - ay) - dy * (px - ax)) / length if length else math.hypot(px - ax, py - ay)
            if d > best:
                best, k = d, m
        if best > tol:
            keep[k] = True
            stack += [(i, k), (k, j)]
    return [p for p, f in zip(points, keep) if f]


def simplify_ring(ring, tol, kx):
    """Simplify a closed ring: split it at the point farthest from its first point."""
    if len(ring) < 4:
        return list(ring)
    a = ring[0]
    far = max(range(len(ring)), key=lambda i: ((ring[i][0] - a[0]) * kx) ** 2 + (ring[i][1] - a[1]) ** 2)
    out = dp(ring[:far + 1], tol, kx)[:-1] + dp(ring[far:] + [ring[0]], tol, kx)[:-1]
    return out if len(out) >= 3 else list(ring)


def clip_ring(ring, frame):
    """Sutherland-Hodgman clip of a ring to the frame rectangle. A ring that leaves and re-enters the
    frame comes back as one ring joined along the frame edge; those joins have no area."""
    def clip(pts, inside, cut):
        out = []
        for i, cur in enumerate(pts):
            prev = pts[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cut(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cut(prev, cur))
        return out

    def at_x(x):
        return lambda p, q: (x, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]))

    def at_y(y):
        return lambda p, q: (p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]), y)

    pts = [tuple(p) for p in ring]
    for inside, cut in ((lambda p: p[0] >= frame["lonMin"], at_x(frame["lonMin"])),
                        (lambda p: p[0] <= frame["lonMax"], at_x(frame["lonMax"])),
                        (lambda p: p[1] >= frame["latMin"], at_y(frame["latMin"])),
                        (lambda p: p[1] <= frame["latMax"], at_y(frame["latMax"]))):
        if not pts:
            break
        pts = clip(pts, inside, cut)
    return pts


def tidy(ring):
    """Round to the editor's precision and drop repeated points and straight-line middles."""
    out = []
    for x, y in ring:
        p = [float(round(x, DECIMALS)), float(round(y, DECIMALS))]
        if not out or p != out[-1]:
            out.append(p)
    while len(out) > 1 and out[0] == out[-1]:
        out.pop()
    changed = True
    while changed and len(out) >= 3:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) == 0 and \
                    min(a[0], c[0]) <= b[0] <= max(a[0], c[0]) and min(a[1], c[1]) <= b[1] <= max(a[1], c[1]):
                del out[i]
                changed = True
                break
    return out


def point_in_ring(pt, ring):
    x, y = pt
    inside = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (x1 - x0) * (y - y0) / (y1 - y0):
            inside = not inside
    return inside


# ---------- import ----------

def outer_rings(geojson):
    """Outer rings of every land polygon (Natural Earth land has almost no holes; lakes are a separate layer)."""
    for feat in geojson["features"]:
        g = feat["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]] if g["type"] == "Polygon" else []
        for poly in polys:
            ring = [tuple(p[:2]) for p in poly[0]]
            if len(ring) > 1 and ring[0] == ring[-1]:
                ring.pop()
            yield ring


def import_land(geojson, frame, tol, min_km2):
    """Land rings cut to the frame, largest first: [(ring, area_km2)]."""
    kx = math.cos(math.radians((frame["latMin"] + frame["latMax"]) / 2))
    out = []
    for ring in outer_rings(geojson):
        xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
        if max(xs) < frame["lonMin"] or min(xs) > frame["lonMax"] or max(ys) < frame["latMin"] or min(ys) > frame["latMax"]:
            continue
        if ring_area_km2(ring, kx) < min_km2:
            continue
        cut = tidy(clip_ring(simplify_ring(ring, tol, kx), frame))
        area = ring_area_km2(cut, kx) if len(cut) >= 3 else 0
        if area >= min_km2 / 4:  # drop slivers left at the frame edge
            out.append((cut, area))
    out.sort(key=lambda t: -t[1])
    return out


def name_rings(rings, old_land, seeds):
    """Names for the new polygons: 'mainland' for the largest, an old polygon's name when its middle
    falls inside, else 'isle_' + the nearest seat or off-map area."""
    names, used = [], set()

    def free(base):
        base = base[:36]
        n, k = base, 2
        while n in used:
            n, k = f"{base}_{k}", k + 1
        return n

    for i, (ring, _) in enumerate(rings):
        name = "mainland" if i == 0 else None
        if name is None:
            for old, pts in old_land.items():
                if old in used or old == "mainland" or len(pts) < 3:
                    continue
                cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
                if point_in_ring((cx, cy), ring):
                    name = old
                    break
        if name is None:
            cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
            near = min(seeds, key=lambda s: (s[1] - cx) ** 2 + (s[2] - cy) ** 2)[0]
            name = "isle_" + near.removeprefix("prov_")
        name = free(name)
        used.add(name)
        names.append(name)
    return names


def load_source(path):
    if path:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    cache = os.path.join(tempfile.gettempdir(), "medieval-natural-earth", os.path.basename(NE_URL))
    if not os.path.isfile(cache):
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        print(f"downloading {NE_URL}")
        with urllib.request.urlopen(NE_URL, timeout=120) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != NE_SHA256:
            sys.exit("downloaded file does not match the expected SHA-256; not using it")
        with open(cache, "wb") as fh:
            fh.write(data)
    with open(cache, "rb") as fh:
        data = fh.read()
    if hashlib.sha256(data).hexdigest() != NE_SHA256:
        sys.exit(f"cached file {cache} does not match the expected SHA-256; delete it and run again")
    return json.loads(data)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("map_id")
    ap.add_argument("--write", action="store_true", help="write the new land polygons into shapes_src.json")
    ap.add_argument("--source", help="a Natural Earth land GeoJSON file instead of the pinned download")
    ap.add_argument("--tolerance", type=float, default=0.012, help="simplification in degrees of latitude (default 0.012, about 1.3 km)")
    ap.add_argument("--min-island-km2", type=float, default=100, help="drop islands smaller than this (default 100 km²)")
    a = ap.parse_args(argv)

    src_path = f"map/{a.map_id}/shapes_src.json"
    with open(src_path, encoding="utf-8") as fh:
        src = json.load(fh)
    with open(f"map/{a.map_id}/map.json", encoding="utf-8") as fh:
        provinces = json.load(fh)["provinces"]
    frame = src["frame"]
    rings = import_land(load_source(a.source), frame, a.tolerance, a.min_island_km2)
    seeds = [(p["id"], p["lon"], p["lat"]) for p in provinces] + \
            [(name, s[0], s[1]) for name, pts in src["offMap"].items() for s in pts]
    names = name_rings(rings, src["land"], seeds)

    print(f"{len(rings)} land polygons, {sum(len(r) for r, _ in rings)} points "
          f"(was {len(src['land'])} polygons, {sum(len(v) for v in src['land'].values())} points)")
    for n, (r, area) in zip(names, rings):
        print(f"  {n:<28} {len(r):>5} points  {area:>10.0f} km²")
    if a.write:
        src["land"] = {n: r for n, (r, _) in zip(names, rings)}
        whole = lambda v: int(v) if float(v).is_integer() else v
        src["coastSource"] = {"data": NE_NAME, "tool": "tools/import_coast.py",
                              "toleranceDeg": whole(a.tolerance), "minIslandKm2": whole(a.min_island_km2)}
        # the same text format as the shapes editor and helper (key order, indent=1, floats, no trailing newline)
        ordered = {k: src[k] for k in TOP_KEYS if k in src}
        with open(src_path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(json.dumps(ordered, ensure_ascii=False, indent=1))
        print(f"wrote {src_path}; now run: python3 tools/build_shapes.py {a.map_id} --write")


if __name__ == "__main__":
    main()
