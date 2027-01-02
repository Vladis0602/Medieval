"""Make a smaller map as a cut-out of a bigger one (D-239), so that both always share the same land.

map/<id>/cut.json names the big map ("from") and the provinces to keep. Provinces (terrain, resource, borders, links),
roads, seas and coast roads are copied unchanged; the rest of the big map's land becomes off-map land for the eye.
Owners, realms and forts are not touched: they are in the scenario files.

Usage (repo root):  python3 tools/cut_map.py [mapId ...] [--check]
Without ids: every map with a cut.json. --check changes nothing and fails if a map.json is out of date.
Run it after every change to the big map; validate_map.py refuses a cut-out that is out of date.
"""
import glob, json, os, sys
from collections import deque


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def text_of(m):
    return json.dumps(m, ensure_ascii=False, indent=1)


def points(rings):
    return [q for r in rings for q in r]


def frame_of(provinces, zones, margin, whole):
    """The part of the world the kept provinces and their seas need, with a margin; drawn at the scale of the whole map,
    so that a road is as long on both."""
    pts = [q for p in provinces for q in points(p["polygon"])] + [[z["lon"], z["lat"]] for z in zones]
    xs, ys = [x for x, _ in pts], [y for _, y in pts]
    return {"lonMin": round(min(xs) - margin, 1), "lonMax": round(max(xs) + margin, 1), "latMin": round(min(ys) - margin, 1), "latMax": round(max(ys) + margin, 1), "pixelDeg": whole["pixelDeg"], "scaleLat": round((whole["latMin"] + whole["latMax"]) / 2, 3)}


def crossing(p, q, axis, limit):
    """Where the edge p-q meets the line; the same point from both sides, so neighbours still share it."""
    p, q = sorted((p, q)); at = (limit - p[axis]) / (q[axis] - p[axis])
    out = [round(p[k] + (q[k] - p[k]) * at, 3) for k in (0, 1)]; out[axis] = limit
    return out


def halve(rings, axis, limit, keep):
    """The rings on one side of a line. A ring that crosses it several times falls into separate pieces."""
    inside = lambda q: (q[axis] - limit) * keep >= 0
    whole, chains = [], []
    for ring in rings:
        n = len(ring); starts = [i for i in range(n) if inside(ring[i]) and not inside(ring[i - 1])]
        if not starts:
            if inside(ring[0]): whole.append(ring)
            continue
        for i in starts:
            chain = [crossing(ring[i - 1], ring[i], axis, limit)]
            while inside(ring[i % n]): chain.append(ring[i % n]); i += 1
            chains.append(chain + [crossing(ring[(i - 1) % n], ring[i % n], axis, limit)])
    # along the line, inside and outside take turns: ends 0-1, 2-3, ... belong together
    ends = sorted(((c[e][1 - axis], k, e) for k, c in enumerate(chains) for e in (0, -1)))
    mate = {}
    for a, b in zip(ends[::2], ends[1::2]): mate[a[1:]] = b[1:]; mate[b[1:]] = a[1:]
    left = set(range(len(chains)))
    while left:
        k, e, ring = min(left), 0, []
        while k in left:
            left.discard(k); ring += chains[k] if e == 0 else chains[k][::-1]
            k, e = mate[(k, -1 if e == 0 else 0)]
        whole.append(ring)
    return whole


def clip(rings, f):
    """The part of a land inside the frame."""
    for axis, limit, keep in ((0, f["lonMin"], 1), (0, f["lonMax"], -1), (1, f["latMin"], 1), (1, f["latMax"], -1)): rings = halve(rings, axis, limit, keep)
    tidy = ([q for i, q in enumerate(r) if q != r[i - 1]] for r in rings)
    return [r for r in tidy if len(r) > 2]


