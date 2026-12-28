// Terrain facts from terrain.json: the climate zone of a province (mirror of tools/maplib.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { climateZone } from "../../engine/index.js";
import { rules } from "../helpers.js";

const T = rules.terrain;

test("climateZone: from the latitude, using the zones in terrain.json", () => {
  const north = T.climate.zones.find((z) => "minLat" in z);
  const south = T.climate.zones.find((z) => "maxLat" in z);
  const middle = T.climate.zones.find((z) => !("minLat" in z) && !("maxLat" in z));
  assert.equal(climateZone(T, { lat: north.minLat + 0.1 }), north.id);
  assert.equal(climateZone(T, { lat: north.minLat }), north.id, "the bound itself belongs to the zone");
  assert.equal(climateZone(T, { lat: south.maxLat - 0.1 }), south.id);
  assert.equal(climateZone(T, { lat: (north.minLat + south.maxLat) / 2 }), middle.id);
});

test("climateZone: an explicit climate in the map wins", () => {
  const south = T.climate.zones.find((z) => "maxLat" in z);
  assert.equal(climateZone(T, { lat: 70, climate: south.id }), south.id);
});

for (const id of ["europe_full", "europe"]) {
  test(`climateZone matches tools/maplib.py on every province of ${id} (docs/maps/${id}/1200.md)`, async () => {
    const md = await readFile(new URL(`../../docs/maps/${id}/1200.md`, import.meta.url), "utf8");
    const map = JSON.parse(await readFile(new URL(`../../map/${id}/map.json`, import.meta.url), "utf8"));
    const byName = Object.fromEntries(map.provinces.map((p) => [p.name, p]));
    let checked = 0;
    for (const line of md.split("\n")) {
      const cells = line.split("|").map((c) => c.trim());
      // | Province | Seat | Terrain | Main | Features | Climate | …
      const p = byName[(cells[1] ?? "").replace(/^[★🏰\s]+/u, "")]; // names are unique; seats need not be ("—")
      if (!p || cells[3] !== p.terrain) continue;
      assert.equal(climateZone(T, p), cells[6], `${p.name}`);
      checked += 1;
    }
    assert.equal(checked, map.provinces.length);
  });
}
