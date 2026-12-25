// Roads that stay on land (D-204).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHitTester } from "../../ui/map/geometry.js";
import { roadAt, roadLinks } from "../../ui/map/roads.js";
import { createWays, marchLine } from "../../ui/map/ways.js";
import { createMapModel, roadPaths } from "../../ui/map/mapSvg.js";

const seats = { a: [0, 0], b: [10, 0], c: [10, 10] };
const model = { mapData: { ways: { "a|b": { via: [[0, 5], [10, 5]], wet: [[0.25, 0.5]] } } }, proj: { toXY: (x, y) => [x, y] } };
const ways = createWays(seats, model);

test("a bent road: points by share of its length, both ways round", () => {
  assert.deepEqual(ways.line("a", "b"), [[0, 0], [0, 5], [10, 5], [10, 0]]);
  assert.deepEqual(ways.line("b", "a"), [[10, 0], [10, 5], [0, 5], [0, 0]]);
  assert.deepEqual(ways.at("a", "b", 0.5), [5, 5]);
  assert.deepEqual(ways.at("b", "a", 0.25), [10, 5]);
  assert.deepEqual(ways.part("a", "b", 0.1, 0.5), [[0, 2], [0, 5], [5, 5]]);
  assert.deepEqual(ways.part("a", "b", 0.5, 0.1), [[5, 5], [0, 5], [0, 2]]);
  assert.deepEqual(ways.wet("b", "a"), [[0.5, 0.75]]);
  assert.deepEqual(ways.at("b", "c", 0.5), [10, 5], "others are straight");
  assert.equal(ways.line("a", "nowhere"), null);
});

test("a march follows the roads, from a city or a point on one, to a city or a point", () => {
  assert.deepEqual(marchLine(ways, seats, { seat: "a" }, ["b", "c"]), [[0, 0], [0, 5], [10, 5], [10, 0], [10, 10]]);
  assert.deepEqual(marchLine(ways, seats, { road: { a: "a", b: "b", f: 0.5 } }, ["a"]), [[5, 5], [0, 5], [0, 0]]);
  assert.deepEqual(marchLine(ways, seats, { seat: "c" }, ["b"], { a: "a", b: "b", f: 0.5 }), [[10, 10], [10, 0], [10, 5], [5, 5]]);
  assert.deepEqual(marchLine(ways, seats, { road: { a: "a", b: "b", f: 0.25 } }, [], { a: "b", b: "a", f: 0.25 }), [[0, 5], [10, 5]]);
});

test("a road is aimed at along its bends", () => {
  const at = (x, y) => roadAt([{ a: "a", b: "b" }], ways, (u, v) => [u, v], x, y, 1);
  assert.deepEqual(at(5, 5.5), { a: "a", b: "b", f: 0.5 });
  assert.equal(at(5, 0), null, "not along the straight line");
});

for (const id of ["europe", "europe_full"]) {
  test(`no road on the map of ${id} crosses water; only straits have a ferry`, () => {
    const map = JSON.parse(readFileSync(new URL(`../../map/${id}/map.json`, import.meta.url), "utf8"));
    const all = { provinces: [...map.provinces, ...Object.entries(map.background.offMap).map(([k, polygon]) => ({ id: k, polygon }))] };
    const m = createMapModel(map), dry = createHitTester(all), way = createWays(Object.fromEntries(map.provinces.map((p) => [p.id, [p.lon, p.lat]])), { mapData: map, proj: { toXY: (x, y) => [x, y] } });
    const wet = [];
    for (const { a, b, link } of roadLinks(map)) {
      let n = 0;
      for (let i = 0; i < 60; i++) if (!dry(...way.at(a, b, (i + 0.5) / 60))) n++;
      if (link !== "strait" && n > 3) wet.push(`${a} ${b} ${n}`);
      if (link !== "strait") assert.ok(way.wet(a, b).reduce((s, [x, y]) => s + y - x, 0) < 0.06, `${a} ${b}`);
    }
    assert.deepEqual(wet, []);
    assert.ok(roadPaths(m).ferry.length > 0);
  });
}