def kept_zones(seas, ids):
    """The sea zones the kept provinces lie on, and those between them on the way from one to another."""
    own = [z["id"] for z in seas["zones"] if set(z["coasts"]) & ids]
    near = {}
    for l in seas["links"]:
        near.setdefault(l["a"], []).append(l["b"]); near.setdefault(l["b"], []).append(l["a"])
    keep = set(own)
    for start in own:
        came, queue = {start: None}, deque([start])
        while queue:
            z = queue.popleft()
            for n in near.get(z, []):
                if n not in came: came[n] = z; queue.append(n)
        for end in own:
            way, z = [], end
            while z is not None and z in came: way.append(z); z = came[z]
            if len([w for w in way if w not in own]) <= 1: keep |= set(way)    # not round the whole continent
    return keep


def cut(big, spec, map_id):
    """The smaller map as a dict."""
    ids = set(spec["provinces"]); by = {p["id"]: p for p in big["provinces"]}
    missing = ids - set(by)
    if missing: raise SystemExit(f"{map_id}: not on the big map: {sorted(missing)}")
    provinces = [{**by[i], "neighbors": [n for n in by[i]["neighbors"] if n["id"] in ids]} for i in spec["provinces"]]
    seas = big["seas"]; keep = kept_zones(seas, ids)
    zones = [{**z, "coasts": [c for c in z["coasts"] if c in ids]} for z in seas["zones"] if z["id"] in keep]
    frame = frame_of(provinces, zones, spec["margin"], big["background"]["frame"])
    off = {}
    for name, rings in [*((p["id"].removeprefix("prov_"), p["polygon"]) for p in big["provinces"] if p["id"] not in ids), *big["background"]["offMap"].items()]:
        if inside := clip(rings, frame): off[name] = inside
    near = lambda pts: any(frame["lonMin"] <= x <= frame["lonMax"] and frame["latMin"] <= y <= frame["latMax"] for x, y in pts)
    rivers = [{**r, "lines": lines} for r in big["waters"]["rivers"] if (lines := [l for l in r["lines"] if near(l)])]
    both = lambda k: all(x in ids or x in keep for x in k.split("|"))
    return {
        "schemaVersion": big["schemaVersion"], "id": map_id, "name": spec["name"],
        "notes": f"Made by tools/cut_map.py out of map/{spec['from']}/map.json: never edit it. {big['notes']}",
        "previewLabelOffsets": spec["previewLabelOffsets"],
        "seas": {**seas, "zones": zones, "links": [l for l in seas["links"] if l["a"] in keep and l["b"] in keep] + spec.get("links", []), "shores": {k: v for k, v in seas["shores"].items() if both(k)}},
        "provinces": provinces,
        "background": {"notes": "Land outside this map, shown for context; everything else is sea.", "frame": frame, "offMap": off},
        "waters": {"lakes": [l for l in big["waters"]["lakes"] if near(l["ring"])], "rivers": rivers},
        "ways": {k: v for k, v in big["ways"].items() if both(k)},
    }


def cut_maps(root="map"):
    return sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(f"{root}/*/cut.json"))


def refuse_cut(map_id):
    """For the tools that draw a map: a cut-out is never drawn itself."""
    if map_id in cut_maps(): raise SystemExit(f"map/{map_id} is a cut-out: change map/{load(f'map/{map_id}/cut.json')['from']}, then run tools/cut_map.py (D-239)")


def made(map_id, root="map"):
    spec = load(f"{root}/{map_id}/cut.json")
    return cut(load(f"{root}/{spec['from']}/map.json"), spec, map_id)


def up_to_date(map_id, root="map"):
    """True for a map of its own, too: only a cut-out can be out of date."""
    if map_id not in cut_maps(root): return True
    return load(f"{root}/{map_id}/map.json") == json.loads(text_of(made(map_id, root)))


if __name__ == "__main__":
    check = "--check" in sys.argv; bad = False
    for mid in [a for a in sys.argv[1:] if not a.startswith("--")] or cut_maps():
        if check:
            ok = up_to_date(mid); bad |= not ok; print(f"{mid}: {'up to date' if ok else 'OUT OF DATE: run tools/cut_map.py'}"); continue
        m = made(mid)
        with open(f"map/{mid}/map.json", "w", encoding="utf-8") as fh: fh.write(text_of(m))
        print(f"wrote map/{mid}/map.json: {len(m['provinces'])} provinces, {len(m['seas']['zones'])} seas, frame {m['background']['frame']}")
    sys.exit(bad)
