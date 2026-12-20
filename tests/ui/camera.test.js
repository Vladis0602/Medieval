// Map camera: fit, pan, zoom around a point, clamping to the map, wheel steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clampCamera, fitCamera, MAX_ZOOM, MIN_ZOOM, panBy, pinchCamera, pxPerUnit, screenToMap, viewBoxOf, wheelFactor, zoomAt } from "../../ui/map/camera.js";

const map = { width: 1400, height: 1300 };
const box = { width: 1000, height: 650 }; // wider than the map: fits by height
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("fit: the whole map fits the box, centred", () => {
  const cam = fitCamera(map);
  near(pxPerUnit(cam, map, box), 0.5);
  const [x, y, w, h] = viewBoxOf(cam, map, box);
  near(h, 1300); near(y, 0);
  near(w, 2000); near(x, -300); // extra width shows sea on both sides, map centred
});

test("zoomAt keeps the point under the cursor in place", () => {
  const cam = fitCamera(map);
  const [sx, sy] = [620, 260];
  const before = screenToMap(cam, map, box, sx, sy);
  const z = zoomAt(cam, map, box, 3, sx, sy);
  near(z.zoom, 3);
  const after = screenToMap(z, map, box, sx, sy);
  near(after[0], before[0], 1e-6); near(after[1], before[1], 1e-6);
});

test("zoom stays between MIN_ZOOM and MAX_ZOOM", () => {
  let cam = fitCamera(map);
  for (let i = 0; i < 50; i++) cam = zoomAt(cam, map, box, 2);
  assert.equal(cam.zoom, MAX_ZOOM);
  for (let i = 0; i < 50; i++) cam = zoomAt(cam, map, box, 0.5);
  assert.equal(cam.zoom, MIN_ZOOM);
  assert.deepEqual(cam, fitCamera(map), "zooming all the way out recentres the map");
});

test("panBy: the map follows the pointer, and stays on screen", () => {
  const cam = zoomAt(fitCamera(map), map, box, 4);
  const moved = panBy(cam, map, box, 100, -50);
  const ppu = pxPerUnit(cam, map, box);
  near(moved.cx, cam.cx - 100 / ppu); near(moved.cy, cam.cy + 50 / ppu);
  // Dragging far past an edge stops at the edge.
  const far = panBy(cam, map, box, 1e6, 1e6);
  const [x, y] = viewBoxOf(far, map, box);
  near(x, 0); near(y, 0);
  const other = panBy(cam, map, box, -1e6, -1e6);
  const [x2, y2, w2, h2] = viewBoxOf(other, map, box);
  near(x2 + w2, map.width); near(y2 + h2, map.height);
});

test("at fit zoom the map can't be panned away", () => {
  const cam = fitCamera(map);
  assert.deepEqual(panBy(cam, map, box, 300, 300), cam);
});

test("clampCamera fixes a camera from a different box size (window resize)", () => {
  const cam = zoomAt(fitCamera(map), map, box, 2, 0, 0);
  const small = { width: 400, height: 800 };
  const c = clampCamera(cam, map, small);
  const [x, y, w, h] = viewBoxOf(c, map, small);
  assert.ok(x >= -1e-9 && x + w <= map.width + 1e-9 || Math.abs(c.cx - map.width / 2) < 1e-9);
  assert.ok(y >= -1e-9 && y + h <= map.height + 1e-9 || Math.abs(c.cy - map.height / 2) < 1e-9);
});

test("wheelFactor: down zooms out, up zooms in, line mode counts as pixels", () => {
  assert.ok(wheelFactor({ deltaY: 100, deltaMode: 0 }) < 1);
  assert.ok(wheelFactor({ deltaY: -100, deltaMode: 0 }) > 1);
  near(wheelFactor({ deltaY: 100, deltaMode: 0 }) * wheelFactor({ deltaY: -100, deltaMode: 0 }), 1);
  near(wheelFactor({ deltaY: 3, deltaMode: 1 }), wheelFactor({ deltaY: 48, deltaMode: 0 }));
});

test("pinchCamera: spreading the fingers zooms, and the map stays under them", () => {
  const cam = zoomAt(fitCamera(map), map, box, 2, 500, 325);
  const from = [[400, 300], [500, 300]];
  const to = [[350, 330], [550, 330]]; // twice as far apart, midpoint moved 30 px down
  const p = pinchCamera(cam, map, box, from, to);
  near(p.zoom, cam.zoom * 2);
  const before = screenToMap(cam, map, box, 450, 300);
  const after = screenToMap(p, map, box, 450, 330);
  near(after[0], before[0], 1e-6); near(after[1], before[1], 1e-6);
});

test("pinchCamera: no spread change is a plain pan; zoom limits and edges hold", () => {
  const cam = zoomAt(fitCamera(map), map, box, 3);
  const from = [[300, 300], [400, 300]];
  const moved = pinchCamera(cam, map, box, from, [[340, 280], [440, 280]]);
  assert.deepEqual(moved, panBy(cam, map, box, 40, -20));
  near(pinchCamera(cam, map, box, from, [[349, 300], [351, 300]]).zoom, MIN_ZOOM);
  near(pinchCamera(cam, map, box, from, [[0, 300], [1000, 300]]).zoom, MAX_ZOOM);
  // Both fingers on one spot at the start: no zoom, nothing divides by zero.
  near(pinchCamera(cam, map, box, [[300, 300], [300, 300]], [[300, 300], [400, 300]]).zoom, cam.zoom);
  // Pinching all the way out shows the whole map again.
  assert.deepEqual(pinchCamera(cam, map, box, from, [[349, 290], [351, 290]]), fitCamera(map));
});
