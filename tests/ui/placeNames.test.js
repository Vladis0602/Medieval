// Nothing written or drawn on the map lies on something else (D-261): towns first, then province names, then
// coins and tiles, then the names of the waters. On both maps, at every zoom.
import test from "node:test";
import assert from "node:assert/strict";
import { loadMapFiles } from "../../host/loadGame.js";
import { seaChart } from "../../ui/map/fleets.js";
import { layoutLabels } from "../../ui/map/labels.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { namePlaces, placeBadges, placeNames } from "../../ui/map/placeNames.js";
import { waterNameMarks, waterPlaces } from "../../ui/map/waters.js";

const ALL = { resources: true, buildings: true };
const touch = (a, b) => a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01;
const none = (one, other, what) => { for (const [i, a] of one) for (const [j, b] of other) assert.ok((one === other && i === j) || !touch(a, b), `${what}: ${i} on ${j}`); };

for (const mapId of ["europe_full", "europe"]) {
  test(`${mapId}: names, castles, coins and waters keep clear of each other at every zoom`, async () => {
    const { map, scenario } = await loadMapFiles(mapId, "1200"), model = createMapModel(map);
    const places = namePlaces(model, seaChart(model)), waters = waterPlaces(model), capitals = new Set(scenario.realms.map((r) => r.capital));
    for (const ppu of [0.6, 0.9, 1.1, 1.5, 2, 2.6, 3.4, 5, 8, 14]) {
      const placed = placeNames(places, ppu, capitals), badges = placeBadges(places, placed, ppu, (id) => (capitals.has(id) ? 5 : 2), ALL);
      const names = [...placed.names].map(([id, n]) => [id, n.box]), towns = [...placed.towns], coins = [...badges].map(([id, b]) => [id, b.box]);
      none(names, towns, `name on town at ${ppu}`);
      none(names, names, `name on name at ${ppu}`);
      none(coins, [...names, ...towns], `coin at ${ppu}`);
      none(coins, coins, `coin on coin at ${ppu}`);
      const land = [...names, ...towns, ...coins].map(([id, b]) => [id, b.map((v) => v / ppu)]);
      const water = waterNameMarks(waters, ppu, land.map(([, b]) => b)).flatMap((n) => n.boxes.map((b) => [n.id, b]));
      none(water, land, `water at ${ppu}`);
      const fit = Object.values(layoutLabels(model.labels, ppu)).filter((l) => l.visible).length;
      assert.ok(names.length >= fit * 0.98, `${names.length} of ${fit} names find room at ${ppu}`);
    }
    assert.equal(placeNames(places, 14, capitals).names.size, model.provinces.length, "every name up close");
  });
}
