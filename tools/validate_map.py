"""Validate every map and scenario under map/, and render a preview SVG per scenario.

Usage (from the repo root):
  python3 tools/validate_map.py              validate all maps and scenarios
  python3 tools/validate_map.py europe       validate one map and its scenarios
  python3 tools/validate_map.py --root tests/fixtures/maps
                                             validate maps in another folder (test fixtures; no previews)
Exit code 1 on any error. Previews go to docs/maps/<mapId>/preview-<scenarioId>.svg
"""
import json, os, sys
from collections import defaultdict
from build_land import shapes_hash
from cut_map import up_to_date
from maplib import list_maps, validate_map, validate_scenario, merged_provinces, preview_svg, production, T, TERRAIN, validate_asymmetry, validate_buildings

args = sys.argv[1:]
root = "map"
if "--root" in args:
    i = args.index("--root")
    if i + 1 >= len(args):
        print("--root needs a folder"); sys.exit(1)
    root = args[i + 1]; del args[i:i + 2]
previews = root == "map"  # previews are generated docs for the real maps only
only = args[0] if args else None
maps = [x for x in list_maps(root) if only in (None, x[1]["id"])]
if not maps:
    print("No maps found" + (f" with id '{only}'" if only else "") + " (expected map/<id>/map.json)"); sys.exit(1)

failed = False
for mdir, m, scenarios in maps:
    if set(T["terrains"]) != TERRAIN:
        print("ERROR: terrain list in maplib.py doesn't match engine/data/terrain.json"); sys.exit(1)
    errors, warnings = validate_map(m)
    if not up_to_date(m["id"], root): errors.append("out of date: this map is a cut-out of a bigger one, run python3 tools/cut_map.py (D-239)")
    land = os.path.join("ui", "assets", "maps", m["id"], "land.json")
    if previews and os.path.exists(land):
        with open(land, encoding="utf-8") as f: drawn_for = json.load(f)["shapes"]
        if drawn_for != shapes_hash(m): errors.append(f"the land picture is out of date: run python3 tools/build_land.py {m['id']} --write (D-245)")
    links = sum(len(p["neighbors"]) for p in m["provinces"]) // 2
    print(f"\n== map '{m['id']}': {len(m['provinces'])} provinces, {links} links")
    for w in warnings: print("  warning:", w)
    if errors:
        failed = True
        for e in errors: print("  ERROR:", e)
        continue
    if not scenarios: print("  warning: no scenario-*.json files")
    for spath, s in scenarios:
        se, sw = validate_scenario(m, s)
        if not se:
            ae, aw = validate_asymmetry(m, s); se += ae; sw += aw
            be, bw = validate_buildings(m, s); se += be; sw += bw
        print(f"  -- scenario '{s.get('id')}' ({os.path.basename(spath)})")
        for w in sw: print("    warning:", w)
        if se:
            failed = True
            for e in se: print("    ERROR:", e)
            continue
        stats = defaultdict(lambda: defaultdict(float))
        for p in merged_provinces(m, s):
            st = stats[p["realm"]]; st["provinces"] += 1; st["forts"] += p["fortLevel"]
            for k, v in production(p).items(): st[k] += v
        print(f"    {'realm':12} prov  gold grain timber iron horses forts")
        for r in s["realms"]:
            st = stats[r["id"]]
            print(f"    {r['id']:12} {st['provinces']:4.0f} {st['gold']:5.0f} {st['grain']:5.0f} {st['timber']:6.0f} {st['iron']:4.0f} {st['horses']:6.1f} {st['forts']:5.0f}")
        if not previews:
            print("    OK"); continue
        outdir = os.path.join("docs", "maps", m["id"])
        os.makedirs(outdir, exist_ok=True)
        out = os.path.join(outdir, f"preview-{s['id']}.svg")
        with open(out, "w", encoding="utf-8") as f: f.write(preview_svg(m, s))
        print(f"    OK · wrote {out}")

print("\nFAILED" if failed else "\nALL OK")
sys.exit(1 if failed else 0)
