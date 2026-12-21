// Map camera: which part of the map is on screen. Pure math, no DOM: the map view turns the
// camera into the SVG viewBox. Map units are the SVG user units of ui/map/projection.js; screen
// units are CSS pixels of the map's box.

/** Zoom 1 = the whole map fits the box. */
export const MIN_ZOOM = 1;
/** Deep enough that the smallest provinces (Pozsony, Rügen…) fill a good part of a PC screen. */
export const MAX_ZOOM = 12;

/**
 * @typedef {object} Camera
 * @property {number} cx    map x at the centre of the box
 * @property {number} cy    map y at the centre of the box
 * @property {number} zoom  MIN_ZOOM…MAX_ZOOM
 */

/** @typedef {{width: number, height: number}} Size */

/** The camera that shows the whole map. @param {Size} map */
export function fitCamera(map) {
  return { cx: map.width / 2, cy: map.height / 2, zoom: MIN_ZOOM };
}

/**
 * Screen pixels per map unit.
 * @param {Camera} cam
 * @param {Size} map
 * @param {Size} box  the map's box on screen (CSS px)
 */
export function pxPerUnit(cam, map, box) {
  return Math.min(box.width / map.width, box.height / map.height) * cam.zoom;
}

/**
 * Keep the zoom in range and the view on the map: along each axis the view stays inside the map,
 * or is centred on it when the whole map fits that way.
 * @param {Camera} cam
 * @param {Size} map
 * @param {Size} box
 * @returns {Camera}
 */
export function clampCamera(cam, map, box) {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom));
  const ppu = pxPerUnit({ ...cam, zoom }, map, box);
  const axis = (c, mapLen, boxLen) => {
    const half = boxLen / ppu / 2;
    return half * 2 >= mapLen ? mapLen / 2 : Math.min(mapLen - half, Math.max(half, c));
  };
  return { cx: axis(cam.cx, map.width, box.width), cy: axis(cam.cy, map.height, box.height), zoom };
}

/**
 * The SVG viewBox for a camera: [x, y, width, height] in map units, with the box's aspect ratio.
 * @param {Camera} cam
 * @param {Size} map
 * @param {Size} box
 * @returns {[number, number, number, number]}
 */
export function viewBoxOf(cam, map, box) {
  const ppu = pxPerUnit(cam, map, box);
  const w = box.width / ppu, h = box.height / ppu;
  return [cam.cx - w / 2, cam.cy - h / 2, w, h];
}

/**
 * Map point under a screen point.
 * @param {Camera} cam @param {Size} map @param {Size} box
 * @param {number} sx  px from the box's left edge
 * @param {number} sy  px from the box's top edge
 * @returns {[number, number]}
 */
export function screenToMap(cam, map, box, sx, sy) {
  const ppu = pxPerUnit(cam, map, box);
  return [cam.cx + (sx - box.width / 2) / ppu, cam.cy + (sy - box.height / 2) / ppu];
}

/**
 * Move the view by a screen distance: the map follows the pointer (drag right → map moves right).
 * @param {Camera} cam @param {Size} map @param {Size} box
 * @param {number} dx  px
 * @param {number} dy  px
 */
export function panBy(cam, map, box, dx, dy) {
  const ppu = pxPerUnit(cam, map, box);
  return clampCamera({ ...cam, cx: cam.cx - dx / ppu, cy: cam.cy - dy / ppu }, map, box);
}

/**
 * Zoom by a factor around a screen point, which stays over the same spot of the map (as far as
 * the edges allow).
 * @param {Camera} cam @param {Size} map @param {Size} box
 * @param {number} factor  > 1 zooms in
 * @param {number} sx      px from the box's left edge (default: centre)
 * @param {number} sy
 */
export function zoomAt(cam, map, box, factor, sx = box.width / 2, sy = box.height / 2) {
  const [mx, my] = screenToMap(cam, map, box, sx, sy);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * factor));
  const ppu = pxPerUnit({ ...cam, zoom }, map, box);
  return clampCamera({ zoom, cx: mx - (sx - box.width / 2) / ppu, cy: my - (sy - box.height / 2) / ppu }, map, box);
}

