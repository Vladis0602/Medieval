// Only what is in view is on the base map (D-226).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel, ownerBorders } from "../../ui/map/mapSvg.js";
import { createViewFilter } from "../../ui/map/inView.js";
import { loadMapFiles } from "../../host/loadGame.js";

const { map, scenario } = await loadMapFiles("europe", "1200");
const model = createMapModel(map);
const filter = createViewFilter(model);
const ownerOf = (id) => scenario.provinces[id]?.owner;
const lines = (d) => new Set(d.split("M").filter(Boolean));

test("with the whole map in view nothing is left out", () => {
  const all = [0, 0, model.proj.width, model.proj.height];
  assert.equal(filter.provinces(all, 1).size, model.provinces.length);
  const now = filter.borders(all, 1, ownerOf), whole = ownerBorders(model, ownerOf);
  assert.deepEqual(lines(now.realm), lines(whole.realm));
  assert.deepEqual(lines(now.internal), lines(whole.internal));
  assert.ok(now.coast.length > 0);
});

test("up close every province and border that reaches into the view is there, and far ones are not", () => {
  const [x, y] = model.proj.toXY(map.provinces[0].lon, map.provinces[0].lat);
  const area = [x - 60, y - 60, 120, 120];
  const seen = filter.provinces(area, 3);
  assert.ok(seen.size < model.provinces.length / 2, `${seen.size} of ${model.provinces.length}`);
  for (let i = 0; i <= 40; i++) for (let k = 0; k <= 40; k++) {
    const id = model.hitTest(...model.proj.toLonLat(area[0] + i * 3, area[1] + k * 3));
    if (id) assert.ok(seen.has(id), id);
  }
  const near = filter.borders(area, 3, ownerOf), whole = ownerBorders(model, ownerOf);
  const inside = (line) => line.split("L").some((p) => { const [px, py] = p.split(",").map(Number); return px >= area[0] && px <= area[0] + 120 && py >= area[1] && py <= area[1] + 120; });
  for (const kind of ["realm", "internal"]) for (const line of lines(whole[kind])) if (inside(line)) assert.ok(lines(near[kind]).has(line), kind);
  assert.ok(near.coast.length + near.realm.length < (filter.borders([0, 0, model.proj.width, model.proj.height], 1, ownerOf).coast.length + whole.realm.length) / 2);
});
