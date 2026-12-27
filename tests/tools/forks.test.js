// Routes that are too close share a stretch and fork, and lines at sea keep off the land (D-250).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const PY = process.platform === "win32" ? "py" : "python3";

function python(code) {
  const r = spawnSync(PY, ["-c", `import sys, json\nsys.path.insert(0, "tools")\n${code}`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test("closeness: 0 for routes well apart or with a clear fork, more the longer they run side by side", () => {
  const [apart, side, fork, same] = python(`
from forks import closeness
a = [[10, 50], [13, 50]]
print(json.dumps([closeness(a, [[10, 50], [12, 52]]), closeness(a, [[10, 50], [13, 50.15]]), closeness(a, [[10, 50], [11.5, 50], [12.5, 51]]), closeness(a, a)]))`);
  assert.equal(apart, 0);
  assert.ok(side > 12, `side by side: ${side}`);
  assert.equal(fork, 0);
  assert.equal(same, 0, "one line all the way is no smear");
});

test("two roads that leave a town side by side come to share the way and fork clearly", () => {
  const [before, after, ways] = python(`
from forks import Net
box = lambda x0, x1, y0, y1: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]
road = lambda *ids: [{"id": i, "link": "land"} for i in ids]
m = {"provinces": [{"id": "a", "lon": 10, "lat": 50, "polygon": box(9, 11, 49, 51), "neighbors": road("b", "c")},
                   {"id": "b", "lon": 13, "lat": 50.3, "polygon": box(11, 14, 50, 51), "neighbors": road("a")},
                   {"id": "c", "lon": 13, "lat": 49.7, "polygon": box(11, 14, 49, 50), "neighbors": road("a")}],
     "background": {"frame": {"lonMin": -2, "lonMax": 15, "latMin": 48, "latMax": 53, "pixelDeg": 0.02}, "offMap": {}}, "ways": {"a|b": {"border": 0.33}, "a|c": {"border": 0.33}}}
net = Net(m); before = len(net.pairs()); after = net.gather(); net.store()
print(json.dumps([before, len(after), m["ways"]]))`);
  assert.equal(before, 1);
  assert.equal(after, 0);
  assert.ok(ways["a|b"].via || ways["a|c"].via, "one of them bends");
});

test("a line at sea may not touch land, and must keep its distance where there is room", () => {
  const [over, near, wide] = python(`
from build_ways import Land
from sea_ways import Shore
m = {"provinces": [{"id": "a", "lon": 1, "lat": 50.5, "polygon": [[[0, 50], [2, 50], [2, 51], [0, 51]]], "neighbors": []}], "background": {"frame": {"lonMin": -2, "lonMax": 15, "latMin": 48, "latMax": 53, "pixelDeg": 0.02}, "offMap": {}}}
s = Shore(m, Land(m))
print(json.dumps([s.offences([[-1, y], [3, y]]) for y in (50.5, 51.05, 51.4)]))`);
  assert.ok(over[0] > 100, "straight over the land");
  assert.equal(near[0], 0);
  assert.ok(near[1] > 60, "5 km off a straight coast is too near");
  assert.deepEqual(wide, [0, 0]);
});

test("a ship may pass a crossing on the water, but no road", () => {
  const [ship, road] = python(`
from untangle import crossings
P = [{"id": i, "lon": x, "lat": y, "neighbors": n} for i, x, y, n in (("a", 0, 0, [{"id": "b", "link": "strait"}]), ("b", 2, 0, []), ("c", 1, 2, [{"id": "d", "link": "land"}]), ("d", 1, -2, []))]
sea = {"provinces": P, "ways": {"a|b": {}}, "seas": {"zones": [{"id": "sea_x", "lon": 1, "lat": -2}], "shores": {"c|sea_x": {"at": [1, 1]}}}}
print(json.dumps([crossings(sea), crossings({"provinces": P, "ways": {"a|b": {}, "c|d": {}}})]))`);
  assert.deepEqual(ship, []);
  assert.equal(road.length, 1);
});