/**
 * Two-finger pinch: zoom by how far the fingers spread, and pan with their midpoint. The map point
 * that was under the starting midpoint stays under the current midpoint (as far as the zoom limits
 * and edges allow). Always computed from the camera at the start of the pinch, so it can't drift.
 * @param {Camera} cam  the camera when the pinch began
 * @param {Size} map @param {Size} box
 * @param {[[number, number], [number, number]]} from  the two fingers at the start (px in the box)
 * @param {[[number, number], [number, number]]} to    the two fingers now
 */
export function pinchCamera(cam, map, box, from, to) {
  const mid = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const spread = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [fx, fy] = mid(from);
  const [tx, ty] = mid(to);
  const [mx, my] = screenToMap(cam, map, box, fx, fy);
  const d0 = spread(from);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * (d0 > 0 ? spread(to) / d0 : 1)));
  const ppu = pxPerUnit({ ...cam, zoom }, map, box);
  return clampCamera({ zoom, cx: mx - (tx - box.width / 2) / ppu, cy: my - (ty - box.height / 2) / ppu }, map, box);
}

/**
 * Zoom factor for a wheel event: one mouse-wheel notch (≈100 px) ≈ ×1.16. Trackpads send many
 * small deltas and get a smooth zoom; line and page modes are converted to pixels.
 * @param {{deltaY: number, deltaMode: number}} e
 */
export function wheelFactor({ deltaY, deltaMode }) {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  return Math.exp(-px * 0.0015);
}

/**
 * How far the drawn map reaches past the visible box on each side (CSS px). During a drag or
 * pinch the map is not redrawn: the picture already drawn is moved and scaled on the GPU, so the
 * margin keeps the edges filled while it moves (see gestureTransform).
 * @param {Size} box
 */
export function overscanPx(box) {
  return Math.round(0.35 * Math.max(box.width, box.height));
}

/**
 * The SVG viewBox for a camera drawn with a margin of `margin` px on every side.
 * @param {Camera} cam @param {Size} map @param {Size} box  the visible box
 * @param {number} margin  px
 * @returns {[number, number, number, number]}
 */
export function overscanViewBox(cam, map, box, margin) {
  const [x, y, w, h] = viewBoxOf(cam, map, box);
  const m = margin / pxPerUnit(cam, map, box);
  return [x - m, y - m, w + 2 * m, h + 2 * m];
}

/** A drawn picture is moved, not redrawn, until it would be magnified more than this. */
export const MAX_PREVIEW_SCALE = 2.5;

/**
 * Show camera `cam` by moving the picture drawn for camera `drawn` (with `margin` px of overscan):
 * a CSS transform for the SVG element (origin at its top-left corner, which sits `margin` px
 * above and left of the visible box). `ok` is false when the picture no longer covers the visible
 * box or would be too blurry: then it must be redrawn.
 * @param {Camera} drawn @param {Camera} cam @param {Size} map @param {Size} box
 * @param {number} margin  px
 * @returns {{scale: number, tx: number, ty: number, ok: boolean}}
 */
export function gestureTransform(drawn, cam, map, box, margin) {
  const ppu0 = pxPerUnit(drawn, map, box);
  const ppu = pxPerUnit(cam, map, box);
  const [x0, y0, w0, h0] = overscanViewBox(drawn, map, box, margin);
  const [x, y, w, h] = viewBoxOf(cam, map, box);
  const scale = ppu / ppu0;
  const eps = 1e-6;
  const covered = x >= x0 - eps && y >= y0 - eps && x + w <= x0 + w0 + eps && y + h <= y0 + h0 + eps;
  return { scale, tx: (x0 - x) * ppu + margin, ty: (y0 - y) * ppu + margin, ok: covered && scale <= MAX_PREVIEW_SCALE };
}
