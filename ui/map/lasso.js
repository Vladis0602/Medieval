// Selecting several armies by drawing around them (D-170). Pure: no DOM. All points are in the map
// box's px. Drawing a loop selects what is inside it; pulling a more or less straight line selects
// the rectangle between its ends, as in strategy games with a selection box.

/** @typedef {[number, number]} Point */

/** Points closer than this to the last one are left out. */
const STEP_PX = 4;
/** A stroke is a loop once it holds this share of its bounding box; below it, a rectangle is meant. */
const LOOP_SHARE = 0.2;

/** Area inside a closed stroke (its end is joined to its start). @param {Point[]} pts */
function area(pts) {
  let sum = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) sum += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(sum) / 2;
}

/** Add a point to a stroke, unless the pointer has hardly moved. @param {Point[]} pts @param {Point} p */
export function extend(pts, p) {
  const last = pts.at(-1);
  return last && Math.hypot(p[0] - last[0], p[1] - last[1]) < STEP_PX ? pts : [...pts, p];
}

/**
 * The closed shape a stroke means.
 * @param {Point[]} pts
 * @returns {Point[]}
 */
export function lassoShape(pts) {
  if (pts.length < 2) return [];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  if (pts.length > 2 && area(pts) > box * LOOP_SHARE) return pts;
  const [x0, y0] = pts[0], [x1, y1] = pts[pts.length - 1];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** Is a point inside a closed shape? @param {Point[]} shape @param {Point} p */
export function inside(shape, [x, y]) {
  let within = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = shape[i], [xj, yj] = shape[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}
