"""Shared loading and validation for map + scenario data. Used by validate_map.py and build_docs.py."""
import glob, json, math, os
from collections import defaultdict
from collections import deque

_HERE = os.path.dirname(os.path.abspath(__file__))
TERRAIN_FILE = os.path.join(_HERE, "..", "engine", "data", "terrain.json")

LINKS = {"land", "pass", "strait"}
TERRAIN = {"plains", "forest", "hills", "mountains", "marsh", "steppe"}  # must match terrain.json
RESOURCES = {"gold", "grain", "timber", "iron", "horses"}
UNITS = {"levy_spearmen", "levy_bowmen", "men_at_arms", "crossbowmen", "light_cavalry", "knights",
         "battering_ram", "trebuchet"}


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


T = load_json(TERRAIN_FILE)
_DATA = os.path.join(_HERE, "..", "engine", "data")
CULTURES = set(load_json(os.path.join(_DATA, "names.json"))["cultures"])  # each has names for generated characters (D-128)
TRAITS = load_json(os.path.join(_DATA, "traits.json"))["traits"]
FEATURES = {k for k in T["features"] if k != "notes"}


def climate(p):
    """Climate zone id from the province's explicit 'climate' or its latitude."""
    if p.get("climate"):
        return p["climate"]
    for z in T["climate"]["zones"]:
        if "minLat" in z and p["lat"] < z["minLat"]: continue
        if "maxLat" in z and p["lat"] > z["maxLat"]: continue
        return z["id"]


RESOURCES = ["gold", "grain", "timber", "iron", "horses", "manpower"]


def production(p):
    """Per-game-hour base production of a province (before buildings, morale, season), rounded for
    docs. Mirrors engine/economy.js baseProduction."""
    return {k: round(v, 2) for k, v in production_raw(p).items()}


def production_raw(p):
    """production() without rounding."""
    pr = T["production"]
    mult = pr["multiplier"][p["terrain"]]
    out = {r: pr["base"][r] * mult[r] for r in pr["base"]}
    out[p["resource"]] += pr["mainBonus"][p["resource"]]
    f = T["features"]
    if "river" in p.get("features", []):
        out["grain"] *= f["river"]["grainMultiplier"]; out["gold"] += f["river"]["goldAdd"]
    if "coastal" in p.get("features", []):
        out["gold"] += f["coastal"]["goldAdd"]; out["grain"] += f["coastal"]["grainAdd"]
    if "rich" in p.get("features", []):
        out["gold"] += f["rich"]["goldAdd"]
    return out


def list_maps(root="map"):
    """Returns [(map_dir, map_data, [(scenario_path, scenario_data), ...]), ...]."""
    out = []
    for mdir in sorted(d for d in glob.glob(os.path.join(root, "*")) if os.path.isdir(d)):
        mpath = os.path.join(mdir, "map.json")
        if not os.path.exists(mpath):
            continue
        scen = [(p, load_json(p)) for p in sorted(glob.glob(os.path.join(mdir, "scenario-*.json")))]
        out.append((mdir, load_json(mpath), scen))
    return out


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def ring_area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2


def in_ring(x, y, ring):
    odd = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax: odd = not odd
    return odd


def detached_parts(provinces):
    """(province id, ring) of every part of a province, apart from its largest and the one with its seat,
    that shares a border with another province. An island has only coast and is fine (D-264)."""
    owners = {}
    edges = lambda ring: (tuple(sorted((tuple(a), tuple(b)))) for a, b in zip(ring, ring[1:] + ring[:1]))
    for p in provinces:
        for ring in p.get("polygon") or []:
            for e in edges(ring): owners.setdefault(e, set()).add(p["id"])
    out = []
    for p in provinces:
        rings = p.get("polygon") or []
        if len(rings) < 2: continue
        largest = max(rings, key=lambda r: abs(ring_area(r)))
        for ring in rings:
            if ring is largest or in_ring(p["lon"], p["lat"], ring) or in_ring(*ring[0], largest): continue
            if any(len(owners[e]) > 1 for e in edges(ring)): out.append((p["id"], ring))
    return out


