// Map geometry: projection, polygon hit-testing and shared borders, on the Europe map and the
// 5-province test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createProjection, frameOf, MAP_WIDTH } from "../../ui/map/projection.js";
import { bordersOf, createHitTester, joinSegments, labelPoint, pointInRings, ringsPath } from "../../ui/map/geometry.js";

const load = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const europe = load("map/europe/map.json");
const full = load("map/europe_full/map.json");
const tiny = load("tests/fixtures/maps/tiny/map.json");

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const links = (m, kinds) => new Set(m.provinces.flatMap((p) => p.neighbors.filter((n) => kinds.includes(n.link)).map((n) => pairKey(p.id, n.id))));
const sharedPairs = (m) => new Set(bordersOf(m).filter((b) => b.b && !b.b.startsWith("offmap:")).map((b) => pairKey(b.a, b.b)));

test("projection: the map frame, the build_shapes.py scale, and a round trip", () => {
  const frame = frameOf(europe);
  assert.deepEqual(frame, { lonMin: -2.5, lonMax: 33.1, latMin: 34.3, latMax: 58.3, scaleLat: 49.95 });
  const proj = createProjection(frame);
  assert.equal(proj.width, MAP_WIDTH);
  assert.deepEqual(proj.toXY(-2.5, 58.3), [0, 0]);
  const [x, y] = proj.toXY(33.1, 34.3);
  assert.ok(Math.abs(x - MAP_WIDTH) < 1e-9 && Math.abs(y - proj.height) < 1);
  const [lon, lat] = proj.toLonLat(...proj.toXY(16.37, 48.21));
  assert.ok(Math.abs(lon - 16.37) < 1e-9 && Math.abs(lat - 48.21) < 1e-9);
  // Equal scale: one degree of latitude is longer than one of longitude by 1/kx.
  assert.ok(Math.abs((proj.toXY(0, 47.25)[0] - proj.toXY(1, 47.25)[0]) / proj.unitsPerDegLat + proj.kx) < 1e-9);
});

test("projection: a map without a background frame gets the provinces' extent plus a margin", () => {
  const f = frameOf(tiny);
  assert.ok(f.lonMin < 7 && f.lonMax > 13.4 && f.latMin < 48.2 && f.latMax > 52);
  assert.ok(createProjection(f).height > 0);
});

test("pointInRings: even-odd handles islands and holes", () => {
  const outer = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const hole = [[4, 4], [6, 4], [6, 6], [4, 6]];
  const island = [[20, 0], [22, 0], [22, 2], [20, 2]];
  const rings = [outer, hole, island];
  assert.equal(pointInRings(rings, 1, 1), true);
  assert.equal(pointInRings(rings, 5, 5), false, "in the hole");
  assert.equal(pointInRings(rings, 21, 1), true, "on the island");
  assert.equal(pointInRings(rings, 15, 1), false, "at sea");
});

for (const [name, m] of [["All Europe", full], ["Europe", europe], ["test map", tiny]]) {
  test(`hit-testing (${name}): every seat and every label point is inside its own province`, () => {
    const hit = createHitTester(m);
    for (const p of m.provinces) {
      assert.equal(hit(p.lon, p.lat), p.id, `seat of ${p.id}`);
      assert.equal(hit(...labelPoint(p)), p.id, `label of ${p.id}`);
    }
  });
}

test("hit-testing: sea and land outside the map are no province", () => {
  const hit = createHitTester(europe);
  assert.equal(hit(15.0, 43.0), null, "Adriatic Sea");
  assert.equal(hit(12.5, 41.9), null, "Rome (off-map Italy)");
  assert.equal(createHitTester(tiny)(11.3, 49.0), null, "the strait between Fenmoor and Highcrag");
});

test("shapes (test map): shared borders are exactly the land and pass links", () => {
  assert.deepEqual([...sharedPairs(tiny)].sort(), [...links(tiny, ["land", "pass"])].sort());
});

for (const [name, m] of [["All Europe", full], ["Europe", europe]]) {
  test(`shapes (${name}): neighbours share exact borders; every land/pass link is one`, () => {
    const shared = sharedPairs(m);
    for (const k of links(m, ["land", "pass"])) assert.ok(shared.has(k), `${k} has no shared border`);
    // Borders without a land/pass link are straits, or touches shorter than build_shapes.py's
    // MIN_TOUCH (3 px at pixelDeg 0.025, the same ground length on a finer grid), which do not count as adjacency.
    const straits = links(m, ["strait"]);
    const { pixelDeg } = m.background.frame;
    const kx = createProjection(frameOf(m)).kx;
    for (const b of bordersOf(m)) {
      if (!b.b || b.b.startsWith("offmap:")) continue;
      const k = pairKey(b.a, b.b);
      if (links(m, ["land", "pass"]).has(k) || straits.has(k)) continue;
      const deg = b.lines.flatMap((l) => l.slice(1).map((q, i) => Math.hypot((q[0] - l[i][0]) * kx, q[1] - l[i][1]))).reduce((s, v) => s + v, 0);
      assert.ok(deg < 3 * 0.025, `${k} shares ${(deg / pixelDeg).toFixed(1)} px of border but is not linked`);
    }
  });

  test(`shapes (${name}): no gaps or overlaps — every edge is used by at most two regions`, () => {
    const count = new Map();
    const all = [...m.provinces.map((p) => p.polygon), ...Object.values(m.background.offMap)];
    for (const rings of all) for (const ring of rings) ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const k = [String(p), String(q)].sort().join("|");
      count.set(k, (count.get(k) ?? 0) + 1);
    });
    assert.deepEqual([...count.values()].filter((n) => n > 2), []);
    // Most land borders are shared: far more edges are used twice than in the old, independently simplified shapes.
    assert.ok([...count.values()].filter((n) => n === 2).length > 500);
  });
}

test("borders: coasts are borders with the sea; each pair appears once", () => {
  const b = bordersOf(tiny);
  const keys = b.map((x) => `${x.a}|${x.b}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(b.filter((x) => x.b === null).map((x) => x.a).sort(), tiny.provinces.map((p) => p.id).sort());
  const wg = b.find((x) => x.a === "prov_greenwood" && x.b === "prov_westmarch");
  assert.deepEqual(wg.lines, [[[8.8, 51], [8.8, 50.4]]].map((l) => (wg.lines[0][0][1] === 51 ? l : l.reverse())));
});

test("joinSegments: joins chains and loops", () => {
  const chain = joinSegments([[[2, 0], [3, 0]], [[0, 0], [1, 0]], [[1, 0], [2, 0]]]);
  assert.equal(chain.length, 1);
  assert.deepEqual(chain[0].map(String).sort(), ["0,0", "1,0", "2,0", "3,0"]);
  const loop = joinSegments([[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 0]]]);
  assert.equal(loop.length, 1);
  assert.equal(loop[0].length, 4);
});

test("ringsPath: one closed subpath per ring", () => {
  const proj = createProjection(frameOf(tiny));
  const d = ringsPath(tiny.provinces[0].polygon, proj);
  assert.match(d, /^M[\d.]+,[\d.]+(L[\d.]+,[\d.]+){4}Z$/);
});
