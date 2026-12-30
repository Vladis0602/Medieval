// Rivers bend where they slant over a road, so that bridges form a cross with them (D-309).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMapFiles } from "../../host/loadGame.js";
import { bentRiver, crossingFinder, drawnRivers, dryRoads, joined, roundCourse, SQUARE } from "../../ui/map/crossRivers.js";
import { FLATTEST, riverCrossings } from "../../ui/map/bridges.js";
import { createMapModel } from "../../ui/map/mapSvg.js";

const roads = [[[0, 0], [100, 0]]], find = crossingFinder(roads), anywhere = () => true;
const slant = Array.from({ length: 21 }, (_, i) => [i * 5, (i - 10) * 1]);
const hits = (river) => find(roundCourse(river));

test("a river that slants over a road is bent to cross it squarely, once; its ends stay", () => {
  assert.ok(hits(slant)[0].square < 15);
  const bent = bentRiver(slant, roads, find, anywhere);
  assert.equal(hits(bent).length, 1);
  assert.ok(hits(bent)[0].square >= SQUARE, `${hits(bent)[0].square}`);
  assert.deepEqual([bent[0], bent.at(-1)], [slant[0], slant.at(-1)]);
});

test("a river that weaves over a road and comes back stays on its side", () => {
  const weave = Array.from({ length: 21 }, (_, i) => [i * 5, i > 6 && i < 14 ? (i % 2 ? 1.5 : -1.5) : -4]);
  assert.ok(hits(weave).length >= 4);
  assert.equal(hits(bentRiver(weave, roads, find, anywhere)).length % 2, 0);
  assert.ok(hits(bentRiver(weave, roads, find, anywhere)).length < hits(weave).length);
});

test("a river that crosses well, or has no room to bend, stays as it is", () => {
  const square = [[50, -20], [50, -10], [50, 0], [50, 10], [50, 20]];
  assert.deepEqual(bentRiver(square, roads, find, anywhere), square);
  assert.deepEqual(bentRiver(slant, roads, find, () => false), slant);
});

test("a side river follows the river it flows into", () => {
  const main = [[0, 0], [50, 0], [100, 0]], moved = [[0, 0], [50, 6], [100, 0]], side = [[50, 30], [50, 0]];
  const [, now] = joined([main, side], [moved, side]);
  assert.ok(now.length === 3 && now[2][1] > 1);
  assert.deepEqual(joined([main, side], [main, side]), [main, side]);
});

for (const [id, scenario] of [["europe_full", "1200"], ["europe", "1200"], ["random_14", "equal"]]) {
  test(`${id}: every bridge crosses its river, and hardly a road is left that runs along one`, async () => {
    const model = createMapModel((await loadMapFiles(id, scenario)).map), roadLines = dryRoads(model), all = crossingFinder(roadLines);
    const seats = model.mapData.provinces.map((p) => model.proj.toXY(p.lon, p.lat));
    // Under a town no bridge is seen.
    const seen = drawnRivers(model).flatMap((r) => r.lines).flatMap((l) => all(roundCourse(l))).filter((h) => !seats.some(([x, y]) => Math.hypot(x - h.x, y - h.y) < 5));
    const flat = seen.filter((h) => h.square < FLATTEST);
    assert.ok(flat.length <= seen.length * 0.02, `${flat.length} of ${seen.length}: ${flat.map((h) => `${h.x | 0},${h.y | 0}`).join(" ")}`);
    assert.ok(riverCrossings(model).length > 30);
    assert.equal(drawnRivers(model), drawnRivers(model), "worked out once");
  });
}
