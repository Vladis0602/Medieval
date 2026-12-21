// The phone's bottom sheets (M5.5, D-112): where a drag lets go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sharesIn, snapSize } from "../../ui/mobile/sheet.js";

const ROOM = 700;

test("a slow drag snaps to the nearest size, and closes well below the smallest", () => {
  assert.equal(snapSize(0.9, 0, ROOM), "full");
  assert.equal(snapSize(0.6, 0, ROOM), "half");
  assert.equal(snapSize(0.25, 0, ROOM), "small");
  assert.equal(snapSize(0.08, 0, ROOM), "closed");
});

test("a flick goes one size further its way", () => {
  assert.equal(snapSize(0.55, -1, ROOM), "full");
  assert.equal(snapSize(0.5, 1, ROOM), "small");
  assert.equal(snapSize(0.95, 1, ROOM), "half");
  assert.equal(snapSize(0.15, 1, ROOM), "closed");
  assert.equal(snapSize(1, -1, ROOM), "full");
});

test("sizes stay in order on short screens", () => {
  for (const room of [300, 496, 900]) { const s = sharesIn(room); assert.ok(s.small < s.half && s.half < s.full); }
});
