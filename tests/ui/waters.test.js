// Landmark lakes and rivers (D-254).
import test from "node:test";
import assert from "node:assert/strict";
import { loadMapFiles } from "../../host/loadGame.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { glyphPlaces } from "../../ui/map/landMarks.js";
import { insideTest } from "../../ui/map/geometry.js";
import { riverStretches, waterMarks, waterNameMarks, waterNameSize, waterPlaces } from "../../ui/map/waters.js";

test("both maps show their lakes and rivers with their names", async () => {
  for (const [id, some] of [["europe_full", ["Balaton", "Danube", "Vänern", "Volga"]], ["europe", ["Balaton", "Danube"]]]) {
    const model = createMapModel((await loadMapFiles(id, "1200")).map), { lakes, rivers } = model.mapData.waters;
    const marks = waterMarks(model, "#abcdef"), names = waterNameMarks(waterPlaces(model), 4, []).map((n) => n.svg).join("");
    assert.equal(marks.match(/class="lake"/g).length, lakes.length);
    assert.equal(marks.match(/class="river"/g).length, rivers.length);
    for (const small of ["Neusiedl", "Lake Como", "Prespa", "Lough Corrib"]) assert.ok(!names.includes(`>${small}<`), `${small} needs no name`);
    assert.doesNotMatch(marks + names, /NaN|undefined/);
    for (const n of some) assert.ok(names.includes(`>${n}<`), `${id}: ${n}`);
  }
});

test("a river's name is written left to right on a straight stretch, away from what is there already", () => {
  const east = Array.from({ length: 60 }, (_, i) => [i * 4, 50]);
  const [lines] = riverStretches(east.toReversed(), "Danube");
  assert.ok(lines[0][0][0] < lines[0].at(-1)[0]);
  assert.deepEqual(riverStretches(east.slice(0, 4), "Danube"), [], "too short for its name");
  const places = { lakes: [], rivers: [{ id: "r0-0", name: "Danube", lines, box: [0, 50, 236, 50] }] };
  const [free] = waterNameMarks(places, 3, []), town = [free.x - 8, 40, free.x + 8, 60];
  const [moved] = waterNameMarks(places, 3, [town]);
  assert.ok(moved.boxes.every((b) => b[2] <= town[0] || b[0] >= town[2]), "clear of the town");
  assert.deepEqual(waterNameMarks(places, 3, [[-10, 0, 300, 100]]), [], "no free water, no name");
  assert.ok(waterNameSize(10) < waterNameSize(2), "names stop growing on the screen");
});

test("no tree stands in a lake", () => {
  const square = { id: "p", lon: 0, lat: 0, polygon: [[[0, 0], [100, 0], [100, 100], [0, 100]]] }, proj = { toXY: (x, y) => [x, y] };
  const lake = insideTest([[[40, 20], [80, 20], [80, 90], [40, 90]]]), glyph = { gap: 12, reach: 2 };
  const all = glyphPlaces(square, proj, glyph, [5, 95]), dry = glyphPlaces(square, proj, glyph, [5, 95], lake);
  assert.ok(all.some(([x, y]) => lake(x, y)));
  assert.ok(dry.length > 5 && !dry.some(([x, y]) => lake(x, y)));
});