def validate_map(m):
    """Checks static geography. Returns (errors, warnings)."""
    errors, warnings = [], []
    prov = m["provinces"]
    P = {p["id"]: p for p in prov}
    if len(P) != len(prov):
        errors.append("duplicate province ids")
    at_sea = {pid for z in m.get("seas", {}).get("zones", []) for pid in z["coasts"] if pid in P}
    for p in prov:
        if not p["id"].startswith("prov_"): errors.append(f"{p['id']}: ids must start with prov_")
        if p["terrain"] not in TERRAIN: errors.append(f"{p['id']}: bad terrain {p['terrain']}")
        if p["resource"] not in RESOURCES: errors.append(f"{p['id']}: bad resource {p['resource']}")
        elif p["terrain"] in TERRAIN and p["resource"] not in T["production"]["allowedMainResource"][p["terrain"]]:
            errors.append(f"{p['id']}: main resource '{p['resource']}' doesn't fit terrain '{p['terrain']}' "
                          f"(allowed: {', '.join(T['production']['allowedMainResource'][p['terrain']])})")
        for ft in p.get("features", []):
            if ft not in FEATURES: errors.append(f"{p['id']}: unknown feature {ft}")
        if "baseProduction" in p: errors.append(f"{p['id']}: baseProduction is derived from terrain.json, don't store it")
        if p.get("climate") and p["climate"] not in T["climate"]["effects"]: errors.append(f"{p['id']}: unknown climate")
        if "polygon" in p and not p["polygon"]: errors.append(f"{p['id']}: empty polygon")
        if p["culture"] not in CULTURES: errors.append(f"{p['id']}: bad culture {p['culture']}")
        if not p["neighbors"] and p["id"] not in at_sea: errors.append(f"{p['id']}: no neighbors, and on no sea zone")
        if "&" in p["name"]: errors.append(f"{p['id']}: '&' in the name; one name per province (D-236)")
        ids = [n["id"] for n in p["neighbors"]]
        if len(ids) != len(set(ids)): errors.append(f"{p['id']}: duplicate neighbor")
        for n in p["neighbors"]:
            q = P.get(n["id"])
            if not q:
                errors.append(f"{p['id']}: unknown neighbor {n['id']}"); continue
            if n["link"] not in LINKS: errors.append(f"{p['id']}: bad link {n['link']}")
            back = [x for x in q["neighbors"] if x["id"] == p["id"]]
            if not back: errors.append(f"{p['id']} -> {q['id']} not mirrored")
            elif back[0]["link"] != n["link"]: errors.append(f"{p['id']} <-> {q['id']} link kind differs")
            if p["id"] < q["id"] and km(p, q) > 450:
                warnings.append(f"long link {p['id']} - {q['id']} ({km(p, q):.0f} km)")
    with_poly = sum(1 for p in prov if "polygon" in p)
    if 0 < with_poly < len(prov): errors.append(f"only {with_poly}/{len(prov)} provinces have polygons; run tools/build_shapes.py --write")
    for pid, ring in detached_parts(prov):
        errors.append(f"part of {pid} near {ring[0][1]}, {ring[0][0]} lies between other provinces; run tools/build_shapes.py --write (D-264)")
    if prov:
        near = {p["id"]: {n["id"] for n in p["neighbors"]} for p in prov}
        for pid in at_sea: near[pid].add("sea")          # armies reach islands on hired ships
        near["sea"] = at_sea
        seen, dq = {prov[0]["id"]}, deque([prov[0]["id"]])
        while dq:
            for n in near[dq.popleft()]:
                if n in near and n not in seen:
                    seen.add(n); dq.append(n)
        if set(P) - seen: errors.append(f"map not connected: {sorted(set(P) - seen)}")
    errors += validate_seas(m)
    errors += validate_ways(m)
    if m.get("id") and "ways" in m:
        import fixed_routes
        errors += fixed_routes.problems(m, fixed_routes.load(m["id"]))
    if "ways" in m:
        from untangle import crossings
        errors += [f"routes {a} and {b} cut through each other; run tools/build_shores.py {m['id']} --write (D-237)" for a, b in crossings(m)]
        from forks import FORK_OK, Net
        errors += [f"{a[0]} {a[1]} and {b[0]} {b[1]} cut through each other at sea; run tools/build_shores.py {m['id']} --write (D-253)" for a, b in Net(m).sea_cuts()]
        errors += [f"{a[0]} {a[1]} and {b[0]} {b[1]} leave {place} too close to each other; run tools/build_shores.py {m['id']} --write (D-250)" for bad, place, a, b in Net(m).pairs() if bad > FORK_OK]
    return errors, warnings


def in_lake(land, line, most=1.5):
    """The lake a road runs through, or None: more than `most` km of it; to clip a bank is no matter (D-254)."""
    wet = {}
    for a, b in zip(line, line[1:]):
        long = km({"lon": a[0], "lat": a[1]}, {"lon": b[0], "lat": b[1]}); n = max(1, math.ceil(long / 0.5))
        for i in range(n):
            if name := land.lake(a[0] + (b[0] - a[0]) * (i + .5) / n, a[1] + (b[1] - a[1]) * (i + .5) / n): wet[name] = wet.get(name, 0) + long / n
    return next((name for name, d in wet.items() if d > most), None)


def validate_ways(m):
    """Every road runs through its two provinces only, crosses their border once, and no road by land lies on water
    (D-204, D-207). Maps without `ways` (test fixtures) are drawn straight."""
    if "ways" not in m:
        return []
    from build_ways import OPEN_WATER_KM, Land, judge
    land = Land(m); P = {p["id"]: p for p in m["provinces"]}; out = []; links = set()
    for p in m["provinces"]:
        for n in p["neighbors"]:
            if p["id"] > n["id"] or n["id"] not in P:
                continue
            key = p["id"] + "|" + n["id"]; links.add(key); q = P[n["id"]]; way = m["ways"].get(key, {}); redo = f"; run tools/build_ways.py {m['id']} --write"
            line = [[p["lon"], p["lat"]], *way.get("via", []), [q["lon"], q["lat"]]]
            j = judge(land, line, p["id"], q["id"])
            if j["wet"] > sum(b - a for a, b in way.get("wet", [])) + 0.03:
                out.append(f"road {key} is drawn over water" + redo)
            if n["link"] == "strait" and "seas" in m and j["wet"] * n["km"] > OPEN_WATER_KM:
                out.append(f"strait {key}: {j['wet'] * n['km']:.0f} km of open water, more than {OPEN_WATER_KM}; hired ships cross that (D-236)")
            if name := in_lake(land, line):
                out.append(f"road {key} runs through {name} (D-254)" + redo)
            if j["astray"] > 0.04:
                out.append(f"road {key} runs through a third province or crosses the border more than once" + redo)
            if abs(j["border"] - way.get("border", -1)) > 0.06:
                out.append(f"road {key}: its border is not where the shapes have it" + redo)
    out += [f"{p['id']}: the town lies in {l} (D-254)" for p in m["provinces"] if (l := land.lake(p["lon"], p["lat"]))]
    return out + [f"ways: {k} is no link; run tools/build_ways.py {m['id']} --write" for k in m["ways"] if k not in links]


def lane_km(link, zones):
    """Length of a sea lane (engine/sea.js laneKm): along its via points, unless it says how much it counts."""
    if "km" in link: return link["km"]
    pts = [zones[link["a"]], *({"lon": x, "lat": y} for x, y in link["via"]), zones[link["b"]]]
    return sum(km(a, b) for a, b in zip(pts, pts[1:]))


