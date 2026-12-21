// Map camera: fit, pan, zoom around a point, clamping to the map, wheel steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { centerCamera, clampCamera, fitCamera, MAX_ZOOM, MIN_ZOOM, panBy, pinchCamera, pxPerUnit, revealCamera, screenToMap, startCamera, viewBoxOf, wheelFactor, zoomAt } from "../../ui/map/camera.js";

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

test("gestures move the drawn picture: same mapping as redrawing, until the margin runs out", async () => {
  const { gestureTransform, overscanPx, overscanViewBox, MAX_PREVIEW_SCALE } = await import("../../ui/map/camera.js");
  const map = { width: 1000, height: 600 };
  const box = { width: 400, height: 700 };
  const margin = overscanPx(box);
  const drawn = clampCamera({ cx: 500, cy: 300, zoom: 4 }, map, box);
  // Where a map point lands on screen, (a) redrawn for `cam`, (b) via the moved picture.
  const redrawn = (cam, [mx, my]) => { const p = pxPerUnit(cam, map, box); const [x, y] = viewBoxOf(cam, map, box); return [(mx - x) * p, (my - y) * p]; };
  const moved = (cam, [mx, my]) => {
    const t = gestureTransform(drawn, cam, map, box, margin);
    const [x0, y0, w0] = overscanViewBox(drawn, map, box, margin);
    const p0 = (box.width + 2 * margin) / w0; // the SVG element's own px per unit
    return [-margin + t.tx + t.scale * (mx - x0) * p0, -margin + t.ty + t.scale * (my - y0) * p0];
  };
  for (const cam of [drawn, panBy(drawn, map, box, 40, -25), zoomAt(drawn, map, box, 1.7, 100, 300), zoomAt(drawn, map, box, 0.8)]) {
    for (const pt of [[480, 290], [530, 320]]) {
      const [a, b] = [redrawn(cam, pt), moved(cam, pt)];
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${a} vs ${b}`);
    }
  }
  assert.equal(gestureTransform(drawn, drawn, map, box, margin).ok, true);
  assert.equal(gestureTransform(drawn, panBy(drawn, map, box, margin - 1, 0), map, box, margin).ok, true, "inside the margin");
  assert.equal(gestureTransform(drawn, panBy(drawn, map, box, margin + 5, 0), map, box, margin).ok, false, "past the margin: redraw");
  assert.equal(gestureTransform(drawn, zoomAt(drawn, map, box, MAX_PREVIEW_SCALE * 1.1), map, box, margin).ok, false, "too blurry: redraw");
});

// Floating windows (D-106). Where a map point is on screen:
const at = (cam, [x, y]) => {
  const ppu = pxPerUnit(cam, map, box);
  return [(x - cam.cx) * ppu + box.width / 2, (y - cam.cy) * ppu + box.height / 2];
};
const spot = (x, y, r = 20) => ({ spots: [[x, y]], area: [x - r, y - r, x + r, y + r] });

test("a window lets the map's edge be pulled out from under it, and no further", () => {
  const cam = zoomAt(fitCamera(map), map, box, 4);
  const pad = { left: 300, bottom: 200 };
  const west = panBy(cam, map, box, 1e6, 0, pad);
  near(at(west, [0, 0])[0], 300);
  near(at(panBy(cam, map, box, 0, -1e6, pad), [0, map.height])[1], box.height - 200);
  near(at(panBy(cam, map, box, -1e6, 0, pad), [map.width, 0])[0], box.width, 1e-6); // no window on the right
  assert.deepEqual(clampCamera(fitCamera(map), map, box, pad), fitCamera(map), "opening a window moves nothing by itself");
  near(at(clampCamera(west, map, box), [0, 0])[0], 0);
});

test("reveal: nothing moves for a province in the open; a covered one comes out by the shortest way", () => {
  const cam = zoomAt(fitCamera(map), map, box, 4); // 2 px per unit
  const pad = { left: 300 };
  assert.equal(revealCamera(cam, map, box, spot(700, 650), pad), cam);
  const hidden = spot(screenToMap(cam, map, box, 200, 325)[0], 650);
  const c = revealCamera(cam, map, box, hidden, pad, 28);
  near(at(c, [hidden.area[0], 0])[0], 328, 1e-6);
  near(c.cy, cam.cy);
  // At the map's west edge too.
  const edge = revealCamera(panBy(cam, map, box, 1e6, 0), map, box, spot(20, 650), pad, 0);
  near(at(edge, [0, 0])[0], 300, 1e-6);
});

test("reveal: a province larger than the open part is centred in it", () => {
  const cam = zoomAt(fitCamera(map), map, box, 4);
  const c = revealCamera(cam, map, box, { spots: [[500, 650]], area: [200, 600, 800, 700] }, { left: 300 }, 0);
  near(at(c, [500, 0])[0], 650, 1e-6);
});

test("centerCamera centres in the part no window covers", () => {
  const cam = zoomAt(fitCamera(map), map, box, 4);
  const [x, y] = at(centerCamera(cam, map, box, [700, 650], { left: 300, bottom: 100 }), [700, 650]);
  near(x, 650, 1e-6); near(y, 275, 1e-6);
});

test("the opening view centres on the capital with the whole realm on screen", () => {
  const places = [[600, 600], [500, 700], [800, 650]];
  const cam = startCamera(map, box, [600, 600], places);
  const [cx, cy] = at(cam, [600, 600]);
  near(cx, 500, 1e-6); near(cy, 325, 1e-6);
  for (const p of places) { const [x, y] = at(cam, p); assert.ok(x > 0 && x < box.width && y > 0 && y < box.height); }
  assert.ok(cam.zoom > 1.5);
  const beside = startCamera(map, box, [600, 600], places, { left: 300 });
  near(at(beside, [600, 600])[0], 650, 1e-6);
  for (const p of places) assert.ok(at(beside, p)[0] > 300, "clear of the window");
  assert.ok(startCamera(map, box, [600, 600], [[600, 600]]).zoom <= 4, "a one-province realm isn't shown at full zoom");
});
