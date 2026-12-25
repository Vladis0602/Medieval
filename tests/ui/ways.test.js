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

test("half a road is the border, wherever it lies on the line, both ways round (D-207)", () => {
  const w = createWays(seats, { ...model, mapData: { ways: { "a|b": { border: 0.2 }, "b|c": { border: 0.8, wet: [[0.4, 0.9]] } } } });
  assert.deepEqual(w.at("a", "b", 0.5), [2, 0]);
  assert.deepEqual(w.at("b", "a", 0.5), [2, 0]);
  assert.deepEqual(w.at("a", "b", 0.25), [1, 0]);
  assert.deepEqual(w.at("a", "b", 0.75).map(Math.round), [6, 0]);
  assert.deepEqual(w.part("a", "b", 0, 0.5), [[0, 0], [2, 0]]);
  for (const s of [0.1, 0.2, 0.6]) assert.ok(Math.abs(w.at("a", "b", w.share("a", "b", s))[0] - 10 * s) < 1e-9);
  assert.deepEqual(w.wet("b", "c").map((x) => x.map((y) => Math.round(y * 1000) / 1000)), [[0.25, 0.75]]);
  assert.deepEqual(roadAt([{ a: "a", b: "b" }], w, (u, v) => [u, v], 6, 0.3, 1), { a: "a", b: "b", f: 0.75 });
});

for (const id of ["europe", "europe_full"]) {
  test(`every road of ${id} runs through its two provinces only, crosses their border once and stays dry`, () => {
    const map = JSON.parse(readFileSync(new URL(`../../map/${id}/map.json`, import.meta.url), "utf8"));
    const all = { provinces: [...map.provinces, ...Object.entries(map.background.offMap).map(([k, polygon]) => ({ id: k, polygon }))] };
    const m = createMapModel(map), over = createHitTester(all), way = m.ways;
    const bad = [];
    for (const { a, b, link } of roadLinks(map)) {
      const { border } = map.ways[`${a}|${b}`];
      let astray = 0, wet = 0;
      const n = 120;
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n, at = over(...m.proj.toLonLat(...way.at(a, b, way.share(a, b, s))));
        if (!at) wet++;
        else if (at !== (s < border ? a : b)) astray++;
      }
      if (astray > 4 || (link !== "strait" && wet > 8)) bad.push(`${a} ${b}: astray ${astray}, wet ${wet} of ${n}`);
    }
    assert.deepEqual(bad, []);
    assert.ok(roadPaths(m).ferry.length > 0);
  });
}
