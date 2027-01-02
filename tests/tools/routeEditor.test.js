// The route editor of map.html (D-278): the lines it changes, the text it gives, and that its rules are those of the
// Python tools, which have the last word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeness, dist, kmOf, samePoint } from "../../tools/routes/lines.js";
import { shoreCorners } from "../../tools/routes/land.js";
import { createRules } from "../../tools/routes/rules.js";
import { addBend, dropBend, exportEdits, fitEdits, linesOf, mapWith, moveBend, movePort, outOf, partsAt, partsOf, realEdits, takeUp } from "../../tools/routes/routeModel.js";

const PY = process.platform === "win32" ? "py" : "python3";
const map = JSON.parse(readFileSync("map/europe_full/map.json", "utf8"));
const parts = partsOf(map), rules = createRules(map);

function python(code, input) {
  const r = spawnSync(PY, ["-c", `import sys, json\nsys.path.insert(0, "tools")\ndata = json.load(sys.stdin)\n${code}`], { encoding: "utf8", input: JSON.stringify(input), maxBuffer: 1e8 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
/** Some lines of a kind, bent out of place, so that they break rules. */
const bent = (kind, every, by) => [...parts.values()].filter((p) => p.kind === kind).filter((_, i) => i % every === 0)
  .map((p, i) => ({ key: p.key, a: p.a, b: p.b, line: p.line.length > 2 ? p.line.map((q, j) => (j === 1 ? [q[0] + by * (i % 3 - 1), q[1] + by] : q)) : [p.line[0], [(p.line[0][0] + p.line[1][0]) / 2 + by, (p.line[0][1] + p.line[1][1]) / 2 - by], p.line[1]] }));

test("the editor measures roads and lines at sea as the tools that draw them", () => {
  const roads = bent("road", 9, 0.6), sea = bent("sea", 5, 0.4), lanes = bent("lane", 3, 0.7);
  const py = python(`
from build_ways import Land, judge
from sea_ways import Shore
from forks import closeness
m = json.load(open("map/europe_full/map.json", encoding="utf-8")); land = Land(m); shore = Shore(m, land)
j = [judge(land, r["line"], r["a"], r["b"]) for r in data["roads"]]
print(json.dumps({"roads": [[r["wet"], r["astray"]] for r in j], "sea": [shore.offences(r["line"], True) for r in data["sea"]], "lanes": [shore.offences(r["line"]) for r in data["lanes"]],
  "close": [closeness(a["line"], b["line"]) for a, b in zip(data["roads"], data["roads"][1:])]}))`, { roads, sea, lanes });
  roads.forEach((r, i) => { const j = rules.land.judge(r.line, r.a, r.b); assert.ok(Math.abs(j.wet - py.roads[i][0]) < 1e-6 && Math.abs(j.astray - py.roads[i][1]) < 1e-6, `${r.key}: ${JSON.stringify(j)} ${py.roads[i]}`); });
  for (const [kind, list, port] of [["sea", sea, true], ["lanes", lanes, false]]) list.forEach((r, i) => { const o = rules.land.offences(r.line, port); assert.deepEqual([o.on, o.close], py[kind][i], r.key); });
  roads.slice(1).forEach((r, i) => assert.ok(Math.abs(closeness(roads[i].line, r.line) - py.close[i]) < 1e-6));
  assert.ok(py.roads.some(([, a]) => a > 0.04) && py.sea.some(([on]) => on > 5), "some of them do break rules");
});

test("the map as it is has nothing to complain about", () => {
  for (const id of parts.keys()) assert.deepEqual(rules.problems(id, parts), [], id);
});

test("a road over the sea, a lane over land and a cut are told", () => {
  const told = (id, line) => rules.problems(id, partsOf(map, { [id]: line })).join("; ");
  const road = parts.get("road:prov_champagne|prov_flanders"), lane = [...parts.values()].find((p) => p.kind === "lane");
  assert.match(told(road.id, [road.line[0], [1, 53], road.line.at(-1)]), /over water/);
  assert.match(told(lane.id, [lane.line[0], parts.get("road:prov_bohemia|prov_znojmo").line[0], lane.line.at(-1)]), /over land/);
  const [a, b] = [parts.get("road:prov_bohemia|prov_znojmo"), parts.get("road:prov_moravia|prov_nyitra")];
  assert.match(told(a.id, [a.line[0], b.line[0], b.line.at(-1), a.line.at(-1)]), /cuts through/);
});

const shared = [...parts.values()].filter((p) => p.kind === "road").map((p) => takeUp(parts, p.id)).find((d) => d.along.some((f) => f.n > 2 || f.rest.length > 1));

test("bends come and go, the ends stay", () => {
  const draft = takeUp(parts, "road:prov_aragon|prov_castile"), more = addBend(parts, draft, 0, [-2.00004, 41.5]);
  assert.equal(more.line.length, draft.line.length + 1);
  assert.deepEqual(more.line[1], [-2, 41.5]);
  assert.deepEqual(dropBend(parts, more, 1).line, draft.line);
  assert.equal(dropBend(parts, draft, 0), draft, "an end is no bend");
});

test("a shared stretch moves together, or alone when asked", () => {
  const f = shared.along[0], at = parts.get(shared.id).a === f.place ? 1 : shared.line.length - 2;
  const moved = f.n > 2 ? moveBend(shared, at, [shared.line[at][0] + 0.05, shared.line[at][1]]) : addBend(parts, shared, parts.get(shared.id).a === f.place ? 0 : shared.line.length - 2, [shared.line[0][0], shared.line[0][1] + 0.05]);
  const lines = linesOf(parts, moved), n = moved.along[0].n, now = partsOf(map, lines);
  assert.deepEqual(outOf(now.get(f.id), f.place).slice(0, n), outOf(now.get(shared.id), f.place).slice(0, n), "the same way at first");
  assert.ok(samePoint(outOf(now.get(f.id), f.place).at(-1), outOf(parts.get(f.id), f.place).at(-1)), "and on to its own end");
  assert.deepEqual(Object.keys(linesOf(parts, moved, false)), [shared.id]);
});

test("a port moves along its shore with every line that ends there; only its coast road counts anew", () => {
  const port = "port:prov_flanders|sea_narrow_seas", was = parts.get("coast:prov_flanders|sea_narrow_seas").line.at(-1);
  const corners = shoreCorners(map)("prov_flanders"), to = corners.filter((c) => dist(c, was) > 15 && dist(c, was) < 60)[0];
  const lines = movePort(parts, port, to), out = exportEdits(map, lines);
  assert.equal(Object.keys(lines).length, partsAt(parts, port).length);
  for (const id of Object.keys(lines)) assert.deepEqual(outOf(partsOf(map, lines).get(id), port)[0], to);
  const old = map.seas.shores["prov_flanders|sea_narrow_seas"], now = out.shores["prov_flanders|sea_narrow_seas"];
  assert.deepEqual(now.at, to);
  assert.notEqual(now.km, old.km);
  assert.deepEqual(Object.keys(out.shores), Object.keys(map.seas.shores).filter((k) => k.startsWith("prov_flanders|")), "all the shores of the province");
});

test("the text holds only what changed, and lengths stay when only bends move", () => {
  const lane = map.seas.links.find((l) => !l.stubs && l.via?.length > 2), id = `lane:${lane.a}|${lane.b}`, line = parts.get(id).line;
  const edits = { [id]: line.with(1, [line[1][0] + 0.1, line[1][1]]), "road:prov_aragon|prov_castile": parts.get("road:prov_aragon|prov_castile").line };
  assert.deepEqual(Object.keys(realEdits(map, edits)), [id]);
  const out = exportEdits(map, edits), km = python(`
from maplib import lane_km
m = json.load(open("map/europe_full/map.json", encoding="utf-8")); z = {x["id"]: x for x in m["seas"]["zones"]}
print(json.dumps(lane_km(next(l for l in m["seas"]["links"] if [l["a"], l["b"]] == data), z)))`, [lane.a, lane.b]);
  assert.deepEqual([out.map, out.roads, out.shores], ["europe_full", {}, {}]);
  assert.ok(Math.abs(out.lanes[id.slice(5)].km - km) < 0.1, `${out.lanes[id.slice(5)].km} ${km}`);
  assert.deepEqual(partsOf(mapWith(map, edits)).get(id).line, edits[id]);
  assert.notDeepEqual(mapWith(map, edits), map);
});

test("kept edits that no longer fit the map are left out", () => {
  const id = "road:prov_aragon|prov_castile", line = parts.get(id).line;
  const kept = fitEdits(map, { [id]: [[0, 0], [-2, 41.5], [1, 1]], "road:prov_x|prov_y": line, "road:prov_bohemia|prov_znojmo": "x", "lane:a|b": null });
  assert.deepEqual(kept, { [id]: [line[0], [-2, 41.5], line.at(-1)] });
  assert.ok(kmOf(kept[id]) > 0);
});

test("apply_routes.py takes good routes and refuses bad ones, and writes nothing unless told", async () => {
  const dir = mkdtempSync(join(tmpdir(), "routes-")), before = readFileSync("map/europe_full/routes_src.json", "utf8");
  const apply = (name, change) => { const file = join(dir, `${name}.json`); writeFileSync(file, JSON.stringify({ map: "europe_full", ...change })); const p = spawn(PY, ["tools/apply_routes.py", file]); let stdout = "";
    for (const s of [p.stdout, p.stderr]) s.setEncoding("utf8").on("data", (d) => { stdout += d; });
    return new Promise((done, fail) => p.on("error", fail).on("close", (status) => done({ status, stdout }))); };
  try {
    const [good, wet, unknown] = await Promise.all([
      apply("good", { roads: { "prov_abruzzo|prov_apulia": [[14.6, 41.75]] } }),
      apply("wet", { roads: { "prov_champagne|prov_flanders": [[1, 53]] } }),
      apply("unknown", { roads: { "prov_x|prov_y": [] }, lanes: { "sea_x|sea_y": 3 } }),
    ]);
    assert.equal(good.status, 0, good.stdout);
    assert.match(good.stdout, /1 routes change/);
    assert.equal(wet.status, 1);
    assert.match(wet.stdout, /over water/);
    assert.equal(unknown.status, 1);
    assert.match(unknown.stdout, /no such route/);
    assert.equal(readFileSync("map/europe_full/routes_src.json", "utf8"), before);
  } finally { rmSync(dir, { recursive: true }); }
});

test("a rebuild leaves a route drawn by hand alone, and the validator tells when the map strays from one", () => {
  const [fixed, free, wrong, right] = python(`
from forks import Net
from fixed_routes import problems, put
box = lambda x0, x1, y0, y1: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]
road = lambda *ids: [{"id": i, "link": "land"} for i in ids]
m = {"id": "small", "provinces": [{"id": "a", "lon": 10, "lat": 50, "polygon": box(9, 11, 49, 51), "neighbors": road("b", "c")},
                   {"id": "b", "lon": 13, "lat": 50.3, "polygon": box(11, 14, 50, 51), "neighbors": road("a")},
                   {"id": "c", "lon": 13, "lat": 49.7, "polygon": box(11, 14, 49, 50), "neighbors": road("a")}],
     "background": {"frame": {"lonMin": -2, "lonMax": 15, "latMin": 48, "latMax": 53, "pixelDeg": 0.02}, "offMap": {}}, "ways": {"a|b": {"border": 0.33}, "a|c": {"border": 0.33}}}
src = {"roads": {"a|b": [[11.5, 50.2]]}, "lanes": {}, "shores": {}}
wrong = problems(m, src); put(m, src); right = problems(m, src)
net = Net(m, fixed=frozenset([("road", "a|b")])); net.gather(); net.store()
print(json.dumps([m["ways"]["a|b"].get("via"), m["ways"]["a|c"].get("via"), wrong, right]))`, null);
  assert.ok(fixed.some((p) => samePoint(p, [11.5, 50.2])), JSON.stringify(fixed));
  assert.ok(free === null || free.length > 0);
  assert.equal(wrong.length, 1);
  assert.deepEqual(right, []);
});
