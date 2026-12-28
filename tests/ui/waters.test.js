// Landmark lakes and rivers (D-254).
import test from "node:test";
import assert from "node:assert/strict";
import { loadMapFiles } from "../../host/loadGame.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { glyphPlaces } from "../../ui/map/landMarks.js";
import { insideTest } from "../../ui/map/geometry.js";
import { riverNameLines, waterMarks, waterNameMarks, waterNameSize } from "../../ui/map/waters.js";

test("both maps show their lakes and rivers with their names", async () => {
  for (const [id, some] of [["europe_full", ["Balaton", "Danube", "Vänern", "Volga"]], ["europe", ["Balaton", "Danube"]]]) {
    const model = createMapModel((await loadMapFiles(id, "1200")).map), { lakes, rivers } = model.mapData.waters;
    const marks = waterMarks(model, "#abcdef"), names = waterNameMarks(model).map((n) => n.svg).join("");
    assert.equal(marks.match(/class="lake"/g).length, lakes.length);
    assert.equal(marks.match(/class="river"/g).length, rivers.length);
    assert.doesNotMatch(marks + names, /NaN|undefined/);
    for (const n of some) assert.ok(names.includes(`>${n}<`), `${id}: ${n}`);
  }
});

test("a river's name is written left to right on a straight stretch, away from towns", () => {
  const east = Array.from({ length: 60 }, (_, i) => [i * 4, 50]);
  const [line] = riverNameLines(east.toReversed(), "Danube", []);
  assert.ok(line[0][0] < line.at(-1)[0]);
  const [moved] = riverNameLines(east, "Danube", [[line[4][0], 50]]);
  assert.ok(moved.every(([x]) => Math.abs(x - line[4][0]) >= 13), "clear of the town");
  assert.deepEqual(riverNameLines(east.slice(0, 4), "Danube", []), [], "too short for its name");
  assert.ok(waterNameSize(10) < waterNameSize(2), "names stop growing on the screen");
});

test("no tree stands in a lake", () => {
  const square = { id: "p", lon: 0, lat: 0, polygon: [[[0, 0], [100, 0], [100, 100], [0, 100]]] }, proj = { toXY: (x, y) => [x, y] };
  const lake = insideTest([[[40, 20], [80, 20], [80, 90], [40, 90]]]), glyph = { gap: 12, reach: 2 };
  const all = glyphPlaces(square, proj, glyph, [5, 95]), dry = glyphPlaces(square, proj, glyph, [5, 95], lake);
  assert.ok(all.some(([x, y]) => lake(x, y)));
  assert.ok(dry.length > 5 && !dry.some(([x, y]) => lake(x, y)));
});