def validate_seas(m):
    """The sea zones and lanes of a map (D-185). A map without `seas` has no trade by sea."""
    if "seas" not in m: return []
    errors, P = [], {p["id"]: p for p in m["provinces"]}
    zones = {z["id"]: z for z in m["seas"]["zones"]}
    if len(zones) != len(m["seas"]["zones"]): errors.append("duplicate sea zone ids")
    touched = set()
    for z in zones.values():
        if not z["id"].startswith("sea_"): errors.append(f"{z['id']}: sea zone ids must start with sea_")
        if z["waters"] not in T["seasons"]["sea"]["speed"]: errors.append(f"{z['id']}: unknown waters {z['waters']}")
        for pid in z["coasts"]:
            if "coastal" not in P.get(pid, {}).get("features", []): errors.append(f"{z['id']}: {pid} is not a coastal province")
            touched.add(pid)
    for p in m["provinces"]:
        if "coastal" in p.get("features", []) and p["id"] not in touched: errors.append(f"{p['id']}: coastal, but on no sea zone")
    near = {zid: set() for zid in zones}
    for l in m["seas"]["links"]:
        if l["a"] not in zones or l["b"] not in zones or l["a"] == l["b"]:
            errors.append(f"sea lane {l['a']} - {l['b']}: unknown zones"); continue
        if l["b"] in near[l["a"]]: errors.append(f"sea lane {l['a']} - {l['b']}: listed twice")
        if "km" not in l and "via" not in l: errors.append(f"sea lane {l['a']} - {l['b']}: needs via points, or km")
        near[l["a"]].add(l["b"]); near[l["b"]].add(l["a"])
    if zones:
        first = next(iter(zones)); seen, dq = {first}, deque([first])
        while dq:
            for n in near[dq.popleft()] - seen: seen.add(n); dq.append(n)
        if len(seen) != len(zones): errors.append(f"seas not connected: {sorted(set(zones) - seen)}")
    return errors + validate_shores(m) + validate_waters(m)


def validate_shores(m):
    """Every coast has a place where the sea routes to it meet its land, with a line over water from there (D-220).
    Maps without `shores` (test fixtures) are drawn straight from the town."""
    if "shores" not in m["seas"]:
        return []
    from build_shores import INLET_KM, PORTS_KM, clear, shore_points, wet_km
    from forks import dist
    from build_ways import Land
    land = Land(m); corners, _ = shore_points(m); shores = m["seas"]["shores"]; towns = {p["id"]: [p["lon"], p["lat"]] for p in m["provinces"]}; out = []; redo = f"; run tools/build_shores.py {m['id']} --write"
    pairs = {f"{pid}|{z['id']}": (pid, z) for z in m["seas"]["zones"] for pid in z["coasts"]}
    for key, (pid, z) in pairs.items():
        s = shores.get(key)
        if not s:
            out.append(f"shore {key} is missing" + redo); continue
        if not any(abs(s["at"][0] - x) < 0.002 and abs(s["at"][1] - y) < 0.002 for x, y in corners.get(pid, [])):
            out.append(f"shore {key} is not on the province's coast" + redo)
        line = [s["at"], *s.get("via", []), [z["lon"], z["lat"]]]
        if not all(clear(land, a, b, 0.1 if i == 0 else 0.03) for i, (a, b) in enumerate(zip(line, line[1:]))):
            out.append(f"shore {key}: its line crosses land" + redo)
        if not s.get("km", 0) > 0 or wet_km(land, towns, key, s) > INLET_KM:
            out.append(f"shore {key}: its coast road is missing or leaves the province" + redo)
    # A province by the sea has a way to it, and no more ports than it needs (D-253).
    f = m["background"]["frame"]; edge = lambda v: min(abs(v[0] - f["lonMin"]), abs(v[0] - f["lonMax"]), abs(v[1] - f["latMin"]), abs(v[1] - f["latMax"])) < 0.01
    on_sea = {pid for pid, _ in pairs.values()}
    out += [f"{pid}: lies by the sea, but on no sea zone; add it to a zone's coasts and `coastal` to its features (D-253)" for pid, vs in corners.items() if pid not in on_sea and any(not edge(v) for v in vs)]
    for pid in on_sea:
        for k, s in shores.items():
            line = [towns[pid], *s.get("land", []), s["at"]]
            if k.split("|")[0] == pid and (name := in_lake(land, line)): out.append(f"coast road {k} runs through {name} (D-254)" + redo)
        ports = sorted({tuple(s["at"]) for k, s in shores.items() if k.split("|")[0] == pid})
        out += [f"{pid}: ports at {a} and {b} are less than {PORTS_KM} km apart: one is enough" + redo for i, a in enumerate(ports) for b in ports[i + 1:] if dist(a, b) < PORTS_KM - 1]
        for k, s in shores.items():
            if k.split("|")[0] == pid and any(o["at"] == s["at"] and (o["km"], o.get("land")) != (s["km"], s.get("land")) for j, o in shores.items() if j.split("|")[0] == pid): out.append(f"shore {k}: one port, but two roads to it" + redo)
    return out + [f"shores: {k} is no coast" + redo for k in shores if k not in pairs]


def validate_waters(m):
    """No line at sea touches land, and it keeps the distance of tools/sea_ways.py from every shore (D-250)."""
    if "shores" not in m.get("seas", {}): return []
    from build_ways import Land
    from forks import Net
    from sea_ways import LAGOON_KM, STRAIT_KM, Shore
    shore = Shore(m, Land(m)); out = []
    for (kind, key), line in Net(m).parts.items():
        if kind not in ("sea", "lane"): continue
        on, close = shore.offences(line, kind == "sea")
        if on > (LAGOON_KM if kind == "sea" else 0): out.append(f"{kind} {key} runs {on} km over land; run tools/build_shores.py {m['id']} --write (D-250)")
        elif close > STRAIT_KM: out.append(f"{kind} {key} runs {close} km too close to land; run tools/build_shores.py {m['id']} --write (D-250)")
    return out


