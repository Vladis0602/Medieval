"""Import the landmark lakes and rivers of a map from Natural Earth (public domain) into map.json (D-254).

What to take is listed in map/<id>/waters_src.json. The result, in map.json:

  "waters": {"lakes":  [{"name", "ring": [[lon, lat], ...]}],
             "rivers": [{"name", "size": 1 or 2, "lines": [[[lon, lat], ...], ...]}]}

Lakes matter to the roads: tools/build_ways.py leads them round. Rivers are only drawn, a road crosses them
on a bridge. The rules of the game know neither. After --write run build_ways.py, build_shores.py, cut_map.py.

Standard library only; the data is downloaded once (pinned release, checked by SHA-256) into a cache folder.
Usage (repo root):  python3 tools/import_waters.py europe_full [--write]
"""
from cut_map import refuse_cut
from import_coast import dp, ring_area_km2
import hashlib, json, math, os, sys, tempfile, urllib.request

URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/"
FILES = {
    "lakes": {"ne_10m_lakes.geojson": "2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9", "ne_10m_lakes_europe.geojson": "b4dd9e7a5edd0d07b54768b5404d1ebe77f80b9d579c85fff65f90cf50369769"},
    "rivers": {"ne_10m_rivers_lake_centerlines.geojson": "bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a", "ne_10m_rivers_europe.geojson": "90712202ac46985812e90840df9acd5101599a9c649868d5bc55ee96c2fedd4c"},
}
TOLERANCE = 0.012     # degrees, as the coast
MANY, RAGGED = 1500, 3   # a shore of more points than this (the Finnish lakes) is drawn this much coarser
SHORTEST = 0.15       # loose river pieces shorter than this are left out (degrees)
JOIN = 0.02           # ends of two pieces this near each other are one river


def load(kind):
    folder = os.path.join(tempfile.gettempdir(), "medieval-natural-earth"); os.makedirs(folder, exist_ok=True); out = []
    for name, sha in FILES[kind].items():
        path = os.path.join(folder, name)
        if not os.path.exists(path):
            with urllib.request.urlopen(URL + name, timeout=120) as r: data = r.read()
            with open(path, "wb") as f: f.write(data)
        with open(path, "rb") as f: data = f.read()
        if hashlib.sha256(data).hexdigest() != sha: sys.exit(f"{path}: not the file expected; delete it and run again")
        out += [q for q in json.loads(data)["features"] if q["geometry"]]
    return out


def pieces(feature, many):
    g = feature["geometry"]
    return g["coordinates"] if g["type"].startswith("Multi") else [g["coordinates"]]


def lakes(src, kx):
    from build_ways import in_rings
    rings = [p[0] for f in load("lakes") for p in pieces(f, "Polygon")]; out = []
    for name, x, y in src:
        found = [r for r in rings if in_rings([r], x, y)]
        if not found: print(f"no lake at {name} {x} {y}"); continue
        ring = max(found, key=len)[:-1]; far = max(range(len(ring)), key=lambda i: math.dist(ring[0], ring[i]))
        tol = TOLERANCE * (RAGGED if len(ring) > MANY else 1); line = dp(ring[:far + 1], tol, kx)[:-1] + dp(ring[far:] + ring[:1], tol, kx)[:-1]
        out.append({"name": name, "ring": [[round(c, 3) for c in q] for q in line]}); print(f"  {name}: {ring_area_km2(line, kx):.0f} km², {len(line)} points")
    return out


def joined(lines):
    """River pieces put end to end."""
    lines = [list(l) for l in lines]; at = 0
    while at < len(lines):
        a = lines[at]; best = None
        for k, b in enumerate(lines):
            if k == at: continue
            for x, y in ((a, b), (a, b[::-1]), (a[::-1], b), (a[::-1], b[::-1])):
                d = math.dist(x[-1], y[0])
                if d < JOIN and (best is None or d < best[0]): best = (d, k, x + y[1:])
        if best: lines[at] = best[2]; lines.pop(best[1]); at -= best[1] < at
        else: at += 1
    return lines


def rivers(src, frame, on_land, kx):
    feats = load("rivers"); out = []; inside = lambda q: frame["lonMin"] <= q[0] <= frame["lonMax"] and frame["latMin"] <= q[1] <= frame["latMax"] and on_land(*q)
    for name, names, size in src:
        runs = []; seen = set()
        for f in feats:
            if f["properties"].get("name") not in names and f["properties"].get("rivernum") not in names: continue
            for line in pieces(f, "LineString"):
                key = (tuple(line[0]), tuple(line[-1]), len(line))
                if key in seen: continue
                seen.add(key); run = []
                for q in [*line, None]:                    # only what lies on the land of the map
                    if q and inside(q): run.append(q[:2])
                    elif len(run) > 1: runs.append(run); run = []
                    else: run = []
        long = lambda l: sum(math.dist(a, b) for a, b in zip(l, l[1:]))
        lines = [dp(l, TOLERANCE, kx) for l in sorted(joined(runs), key=long, reverse=True) if long(l) > SHORTEST]
        if not lines: print(f"no river {name}"); continue
        out.append({"name": name, "size": size, "lines": [[[round(c, 3) for c in q] for q in l] for l in lines]}); print(f"  {name}: {[round(long(l), 1) for l in lines]}")
    return out


def main():
    mid = sys.argv[1]; refuse_cut(mid); path = f"map/{mid}/map.json"
    with open(path, encoding="utf-8") as f: m = json.load(f)
    with open(f"map/{mid}/waters_src.json", encoding="utf-8") as f: src = json.load(f)
    from build_ways import Land
    m.pop("waters", None); land = Land(m); frame = m["background"]["frame"]; kx = land.kx
    m["waters"] = {"lakes": lakes(src["lakes"], kx), "rivers": rivers(src["rivers"], frame, lambda x, y: land.at(x, y) is not None, kx)}
    print(f"{mid}: {len(m['waters']['lakes'])} lakes, {len(m['waters']['rivers'])} rivers, {len(json.dumps(m['waters'])) // 1024} KB")
    if "--write" in sys.argv:
        with open(path, "w", encoding="utf-8") as f: json.dump(m, f, ensure_ascii=False, indent=1)
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
