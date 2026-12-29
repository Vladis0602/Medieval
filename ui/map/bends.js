// Bending the way of an army with the mouse or a finger (D-299): the player pulls the line to add a stop, drags
// a stop's flag to move it, clicks the flag to remove it. Pure functions: where the stops are on a drawn way, what of it
// is under the pointer, and the new list of stops. routeLayer.js draws, mapView.js handles the pointer.

/** @typedef {import("../../engine/stops.js").Stop} Stop */
/** @typedef {[number, number]} XY */
/** @typedef {{index: number, stop: boolean}} Grip  what was taken hold of: stop `index`, or (stop: false) the line on its way to it */

/** The flag of a stop, in px from its foot: where its middle is, and how near counts. */
export const FLAG = { x: 7, y: -18, hitMouse: 12, hitTouch: 20 };
/** Px from the line that count, and px at both ends of it that don't: an army, or a town to click. */
const LINE = { hitMouse: 6, hitTouch: 13, off: 18 };

/** Where a stop is on the map, or null. @returns {XY|null} */
export const stopXY = (stop, seats, ways) => (typeof stop === "string" ? seats[stop] ?? null : ways.at(stop.a, stop.b, stop.f));

/**
 * The pieces of a way, each with the number of the next stop it leads to (as many as there are stops: to the end).
 * @param {import("./wayMarks.js").Stretch[]} stretches
 * @param {Stop[]} via
 * @param {import("./ways.js").Ways} ways
 * @returns {{next: number, points: XY[]}[]}
 */
export function wayPieces(stretches, via, ways) {
  const out = [];
  let next = 0;
  const go = (a, b, x, y) => { const points = ways.part(a, b, x, y); if (points.length > 1) out.push({ next, points }); };
  for (const { a, b, f0, f1 } of stretches) {
    while (typeof via[next] === "string" && via[next] === a && f0 === 0) next++;
    const stop = /** @type {any} */ (via[next]);
    const f = stop?.a === a && stop.b === b ? stop.f : stop?.a === b && stop.b === a ? 1 - stop.f : null;
    if (f !== null && f > Math.min(f0, f1) && f < Math.max(f0, f1)) { go(a, b, f0, f); next++; go(a, b, f, f1); }
    else { go(a, b, f0, f1); if (f !== null && (f1 === 0 || f1 === 1)) next++; }
    while (typeof via[next] === "string" && via[next] === (f1 === 1 ? b : f1 === 0 ? a : null)) next++;
  }
  return out;
}

/** Px from a point to a line. */
function distance(points, sx, sy) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay;
    const len = dx * dx + dy * dy, g = len ? Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * g - sx, ay + dy * g - sy));
  }
  return best;
}

/**
 * What of a way is under the pointer: a flag first, then the line.
 * @param {{pieces: {next: number, points: XY[]}[], flags: XY[]}} way
 * @param {(x: number, y: number) => XY} toScreen
 * @param {boolean} touch
 * @returns {Grip|null}
 */
export function gripAt({ pieces, flags }, toScreen, sx, sy, touch) {
  const reach = touch ? "hitTouch" : "hitMouse";
  let best = null, near = FLAG[reach];
  flags.forEach(([x, y], index) => {
    const [px, py] = toScreen(x, y), d = Math.hypot(px + FLAG.x - sx, py + FLAG.y - sy);
    if (d <= near) { best = { index, stop: true }; near = d; }
  });
  if (best || !pieces.length) return best;
  const ends = [pieces[0].points[0], pieces.at(-1).points.at(-1)].map(([x, y]) => toScreen(x, y));
  if (ends.some(([x, y]) => Math.hypot(x - sx, y - sy) < LINE.off)) return null;
  near = LINE[reach];
  for (const { next, points } of pieces) {
    const d = distance(points.map(([x, y]) => toScreen(x, y)), sx, sy);
    if (d <= near) { best = { index: next, stop: false }; near = d; }
  }
  return best;
}

/** The stops after pulling `grip` to a place; with null the stop is gone. A place twice in a row counts once. @param {Stop[]} via @param {Grip} grip @param {Stop|null} stop */
export function bentStops(via, grip, stop) {
  const next = via.toSpliced(grip.index, grip.stop ? 1 : 0, ...(stop === null ? [] : [stop]));
  return next.filter((s, i) => typeof s !== "string" || s !== next[i - 1]);
}