def validate_scenario(m, s):
    """Checks a scenario against its map. Returns (errors, warnings)."""
    errors, warnings = [], []
    P = {p["id"]: p for p in m["provinces"]}
    realms = {r["id"]: r for r in s["realms"]}
    tag = f"scenario {s.get('id')}"
    if s.get("mapId") != m["id"]: errors.append(f"{tag}: mapId {s.get('mapId')} != {m['id']}")
    for rid in s.get("firstGame", []):
        if not realms.get(rid, {}).get("playable"): errors.append(f"{tag}: firstGame names {rid}, which is no playable realm")
    sp = s.get("provinces", {})
    for pid in P:
        if pid not in sp: errors.append(f"{tag}: no owner for {pid}")
    for pid, st in sp.items():
        if pid not in P: errors.append(f"{tag}: unknown province {pid}"); continue
        o = st["owner"]
        if o not in realms and not o.startswith("minor_"): errors.append(f"{tag}: {pid} unknown owner {o}")
        if not 0 <= st.get("fortLevel", 0) <= 4: errors.append(f"{tag}: {pid} fortLevel out of range")
        smin = B["victoryPoints"]["strongholdMinFortLevel"]
        if st.get("stronghold") and st.get("fortLevel", 0) < smin:
            errors.append(f"{tag}: {pid} is a stronghold but starts with fort level {st.get('fortLevel', 0)} (needs {smin}+)")
    for rid, r in realms.items():
        caps = [pid for pid, st in sp.items() if st["owner"] == rid and st.get("capital")]
        if len(caps) != 1: errors.append(f"{tag}: {rid} needs exactly 1 capital, has {len(caps)}")
        if not 1 <= len(r.get("commanders", [])) <= 4: errors.append(f"{tag}: {rid} commander count")
        for c in [r["ruler"]] + r.get("commanders", []):
            if len(c.get("traits", [])) > 2: errors.append(f"{tag}: {rid} character with >2 traits")
            for t in c.get("traits", []):
                if t not in TRAITS: errors.append(f"{tag}: {rid} unknown trait {t}")
        for c in r.get("commanders", []):
            for t in c.get("traits", []):
                if TRAITS.get(t, {}).get("rulerOnly"): errors.append(f"{tag}: {rid} '{t}' is ruler-only")
        for pid in r.get("moraleOverrides", {}):
            if sp.get(pid, {}).get("owner") != rid: errors.append(f"{tag}: {rid} morale override on {pid} it doesn't own")
        for u in r.get("startArmy", []) + r.get("startArmyExtra", []):
            if u["unit"] not in UNITS: errors.append(f"{tag}: unknown unit {u['unit']}")
    for pid, g in s.get("minors", {}).get("garrisons", {}).items():
        if pid != "default" and not sp.get(pid, {}).get("owner", "").startswith("minor_"):
            errors.append(f"{tag}: garrison on non-minor {pid}")
        for u in g:
            if u["unit"] not in UNITS: errors.append(f"{tag}: unknown unit {u['unit']}")
    for o, name in s.get("minors", {}).get("names", {}).items():
        if o == "notes": continue
        if not o.startswith("minor_") or all(st["owner"] != o for st in sp.values()): errors.append(f"{tag}: minors.names: {o} is not a minor of this scenario")
        if not isinstance(name, str) or not name: errors.append(f"{tag}: minors.names: {o} needs a name")
    for w in s.get("startingWars", []):
        for x in (w["a"], w["b"]):
            if x not in realms: errors.append(f"{tag}: war with unknown realm {x}")
    dip = s.get("diplomacy", {})
    mx = dip.get("maxAllianceSize")
    if mx is None: errors.append(f"{tag}: diplomacy.maxAllianceSize missing")
    elif not 2 <= mx <= max(2, len(realms) // 2): errors.append(f"{tag}: maxAllianceSize {mx} out of range 2..{max(2, len(realms)//2)}")
    for a in dip.get("affinities", []):
        for x in (a["a"], a["b"]):
            if x not in realms: errors.append(f"{tag}: affinity with unknown realm {x}")
        if not -3 <= a["value"] <= 3: errors.append(f"{tag}: affinity value must be -3..3")
    taken = set(); wars = {frozenset((w["a"], w["b"])) for w in s.get("startingWars", [])}
    for al in dip.get("startingAlliances", []):
        if len(al["members"]) < 2: errors.append(f"{tag}: starting alliance needs 2 members")
        for x in al["members"]:
            if x in taken: errors.append(f"{tag}: {x} is in two starting alliances")
            taken.add(x)
        for w in wars:
            if w <= set(al["members"]): errors.append(f"{tag}: starting allies {' and '.join(sorted(w))} are at war")
        if len(al["members"]) > (mx or 0): errors.append(f"{tag}: starting alliance larger than maxAllianceSize")
        for x in al["members"]:
            if x not in realms: errors.append(f"{tag}: alliance with unknown realm {x}")
    pers = load_json(os.path.join(_HERE, "..", "engine", "data", "bot_personalities.json"))["personalities"]
    work_kinds = load_json(os.path.join(_HERE, "..", "engine", "data", "great_works.json"))["kinds"]
    for r in s["realms"]:
        # Without one the realm takes the usual personality of its culture (D-159).
        if r.get("botPersonality") not in (None, "default", *pers): errors.append(f"{tag}: {r['id']} unknown botPersonality {r.get('botPersonality')}")
        g = r.get("greatWork")
        if g is not None and (g.get("kind") not in work_kinds or not g.get("name")): errors.append(f"{tag}: {r['id']} greatWork needs a known kind and a name")
    v = s.get("victory", {})
    if "alliance" not in v: errors.append(f"{tag}: victory.alliance rules missing")
    if not isinstance(v.get("matchYears"), int) or v["matchYears"] < 1: errors.append(f"{tag}: victory.matchYears must be a whole number ≥ 1")
    for k, x in (("earlyWinShare", v.get("earlyWinShare")), ("alliance.earlyWinShare", v.get("alliance", {}).get("earlyWinShare")), ("alliance.memberMinShare", v.get("alliance", {}).get("memberMinShare"))):
        if not isinstance(x, (int, float)) or not 0 < x <= 1: errors.append(f"{tag}: victory.{k} must be a share above 0, at most 1")
    return errors, warnings


def province_vp(s, pid):
    """Victory points for holding a province (mirrors engine/world.js provinceVp): every province,
    plus the scenario's capital and stronghold bonuses. Fixed by the scenario."""
    pts = s["victory"]["points"]; st = s["provinces"][pid]
    return pts["province"] + (pts["capital"] if st.get("capital") else 0) + (pts["stronghold"] if st.get("stronghold") else 0)


def merged_provinces(m, s):
    """Static province data with the scenario's owner, fortLevel and capital merged in."""
    sp = s["provinces"]
    return [{**p, "realm": sp[p["id"]]["owner"], "fortLevel": sp[p["id"]].get("fortLevel", 0),
             "capital": sp[p["id"]].get("capital", False), "stronghold": sp[p["id"]].get("stronghold", False)}
            for p in m["provinces"]]


def preview_svg(m, s):
    prov = merged_provinces(m, s)
    P = {p["id"]: p for p in prov}
    realms = {r["id"]: r for r in s["realms"]}
    W, H, M = 1400, 1050, 60
    lons = [p["lon"] for p in prov]; lats = [p["lat"] for p in prov]
    minlon, maxlon, minlat, maxlat = min(lons) - 1, max(lons) + 1, min(lats) - 1, max(lats) + 1
    kx = math.cos(math.radians((minlat + maxlat) / 2))
    sc = min((W - 2 * M) / ((maxlon - minlon) * kx), (H - 2 * M) / (maxlat - minlat))
    xy = lambda p: (M + (p["lon"] - minlon) * kx * sc, M + (maxlat - p["lat"]) * sc)
    esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;")
    off = m.get("previewLabelOffsets", {})
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="Georgia, serif">',
           f'<rect width="{W}" height="{H}" fill="#f3e9d2"/>',
           f'<text x="30" y="40" font-size="26" fill="#3b2f1e">{esc(s["name"])} — province graph</text>']
    done = set()
    for p in prov:
        x1, y1 = xy(p)
        for n in p["neighbors"]:
            k = tuple(sorted((p["id"], n["id"])))
            if k in done: continue
            done.add(k); x2, y2 = xy(P[n["id"]])
            dash = {"strait": ' stroke-dasharray="8 6"', "pass": ' stroke-dasharray="2 4"'}.get(n["link"], "")
            out.append(f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="#8b7a5e" stroke-width="1.6"{dash}/>')
    for p in prov:
        x, y = xy(p); cap = p["capital"]
        fill = realms.get(p["realm"], {}).get("color", "#9a9a9a")
        out.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{11 if cap else 8}" fill="{fill}" stroke="#2b2116" stroke-width="{2.5 if cap else 1}"/>')
        dx, dy, anc = off.get(p["id"], (12, 4, "start"))
        label = esc(p["name"]) + (" " + "▪" * p["fortLevel"] if p["fortLevel"] else "")
        out.append(f'<text x="{x + dx:.0f}" y="{y + dy:.0f}" text-anchor="{anc}" font-size="13" fill="#2b2116">{label}</text>')
    ly = H - 30 - 22 * len(realms)
    out.append(f'<rect x="20" y="{ly - 30}" width="330" height="{22 * len(realms) + 80}" fill="#fffaf0" stroke="#8b7a5e"/>')
    for i, (rid, r) in enumerate(realms.items()):
        yy = ly + i * 22
        out.append(f'<circle cx="38" cy="{yy - 4}" r="7" fill="{r.get("color", "#777")}"/><text x="52" y="{yy}" font-size="14">{esc(r["name"])}{"" if r.get("playable") else " (bot only)"}</text>')
    yy = ly + len(realms) * 22
    out.append(f'<circle cx="38" cy="{yy - 4}" r="7" fill="#9a9a9a"/><text x="52" y="{yy}" font-size="14">Independent minor</text>')
    out.append(f'<text x="30" y="{yy + 22}" font-size="12">Dashed = strait · dotted = mountain pass · ▪ = fort level · large dot = capital</text></svg>')
    return "\n".join(out)


# ---------- movement & weather (mirrors the engine formulas; used for docs and sanity checks) ----------

def severity(p, season):
    eff = T["climate"]["effects"][climate(p)]
    return {"winter": eff["winterSeverity"], "spring": eff["springSeverity"]}.get(season, 1.0)


def scaled(mult, sev):
    """Scale a penalty (mult < 1) by severity; bonuses (mult >= 1) are unchanged."""
    if mult >= 1: return mult
    return max(0.1, 1 - (1 - mult) * sev)


def eased(m, season, winter_share):
    """A winter multiplier with only a share of its penalty left (Winter Campaigner, mirrors engine/movement.js)."""
    return 1 - (1 - m) * winter_share if season == "winter" and m < 1 and winter_share != 1 else m


def speed_in(p, unit_class, base_speed, season, road_level=0, winter_share=1, land=1):
    """Speed in a province; land: ×enemyLand in an enemy's, ×forcedMarch.speed on a forced march at home (mirrors engine/movement.js speedIn)."""
    m_unit = T["movement"][unit_class][p["terrain"]]
    m_season = eased(scaled(T["seasons"]["movement"][p["terrain"]][season], severity(p, season)), season, winter_share)
    m = m_unit * m_season
    if road_level and m < 1:
        m = 1 - (1 - m) * (1 - T["construction"]["road"]["penaltyReductionPerLevel"] * road_level)
    return base_speed * m * land


def link_hours(a, b, link, km_, unit_class, base_speed, season, road_a=0, road_b=0, winter_share=1, land_a=1, land_b=1):
    """Hours to cross a link: half its km in each province (mirrors engine/movement.js linkHours)."""
    lm = eased(T["seasons"]["linkMovement"][link][season], season, winter_share)
    return (km_ / 2) / (speed_in(a, unit_class, base_speed, season, road_a, winter_share, land_a) * lm) + (km_ / 2) / (speed_in(b, unit_class, base_speed, season, road_b, winter_share, land_b) * lm)


def forage_share(foraged_days=0):
    """What foraging leaves of others' land (mirrors engine/supply.js forageShare)."""
    F = T["supply"]["foraging"]
    return max(0, min(1, (F["emptyDays"] - foraged_days) / (F["emptyDays"] - F["fullDays"])))


def supply_limit(p, season, buildings=None, own=True, foraged_days=0):
    """Companies a province feeds per realm (mirrors engine/supply.js supplyLimit)."""
    S = T["supply"]
    base = S["base"][p["terrain"]] + (S["riverAdd"] if "river" in p.get("features", []) else 0)
    base += sum(B["buildings"].get(b, {}).get("effects", {}).get("supplyAdd", 0) * lvl for b, lvl in (buildings or {}).items())
    f = scaled(T["seasons"]["supply"][season], severity(p, season))
    return base * f * (1 if own else S["hostileMultiplier"] * forage_share(foraged_days))


def supply_weight(tags, terrain, season):
    """Supply slots one company uses (mirrors engine/supply.js supplyWeight)."""
    w = T["supply"]["cavalryWeight"]
    if w["tag"] not in tags: return 1
    if terrain in w["grazing"]["terrains"] and season in w["grazing"]["seasons"]: return w["grazing"]["weight"]
    return (w["winter"] if season == "winter" else w["default"])["weight"]


def attrition(p, season, unit_class, own_territory=False):
    """% HP per game hour from terrain/weather (not counting over-supply)."""
    if own_territory: return 0.0
    a = T["seasons"]["attrition"][p["terrain"]][season] * severity(p, season)
    if season == "summer" and unit_class in T["climate"]["summerHeatClasses"]:
        a += T["climate"]["effects"][climate(p)]["summerHeat"]
    return round(a, 2)


def season_factors(p, season, buildings=None):
    """Season factor per resource (mirrors engine/economy.js seasonFactors): the seasonal multiplier
    scaled by climate severity, the Granary's cut of the winter grain penalty, growingSeason on grain."""
    buildings = buildings or {}
    table = T["seasons"]["production"].get(season, {})
    sev = severity(p, season)
    out = {}
    for r in RESOURCES:
        m = table.get(r)
        if not isinstance(m, (int, float)):
            out[r] = 1.0; continue
        f = scaled(m, sev)
        if r == "grain" and season == "winter" and f < 1:
            cut = sum(B["buildings"].get(b, {}).get("effects", {}).get("winterGrainPenaltyReductionPct", 0) * lvl for b, lvl in buildings.items())
            f = 1 - (1 - f) * max(0.0, 1 - cut)
        out[r] = f
    out["grain"] *= T["climate"]["effects"][climate(p)]["growingSeason"]
    return out


def levy_penalty(season):
    """Share of each resource a province with raised levies loses (mirrors engine/raised.js levyPenalty)."""
    w = ECON["levies"]["whileRaised"]
    return {r: min(1, pct * w["seasonMultiplier"].get(season, 1)) for r, pct in w["productionPct"].items()}


def production_now(p, season, buildings=None, morale=100, levied=False, output_factor=1.0, taxes=1.0):
    """Per-game-hour production with buildings, morale and season (mirrors engine/economy.js
    provinceProduction): base × (1 + building bonus) × morale% × season factor
    × (1 − levy penalty; gold and grain while the province has levies raised, D-115)
    × output factor (capture, pillage and raze penalties still running, D-098) × taxes (gold only, D-176)."""
    buildings = buildings or {}
    base = production_raw(p)
    bonus = {r: 0.0 for r in RESOURCES}
    for b, lvl in buildings.items():
        for r, v in B["buildings"].get(b, {}).get("effects", {}).get("productionPct", {}).items():
            if r in bonus: bonus[r] += v * lvl
    sf = season_factors(p, season, buildings)
    scale = max(0, morale) / 100 * output_factor
    pen = levy_penalty(season) if levied else {}
    return {r: base[r] * (1 + bonus[r]) * sf[r] * scale * (1 - pen.get(r, 0)) * (taxes if r == "gold" else 1) for r in RESOURCES}


def morale_distance_penalty(km_):
    """Morale lost to distance from the capital (mirrors engine/morale.js distancePenalty)."""
    d = ECON["morale"]["distance"]
    over = max(0.0, km_ - d["freeKm"])
    return max(d["maxPenalty"], over / d["stepKm"] * d["penaltyPerStep"])


def size_penalty(m, s, owned):
    """Morale a realm of this many provinces loses for being too large to rule (mirrors engine/morale.js sizePenalty)."""
    z = ECON["morale"]["size"]
    largest = max(sum(st["owner"] == r["id"] for st in s["provinces"].values()) for r in s["realms"])
    over = owned - max(largest, int(z["fairShares"] * len(m["provinces"]) / len(s["realms"])))
    return max(z["maxPenalty"], over * z["penaltyPerProvince"]) if over > 0 else 0


def morale_target(m, s, pid, buildings=None, owner=None, levied=False, taxes="normal", owned=None, wars=None, companies=None):
    """Morale target of a province (mirrors engine/morale.js moraleTarget): realm base morale +
    culture + distance from the capital + buildings + raised levies + taxes + size of the realm + its wars + its companies on watch there (wars, companies: as at the start of the match, if not given), within min..max. Returns (target, parts)."""
    cfg = ECON["morale"]
    P = {p["id"]: p for p in m["provinces"]}
    p = P[pid]
    owner = owner or s["provinces"][pid]["owner"]
    if buildings is None:
        buildings = capital_buildings(s, owner) if s["provinces"][pid].get("capital") else {}
    realm = next((r for r in s["realms"] if r["id"] == owner), None)
    if realm and pid in realm.get("moraleOverrides", {}):  # lasting loyalty: stands in for base, culture, distance
        base, culture, dist = realm["moraleOverrides"][pid], None, 0.0
    elif realm:
        base = realm.get("startMorale", s["defaults"]["startMorale"])
        culture = realm.get("culture")
        cap = next(q for q, st in s["provinces"].items() if st["owner"] == owner and st.get("capital"))
        dist = morale_distance_penalty(km(p, P[cap]))
    else:  # a minor: default base, the culture of its first province in map order, no capital
        base = s["defaults"]["startMorale"]
        culture = next(q["culture"] for q in m["provinces"] if s["provinces"][q["id"]]["owner"] == owner)
        dist = 0.0
    if wars is None:
        wars = sum(owner in (w["a"], w["b"]) for w in s.get("startingWars", []))
    if companies is None:
        start = realm.get("startArmy", s["defaults"]["startArmy"]) + realm.get("startArmyExtra", []) if realm and s["provinces"][pid].get("capital") and s["provinces"][pid]["owner"] == owner else []
        companies = sum(u["count"] for u in start)
    parts = {
        "base": base,
        "culture": cfg["cultureMismatch"] if culture and p["culture"] != culture else 0,
        "distance": dist,
        "buildings": sum(B["buildings"].get(b, {}).get("effects", {}).get("moraleAdd", 0) * lvl for b, lvl in buildings.items()),
        "levies": ECON["levies"]["whileRaised"]["morale"] if levied else 0,
        "ruler": sum(TRAITS[t]["effects"].get("realmMoraleAdd", 0) for t in realm["ruler"].get("traits", [])) if realm else 0,
        "taxes": ECON["taxes"]["levels"][taxes]["morale"] if realm else 0,
        "size": size_penalty(m, s, owned if owned is not None else sum(st["owner"] == owner for st in s["provinces"].values())) if realm else 0,
        "wars": max(cfg["war"]["maxPenalty"], wars * cfg["war"]["perWar"]) if realm else 0,
        "army": min(cfg["army"]["max"], companies * cfg["army"]["perCompany"]) if realm else 0,
        "conquest": 0,
    }
    return min(cfg["max"], max(cfg["min"], sum(parts.values()))), parts


# ---------- realm profiles: deliberate asymmetry (GDD §18a) ----------
TRADE_RESOURCES = ["gold", "grain", "timber", "iron", "horses"]


def _rules(s):
    d = {"deficitBelow": 0.75, "surplusAbove": 1.3, "maxSurpluses": 3, "minPartnersPerDeficit": 2}
    d.update(s.get("diplomacy", {}).get("asymmetry", {}))
    return d


def resource_averages(m):
    """Base production per province and hour, averaged over the whole map (mirrors engine/trade.js)."""
    return {r: sum(production_raw(p)[r] for p in m["provinces"]) / len(m["provinces"]) for r in TRADE_RESOURCES}


def fair_values(m):
    """What a unit of each resource is worth in gold by its scarcity on the map (engine/trade.js fairValues, D-143)."""
    avg = resource_averages(m)
    return {r: avg["gold"] / a if a > 0 and avg["gold"] > 0 else VALUE[r] for r, a in avg.items()}


def realm_profiles(m, s):
    """Endowment of each realm relative to the map's per-province average, plus deficits, surpluses,
    terrain/climate mix, neighbours and complementary trade partners. Scale-free, so it works on any map."""
    prov = merged_provinces(m, s)
    P = {p["id"]: p for p in prov}
    avg = resource_averages(m)
    rules = _rules(s)
    out = {}
    for r in s["realms"]:
        ps = [p for p in prov if p["realm"] == r["id"]]
        n = len(ps)
        rel = {res: (sum(production_raw(p)[res] for p in ps) / n / avg[res]) if avg[res] else 1.0 for res in TRADE_RESOURCES}
        terr, clim = defaultdict(int), defaultdict(int)
        for p in ps:
            terr[p["terrain"]] += 1; clim[climate(p)] += 1
        neigh = sorted({P[nb["id"]]["realm"] for p in ps for nb in p["neighbors"]} - {r["id"]})
        out[r["id"]] = {
            "provinces": n, "relative": {k: round(v, 2) for k, v in rel.items()},
            "deficits": [k for k, v in rel.items() if v < rules["deficitBelow"]],
            "surpluses": [k for k, v in rel.items() if v > rules["surplusAbove"]],
            "terrain": dict(terr), "climate": dict(clim),
            "neighbours": [x for x in neigh if not x.startswith("minor_")],
            "minorNeighbours": [x for x in neigh if x.startswith("minor_")],
        }
    for a, pa in out.items():
        scores = {}
        for b, pb in out.items():
            if a == b: continue
            sc = 0.0
            for res in TRADE_RESOURCES:
                sc += min(max(0, pb["relative"][res] - 1), max(0, 1 - pa["relative"][res]))
                sc += min(max(0, pa["relative"][res] - 1), max(0, 1 - pb["relative"][res]))
            scores[b] = round(sc, 2)
        pa["complementarity"] = dict(sorted(scores.items(), key=lambda kv: -kv[1]))
        pa["partnersForDeficit"] = {res: [b for b, pb in out.items() if b != a and res in pb["surpluses"]] for res in pa["deficits"]}
    return out


def validate_asymmetry(m, s):
    """Design rule: no realm is self-sufficient; every shortage can be met by more than one partner."""
    errors, warnings = [], []
    rules = _rules(s)
    for rid, p in realm_profiles(m, s).items():
        tag = f"scenario {s['id']}: {rid}"
        if not p["deficits"]: errors.append(f"{tag} has no resource deficit (self-sufficient) {p['relative']}")
        most = rules.get("maxDeficitsSmall" if p["provinces"] <= rules.get("smallRealm", 0) else "maxDeficits")
        if most and len(p["deficits"]) > most: errors.append(f"{tag} lacks {len(p['deficits'])} resources {p['deficits']}, more than {most} for {p['provinces']} provinces (D-237)")
        if not p["surpluses"]: errors.append(f"{tag} has no surplus to trade {p['relative']}")
        if len(p["surpluses"]) > rules["maxSurpluses"]: errors.append(f"{tag} has too many surpluses {p['surpluses']}")
        for res, partners in p["partnersForDeficit"].items():
            if len(partners) < rules["minPartnersPerDeficit"]:
                warnings.append(f"{tag}: only {len(partners)} realm(s) can supply its {res} deficit {partners}")
    return errors, warnings


def home_terrain_fit(m, s, realm_id):
    """Average combat multiplier of each unit class over the realm's own provinces (which armies its land favours)."""
    ps = [p for p in merged_provinces(m, s) if p["realm"] == realm_id]
    return {cls: round(sum(T["combat"][cls][p["terrain"]] for p in ps) / len(ps), 2)
            for cls in T["combat"] if cls != "notes"}


# ---------- buildings (GDD §7) ----------
B = load_json(os.path.join(_HERE, "..", "engine", "data", "buildings.json"))
ECON = load_json(os.path.join(_HERE, "..", "engine", "data", "economy.json"))
VALUE = {k: v for k, v in ECON["resourceValue"].items() if k != "notes"}


def value_of(cost):
    return sum(VALUE.get(k, 0) * v for k, v in cost.items())


def slots(p, is_capital=False):
    sl = B["slots"]
    n = sl["base"][p["terrain"]] + sum(sl["bonus"].get(f, 0) for f in p.get("features", []))
    return n + (sl["bonus"]["capital"] if is_capital else 0)


def placement_ok(bid, p):
    """Land only; a building that needs another one beside it (requiresBuilding) is the engine's to check. Extraction buildings: allowed where the terrain is at least average for that resource, or it is the main resource."""
    pl = B["buildings"][bid]["placement"]
    r = pl.get("extraction")
    if r and not (T["production"]["multiplier"][p["terrain"]][r] >= 1.0 or p["resource"] == r):
        return False
    f = pl.get("requiresFeature")
    if f and f not in p.get("features", []):
        return False
    return True


def level_cost(bid, level, p=None):
    b = B["buildings"][bid]; g = B["growth"]["costGrowth"] ** (level - 1)
    tm = T["construction"][p["terrain"]] if p else 1.0
    return {k: round(v * g * tm) for k, v in b["cost"].items()}


def level_hours(bid, level, p=None, winter=False):
    b = B["buildings"][bid]
    h = b["buildHours"] * B["growth"]["timeGrowth"] ** (level - 1) * (T["construction"][p["terrain"]] if p else 1.0)
    if winter and p:
        w = B["construction"]["winterTimeMultiplier"]
        sev = T["climate"]["effects"][climate(p)]["winterSeverity"] if w.get("scaleWithWinterSeverity") else 1
        h *= 1 + (w["base"] - 1) * sev
    return round(h, 1)


def fort_level_cost(level, p=None):
    """Cost of building fort `level` (mirrors engine/forts.js fortLevelCost): listed cost × terrain construction."""
    f = next(x for x in B["fortifications"]["levels"] if x["level"] == level)
    tm = T["construction"][p["terrain"]] if p else 1.0
    return {k: round(v * tm) for k, v in f["cost"].items()}


def fort_level_hours(level, p=None, winter=False):
    """Build time of fort `level` in game hours, rounded to 0.1 (mirrors fortLevelHours, winter like level_hours)."""
    f = next(x for x in B["fortifications"]["levels"] if x["level"] == level)
    h = f["buildHours"] * (T["construction"][p["terrain"]] if p else 1.0)
    if winter and p:
        w = B["construction"]["winterTimeMultiplier"]
        sev = T["climate"]["effects"][climate(p)]["winterSeverity"] if w.get("scaleWithWinterSeverity") else 1
        h *= 1 + (w["base"] - 1) * sev
    return round(h, 1)


def food_max_days(level, buildings=None):
    """Garrison food stock in days (mirrors engine/forts.js foodMaxDays): foodDays × (1 + Granary fortFoodPct × level)."""
    f = next((x for x in B["fortifications"]["levels"] if x["level"] == level), None)
    pct = sum(B["buildings"][b]["effects"].get("fortFoodPct", 0) * n for b, n in (buildings or {}).items())
    return (f["foodDays"] if f else 0) * (1 + pct)


def payback_hours(bid, level, p):
    """Hours for one level of an economy building to repay its cost in resource value (None if no direct return)."""
    eff = B["buildings"][bid]["effects"].get("productionPct", {})
    if not eff: return None
    pr = production_raw(p)
    gain = sum(pr[r] * pct * VALUE[r] for r, pct in eff.items())
    return value_of(level_cost(bid, level, p)) / gain if gain > 0 else float("inf")


def capital_buildings(s, realm_id):
    """What stands in a realm's capital at the start: the scenario's default and the realm's own startBuildings."""
    own = next((r.get("startBuildings", {}).get("capital", {}) for r in s["realms"] if r["id"] == realm_id), {})
    both = {**s["defaults"].get("startBuildings", {}).get("capital", {}), **own}
    return {k: v for k, v in both.items() if k != "notes"}


def realm_upkeep(m, s, realm_id):
    """Gold upkeep per hour at scenario start (forts + starting buildings) vs gold income."""
    prov = [p for p in merged_provinces(m, s) if p["realm"] == realm_id]
    forts = {f["level"]: f for f in B["fortifications"]["levels"]}
    up = sum(forts[p["fortLevel"]]["upkeep"].get("gold", 0) for p in prov if p["fortLevel"])
    for bid, lvl in capital_buildings(s, realm_id).items():
        up += B["buildings"][bid].get("upkeep", {}).get("gold", 0) * lvl
    gold = sum(production(p)["gold"] for p in prov)
    return round(up, 2), round(gold, 1)


def validate_buildings(m, s):
    errors, warnings = [], []
    known = set(B["buildings"])
    for uid, req in B["unitRequirements"].items():
        if uid == "notes": continue
        for k in req:
            if k != "capitalOnly" and k not in known: errors.append(f"buildings.json: unit {uid} needs unknown building {k}")
            elif k != "capitalOnly" and req[k] > B["buildings"][k]["maxLevel"]: errors.append(f"buildings.json: unit {uid} needs {k} {req[k]} > max level")
    for bid, b in B["buildings"].items():
        r = b["placement"].get("extraction")
        if r and r not in RESOURCES: errors.append(f"buildings.json: {bid} extracts unknown resource {r}")
        q = b["placement"].get("requiresBuilding")
        if q and q not in B["buildings"]: errors.append(f"buildings.json: {bid} needs unknown building {q}")
    prov = merged_provinces(m, s)
    for p in prov:
        if not p["capital"]: continue
        cap = capital_buildings(s, p["realm"])
        used = sum(1 for bid in cap if bid not in B["slots"]["exempt"])
        if used > slots(p, True): errors.append(f"scenario {s['id']}: capital {p['id']} start buildings need {used} slots, has {slots(p, True)}")
        for bid, lvl in cap.items():
            if bid not in known: errors.append(f"scenario {s['id']}: unknown start building {bid}")
            elif not placement_ok(bid, p): errors.append(f"scenario {s['id']}: {bid} not allowed in {p['id']}")
            elif lvl > B["buildings"][bid]["maxLevel"]: errors.append(f"scenario {s['id']}: {bid} level {lvl} > max")
    for p in prov:
        for bid, b in B["buildings"].items():
            if b["category"] != "economy" or not placement_ok(bid, p): continue
            pb = payback_hours(bid, 1, p)
            if pb is not None and pb < 12:
                warnings.append(f"{p['id']}: {bid} level 1 pays back in {pb:.0f} h (< 12 h, too cheap?)")
    share = ECON["upkeepWarningShareOfGold"]
    for r in s["realms"]:
        up, gold = realm_upkeep(m, s, r["id"])
        if gold and up / gold > share:
            warnings.append(f"scenario {s['id']}: {r['id']} starting upkeep {up}/h is {up/gold:.0%} of gold income ({gold}/h)")
    return errors, warnings
