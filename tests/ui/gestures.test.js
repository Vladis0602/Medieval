// Map gestures: tap, drag, pinch, and the hand-over from pinch to pan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGestures, DOUBLE_TAP_MS, isDoubleTap, TAP_SLOP_PX } from "../../ui/map/gestures.js";

test("a press that hardly moves is a tap where it lifted", () => {
  const g = createGestures();
  assert.equal(g.down(1, 100, 100), null);
  assert.equal(g.move(1, 100 + TAP_SLOP_PX, 100), null);
  assert.deepEqual(g.up(1, 103, 102), { type: "tap", x: 103, y: 102 });
  assert.equal(g.active(), false);
});

test("a cancelled press is not a tap", () => {
  const g = createGestures();
  g.down(1, 100, 100);
  assert.equal(g.up(1, 100, 100, true), null);
  assert.equal(g.active(), false);
});

test("moving past the slop starts a pan measured from the press point, with no tap", () => {
  const g = createGestures();
  g.down(1, 100, 100);
  assert.deepEqual(g.move(1, 120, 100), { type: "pan", begin: true, from: [100, 100], to: [120, 100] });
  assert.deepEqual(g.move(1, 130, 90), { type: "pan", begin: false, from: [100, 100], to: [130, 90] });
  assert.deepEqual(g.up(1, 130, 90), { type: "end" });
});

test("a second finger starts a pinch; lifting one hands over to a pan, with no tap", () => {
  const g = createGestures();
  g.down(1, 100, 100);
  assert.deepEqual(g.down(2, 200, 100), { type: "pinch", begin: true, from: [[100, 100], [200, 100]], to: [[100, 100], [200, 100]] });
  assert.deepEqual(g.move(2, 250, 100), { type: "pinch", begin: false, from: [[100, 100], [200, 100]], to: [[100, 100], [250, 100]] });
  assert.equal(g.down(3, 50, 50), null, "a third finger is ignored");
  assert.equal(g.move(3, 60, 60), null);
  assert.deepEqual(g.up(1, 100, 100), { type: "pan", begin: true, from: [250, 100], to: [250, 100] });
  assert.deepEqual(g.move(2, 260, 110), { type: "pan", begin: false, from: [250, 100], to: [260, 110] });
  assert.equal(g.up(3, 60, 60), null);
  assert.deepEqual(g.up(2, 260, 110), { type: "end" });
  assert.equal(g.active(), false);
});

test("a pinch can start during a pan; reset ends any gesture", () => {
  const g = createGestures();
  g.down(1, 0, 0);
  g.move(1, 50, 0);
  assert.equal(g.down(2, 100, 0).type, "pinch");
  assert.deepEqual(g.reset(), { type: "end" });
  assert.equal(g.active(), false);
  assert.equal(g.move(1, 10, 10), null, "forgotten pointers are ignored");
  assert.equal(g.reset(), null);
});

test("two taps close in time and place are a double tap", () => {
  const first = { x: 100, y: 100, at: 1000 };
  assert.equal(isDoubleTap(first, { x: 104, y: 98, at: 1000 + DOUBLE_TAP_MS }), true);
  assert.equal(isDoubleTap(first, { x: 104, y: 98, at: 1001 + DOUBLE_TAP_MS }), false);
  assert.equal(isDoubleTap(first, { x: 140, y: 100, at: 1100 }), false);
  assert.equal(isDoubleTap(null, first), false);
});
