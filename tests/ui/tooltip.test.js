// PC hover tooltip placement: beside the cursor, flipped near the edges, never outside the map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeTooltip } from "../../ui/parts/tooltip.js";

const box = { width: 1000, height: 600 };
const tip = { width: 200, height: 100 };

test("below-right of the cursor when there is room", () => {
  assert.deepEqual(placeTooltip({ x: 100, y: 100 }, tip, box, 16), { x: 116, y: 116 });
});

test("flips to the left near the right edge and above near the bottom", () => {
  assert.deepEqual(placeTooltip({ x: 900, y: 550 }, tip, box, 16), { x: 684, y: 434 });
});

test("a box too small on one side keeps the tooltip inside it", () => {
  const small = { width: 300, height: 600 };
  const p = placeTooltip({ x: 150, y: 10 }, tip, small, 16);
  assert.equal(p.x, 100); // neither side fits: pushed back inside, right edge on the box edge
  assert.equal(p.y, 26);
  assert.deepEqual(placeTooltip({ x: 5, y: 5 }, { width: 400, height: 50 }, small, 16), { x: 0, y: 21 });
});

test("keeps off what should stay in sight, if another side is free", () => {
  const at = { x: 500, y: 300 }, label = { x: 520, y: 320, width: 100, height: 30 };
  assert.deepEqual(placeTooltip(at, tip, box, 16, [label]), { x: 516, y: 184 }, "above instead of below");
  assert.deepEqual(placeTooltip(at, tip, box, 16, [label, { ...label, y: 250 }]), { x: 284, y: 316 }, "or on the left");
  assert.deepEqual(placeTooltip(at, tip, box, 16, [{ x: 0, y: 0, width: 1000, height: 600 }]), { x: 516, y: 316 }, "nowhere free: as usual");
  assert.deepEqual(placeTooltip(at, tip, box, 16, [{ ...label, x: 800 }]), { x: 516, y: 316 });
});
