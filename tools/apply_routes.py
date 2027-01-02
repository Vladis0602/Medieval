"""Put routes from the route editor (map.html, D-278) on a map.

The editor's "Copy changes" gives a short JSON text; save it as a file. This tool adds it to map/<id>/routes_src.json
and draws just these routes anew: every other line of the map stays as it is. A route with a mistake is refused.
A later rebuild (build_ways.py, build_shores.py) keeps the routes, too.

Usage (repo root):  python3 tools/apply_routes.py changes.json [--write]
                    python3 tools/apply_routes.py europe_full --write        put routes_src.json on the map again
Then: python3 tools/cut_map.py, python3 tools/validate_map.py, python3 tools/build_docs.py. No libraries needed.
"""
import json, math, sys
from cut_map import refuse_cut
from fixed_routes import load, path_of, put

WET_KM = 3           # a road by land may touch this much more water than before: shores are ragged
MOST_POINTS = 400


def check(m, new):
    """What is wrong with the text itself: unknown routes, places off the map, a province's shores in part."""
    out = []; f = m["background"]["frame"]
    seas = m.get("seas", {}); there = {"roads": set(m["ways"]), "lanes": {l["a"] + "|" + l["b"] for l in seas.get("links", [])}, "shores": set(seas.get("shores", {}))}
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    place = lambda p: isinstance(p, list) and len(p) == 2 and all(map(number, p)) and f["lonMin"] - 8 <= p[0] <= f["lonMax"] + 8 and f["latMin"] - 8 <= p[1] <= f["latMax"] + 8
    line = lambda l: isinstance(l, list) and len(l) <= MOST_POINTS and all(map(place, l))
    for kind in there:
        if not isinstance(new.get(kind, {}), dict): return [f"{kind} is no list of routes"]
        for k, v in new.get(kind, {}).items():
            if k not in there[kind]: out.append(f"{kind} {k}: no such route on this map")
            elif kind == "roads": ok = line(v)
            else: ok = isinstance(v, dict) and line(v.get("via", [])) and number(v.get("km")) and v["km"] > 0 and (kind == "lanes" or place(v.get("at")) and line(v.get("land", [])))
            if k in there[kind] and not ok: out.append(f"{kind} {k}: not a line")
    for k in new.get("shores", {}):
        if missing := [o for o in there["shores"] if o.split("|")[0] == k.split("|")[0] and o not in new["shores"]]: out.append(f"shores {k}: {missing} of the same province must be there, too")
    return out


def wet_km(m, key):
    """Km of a road on water."""
    from build_ways import Land, judge
    from forks import km_of
    P = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; a, b = key.split("|"); line = [P[a], *m["ways"][key].get("via", []), P[b]]
    return judge(Land(m), line, a, b)["wet"] * km_of(line)


def main(args):
    from maplib import validate_map
    write = "--write" in args; name = next(a for a in args if not a.startswith("--"))
    new = {"map": name} if not name.endswith(".json") else json.load(open(name, encoding="utf-8"))
    mid = new["map"]
    if not str(mid).replace("_", "").isalnum(): sys.exit("no such map")
    refuse_cut(mid); path = f"map/{mid}/map.json"
    old = json.load(open(path, encoding="utf-8")); src = load(mid)
    if wrong := check(old, new): print("Refused:"); [print("  " + w) for w in wrong]; return 1
    for kind in ("roads", "lanes", "shores"): src[kind].update(new.get(kind, {}))
    m = json.loads(json.dumps(old)); put(m, src)
    strait = {f"{p['id']}|{n['id']}" for p in m["provinces"] for n in p["neighbors"] if n["link"] == "strait"}
    wrong = [f"road {k} runs over water" for k in new.get("roads", {}) if k not in strait and wet_km(m, k) > wet_km(old, k) + WET_KM]
    before = set(validate_map(old)[0]); wrong += [e for e in validate_map(m)[0] if e not in before]
    changed = sum(m["ways"][k] != old["ways"][k] for k in m["ways"]) + sum(v != old["seas"]["shores"][k] for k, v in m["seas"]["shores"].items()) + sum(a != b for a, b in zip(m["seas"]["links"], old["seas"]["links"]))
    print(f"{mid}: {changed} routes change, {sum(len(src[k]) for k in ('roads', 'lanes', 'shores'))} are drawn by hand in all")
    if wrong := [w for w in wrong if "routes_src.json" not in w]:      # that file is only written now
        print("Refused:"); [print("  " + w) for w in wrong]; return 1
    if write:
        for file, data in ((path_of(mid), src), (path, m)):
            with open(file, "w", encoding="utf-8") as f: json.dump(data, f, ensure_ascii=False, indent=1)
        print(f"wrote {path_of(mid)} and {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
