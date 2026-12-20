// Province names: readable size at any zoom; a name shows once it fits its province.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { layoutLabels, LABEL_PX } from "../../ui/map/labels.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { MAX_ZOOM } from "../../ui/map/camera.js";

const europe = JSON.parse(readFileSync(new URL("../../map/europe/map.json", import.meta.url), "utf8"));
const model = createMapModel(europe);
const visible = (ppu) => Object.values(layoutLabels(model.labels, ppu)).filter((l) => l.visible).length;

test("font size on screen stays within the readable range", () => {
  for (const ppu of [0.3, 0.65, 2, 8]) {
    for (const l of Object.values(layoutLabels(model.labels, ppu))) {
      const px = l.fontUnits * ppu;
      assert.ok(px >= LABEL_PX.min - 1e-9 && px <= LABEL_PX.max + 1e-9, `${px}px at ppu ${ppu}`);
    }
  }
});

test("zooming in shows more names, and every name at full zoom", () => {
  const fitPpu = 0.65;
  const counts = [1, 2, 4].map((z) => visible(fitPpu * z));
  assert.ok(counts[0] > 10 && counts[0] < 73, `${counts[0]} names at fit`);
  assert.ok(counts[0] < counts[1] && counts[1] <= counts[2], counts.join(" < "));
  assert.equal(visible(fitPpu * MAX_ZOOM), 73);
});

test("a long name in a small province waits; a short one in a big province shows", () => {
  const l = layoutLabels({ a: { name: "Transdanubia-and-beyond", width: 60 }, b: { name: "Bohemia", width: 160 } }, 0.65);
  assert.equal(l.a.visible, false);
  assert.equal(l.b.visible, true);
});
