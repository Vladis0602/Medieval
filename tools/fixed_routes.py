"""Routes drawn by hand (D-278): map/<id>/routes_src.json, made in the route editor of map.html.

  "roads":  {"prov_a|prov_b": [[lon, lat], ...]}                     the bends between the two towns
  "lanes":  {"sea_a|sea_b": {"via": [...], "km": 812}}               km: how much the lane counts, as before it was redrawn
  "shores": {"prov_a|sea_b": {"at": [lon, lat], "land": [...], "via": [...], "km": 41}}
            all the shores of a province or none: one port can serve several seas

The tools that draw a map (build_ways.py, build_shores.py, untangle.py, forks.py) take these lines as they are and lead
the others round them. They may only put a point on such a line, where another route joins it.
Moving a bend changes the drawing only. A port that moves gets a coast road of another length, and that counts.
"""
import json, os

SAME_KM = 0.35       # a stored line this near to the one drawn is the same: its points are rounded
EMPTY = {"roads": {}, "lanes": {}, "shores": {}}


def path_of(mid, root="map"): return os.path.join(root, mid, "routes_src.json")


def load(mid, root="map"):
    """The routes drawn by hand for a map; empty for a map without any."""
    if not os.path.exists(path_of(mid, root)): return json.loads(json.dumps(EMPTY))
    with open(path_of(mid, root), encoding="utf-8") as f: return {**EMPTY, **json.load(f)}


def keys_of(src):
    """The keys of all fixed routes; roads, lanes and shores never share one."""
    return frozenset([*src["roads"], *src["lanes"], *src["shores"]])


def part_keys(src):
    """The same as parts of forks.Net."""
    return frozenset([*(("road", k) for k in src["roads"]), *(("lane", k) for k in src["lanes"]), *((kind, k) for k in src["shores"] for kind in ("coast", "sea"))])


def shore_entry(s):
    """A shore as map.json keeps it."""
    return {k: json.loads(json.dumps(s[k])) for k in ("at", "km", "via", "land") if s.get(k)}


def put_lanes(m, src):
    for l in m["seas"]["links"]:
        if f := src["lanes"].get(l["a"] + "|" + l["b"]): l["via"] = [list(p) for p in f["via"]]; l["km"] = f["km"]


def put_km(m, src):
    """The lengths that count in the game; the tools measure them anew."""
    for k, f in src["shores"].items(): m["seas"]["shores"][k]["km"] = f["km"]


def put_road(m, land, key, via):
    """Draw one road: its bends, where it passes the border and what of it lies on water."""
    from build_ways import judge
    P = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; a, b = key.split("|"); j = judge(land, [P[a], *via, P[b]], a, b)
    way = {"border": round(j["border"], 3)}
    if via: way["via"] = [list(p) for p in via]
    spans = [[round(s, 3), round(e, 3)] for s, e in j["spans"] if e - s > 0.004]
    if spans: way["wet"] = spans
    m["ways"][key] = way
    return j


def put(m, src):
    """Set every fixed route in a map, and nothing else."""
    from build_ways import Land
    land = Land(m)
    for k, via in src["roads"].items(): put_road(m, land, k, via)
    if "seas" in m:
        put_lanes(m, src)
        for k, s in src["shores"].items(): m["seas"]["shores"][k] = shore_entry(s)


def problems(m, src):
    """Where a map doesn't follow its fixed routes, for validate_map.py."""
    from forks import nearest
    apart = lambda A, B: max([nearest(p, B)[0] for p in A] + [nearest(p, A)[0] for p in B])
    P = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; seas = m.get("seas", {}); Z = {z["id"]: [z["lon"], z["lat"]] for z in seas.get("zones", [])}
    lanes = {l["a"] + "|" + l["b"]: l for l in seas.get("links", [])}; shores = seas.get("shores", {}); out = []; pairs = []
    for kind, there in (("roads", m.get("ways", {})), ("lanes", lanes), ("shores", shores)):
        out += [f"routes_src.json: {kind} {k} is no route of this map" for k in src[kind] if k not in there]
    for k, via in src["roads"].items():
        if k in m.get("ways", {}): a, b = k.split("|"); pairs.append((k, [P[a], *via, P[b]], [P[a], *m["ways"][k].get("via", []), P[b]]))
    for k, f in src["lanes"].items():
        if k in lanes: a, b = k.split("|"); pairs.append((k, [Z[a], *f["via"], Z[b]], [Z[a], *lanes[k].get("via", []), Z[b]]))
    for k, f in src["shores"].items():
        if k not in shores: continue
        a, z = k.split("|"); s = shores[k]
        for part in (lambda e: [P[a], *e.get("land", []), e["at"]]), (lambda e: [e["at"], *e.get("via", []), Z[z]]): pairs.append((k, part(f), part(s)))
        if s["km"] != f["km"]: out.append(f"shore {k}: its coast road counts {s['km']} km, not the {f['km']} of routes_src.json")
        for other in shores:
            if other.split("|")[0] == a and other not in src["shores"]: out.append(f"routes_src.json: {k} is fixed, but not {other} of the same province")
    out += [f"route {k} is not as drawn in routes_src.json; run tools/apply_routes.py {m['id']} --write (D-278)" for k, want, has in pairs if apart(want, has) > SAME_KM]
    return list(dict.fromkeys(out))
