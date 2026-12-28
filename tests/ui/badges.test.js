// Marks on the map (D-169): resource coins, building tiles and built roads. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RESOURCES } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { BADGE, buildingTiles, layoutBadges, RESOURCE_COLORS, rowOffset } from "../../ui/map/badges.js";
import { builtRoadMarks, builtRoadWidths, builtRoadPaths, createMapModel } from "../../ui/map/mapSvg.js";
import { buildingIconName, ICONS, resourceIconName } from "../../ui/parts/icons.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const ALL = { resources: true, buildings: true };
const order = Object.keys(rules.data.buildings.buildings);
const count = (s, re) => (s.match(re) ?? []).length;

test("tiles: the fort first, then buildings in the order of the data; no tile for roads", () => {
  assert.deepEqual(buildingTiles({ fortLevel: 2, buildings: { church: 1, road: 2, farmland: 3 } }, order),
    [{ id: "fortifications", level: 2 }, { id: "farmland", level: 3 }, { id: "church", level: 1 }]);
  assert.deepEqual(buildingTiles({ fortLevel: 0, buildings: {} }, order), []);
});

test("out of sight only the fort is shown: its buildings are unknown", () => {
  assert.deepEqual(buildingTiles({ fortLevel: 1, buildings: null }, order), [{ id: "fortifications", level: 1 }]);
});

test("detail grows with the province on screen: nothing, the coin, then the tiles", () => {
  assert.deepEqual(layoutBadges(4, 30, ALL), { coin: null, tiles: [] });
  const mid = layoutBadges(4, 60, ALL);
  assert.deepEqual(mid.coin, [0, 0]);
  assert.equal(mid.tiles.length, 0);
  assert.equal(layoutBadges(4, 200, ALL).tiles.length, 4);
});

test("tiles take two rows at most, inside the province and never on top of each other", () => {
  for (const [n, width] of [[4, 200], [8, 130], [9, 140]]) {
    const { coin, tiles } = layoutBadges(n, width, ALL);
    const all = [coin, ...tiles];
    assert.equal(tiles.length, n);
    assert.ok(all.every(([x, y]) => Math.abs(x) + BADGE.tile / 2 <= width / 2 && (y === 0 || y === BADGE.row)));
    for (const a of all) for (const b of all) if (a !== b) assert.ok(a[1] !== b[1] || Math.abs(a[0] - b[0]) >= BADGE.tile);
  }
  assert.equal(layoutBadges(12, 100, ALL).tiles.length, 0, "too many to fit: only the coin");
});

test("each kind can be switched off", () => {
  assert.equal(layoutBadges(3, 200, { resources: false, buildings: true }).coin, null);
  assert.deepEqual(layoutBadges(3, 200, { resources: true, buildings: false }), { coin: [0, 0], tiles: [] });
});

test("the row moves below a city that would be behind it", () => {
  assert.equal(rowOffset(200, 13, 1, 60), BADGE.below);
  assert.ok(rowOffset(5, 13, 1, 60) - BADGE.coin / 2 > 13);
});

test("every resource has a colour and a drawing, every building a drawing of its own", () => {
  for (const r of RESOURCES) { assert.ok(RESOURCE_COLORS[r], r); assert.equal(resourceIconName(r), r); }
  for (const b of order) { assert.ok(ICONS[buildingIconName(b)], b); assert.notEqual(buildingIconName(b), "build", b); }
});

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const model = createMapModel(files.map);

test("a built road is bold half way to every neighbour by land, wider at level 2", () => {
  const links = (id, kinds) => files.map.provinces.find((p) => p.id === id).neighbors.filter((n) => kinds.includes(n.link)).length;
  const id = files.map.provinces[0].id;
  const one = builtRoadPaths(model, (p) => (p === id ? 1 : 0));
  assert.equal(count(one[1], /M/g), links(id, ["land", "pass"]));
  assert.equal(one[2], "");
  assert.equal(builtRoadPaths(model, (p) => (p === id ? 2 : 0))[2], one[1]);
  assert.equal(builtRoadPaths(model, (p) => (p === id ? 9 : 0))[2], one[1], "higher levels than drawn look like the highest");
  assert.equal(builtRoadMarks(model, () => 0), "");
  const parts = (level) => [...builtRoadMarks(model, (p) => (p === id ? level : 0), 1).matchAll(/data-part="(\w+)"/g)].map((x) => x[1]);
  assert.deepEqual([parts(1), parts(2)], [["edge"], ["edge", "bed"]], "a paved road has light between two lines (D-255)");
  assert.ok(builtRoadWidths(2, 0.7).edge < builtRoadWidths(2, 2).edge, "thinner when the map is small");
});
