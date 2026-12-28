// Little bridges where roads cross rivers (D-262).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMapFiles } from "../../host/loadGame.js";
import { bridgeMarks, BRIDGES_PPU, riverCrossings } from "../../ui/map/bridges.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { seaChart } from "../../ui/map/fleets.js";
import { namePlaces, placeBadges, placeNames } from "../../ui/map/placeNames.js";

const at = (x, y, width = 1, angle = 0) => ({ x, y, width, angle });
const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

test("bridges show up close only, and grow with a wide river", () => {
  assert.deepEqual(bridgeMarks([at(10, 10)], BRIDGES_PPU - 0.1, []), []);
  const [small] = bridgeMarks([at(10, 10)], 5, []), [large] = bridgeMarks([at(10, 10, 6)], 5, []);
  assert.ok(large.box[2] - large.box[0] > small.box[2] - small.box[0]);
});

test("a bridge gives way to what is written and drawn, and comes back further in", () => {
  const name = (ppu) => [10 - 20 / ppu, 11, 10 + 20 / ppu, 11 + 12 / ppu]; // the same size on screen, below the bridge
  assert.equal(bridgeMarks([at(10, 10)], 3, [name(3)]).length, 0);
  assert.equal(bridgeMarks([at(10, 10)], 9, [name(9)]).length, 1);
});

test("of two bridges close together the one over the wider river stays, until there is room for both", () => {
  const two = [at(10, 10, 1.4), at(15, 10, 0.8)];
  assert.deepEqual(bridgeMarks(two, 3, []).map((b) => b.x), [10]);
  assert.equal(bridgeMarks(two, 8, []).length, 2);
});

for (const id of ["europe_full", "europe"]) {
  test(`${id}: bridges lie on roads and rivers, clear of towns, names, marks and each other`, async () => {
    const { map, scenario } = await loadMapFiles(id, "1200");
    const model = createMapModel(map), crossings = riverCrossings(model), places = namePlaces(model, seaChart(model));
    const capitals = new Set(scenario.realms.map((r) => r.capital));
    assert.ok(crossings.length > 100);
    for (const ppu of [3, 5, 10]) {
      const placed = placeNames(places, ppu, capitals), badges = placeBadges(places, placed, ppu, () => 2, { resources: true, buildings: true });
      const taken = [...placed.towns.values(), ...placed.ports, ...[...placed.names.values()].map((n) => n.box), ...[...badges.values()].map((b) => b.box)].map((b) => b.map((v) => v / ppu));
      const bridges = bridgeMarks(crossings, ppu, taken);
      assert.ok(bridges.length > 50, `${ppu}: ${bridges.length}`);
      for (const b of bridges) assert.ok(!taken.some((t) => hits(b.box, t)), `${ppu}: ${b.id}`);
      for (const [i, b] of bridges.entries()) for (const o of bridges.slice(i + 1)) assert.ok(Math.hypot(b.x - o.x, b.y - o.y) * ppu >= 24);
    }
  });
}
