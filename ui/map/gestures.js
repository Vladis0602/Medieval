// Turns pointer input into map gestures: tap, one-pointer pan and two-finger pinch. Pure (no DOM),
// so it is tested in Node; ui/map/mapView.js feeds it pointer events and moves the camera.
//
// Each step of a pan or pinch is given against its starting points (`from`), and `begin: true`
// marks a new start: the view then takes the current camera as the base for the steps that follow.
// This keeps a gesture free of drift, and lets a pinch hand over to a one-finger pan when one
// finger lifts.

/** A press that moves more than this (CSS px) is a drag, not a click or tap. */
export const TAP_SLOP_PX = 8;

/** Two taps this close in time (ms) and place are a double click or double tap. */
export const DOUBLE_TAP_MS = 350;

/**
 * Is a tap the second one of a pair?
 * @param {{x: number, y: number, at: number}|null} first  at in ms
 * @param {{x: number, y: number, at: number}} second
 */
export const isDoubleTap = (first, second) => Boolean(first) && second.at - first.at <= DOUBLE_TAP_MS && Math.hypot(second.x - first.x, second.y - first.y) <= 2 * TAP_SLOP_PX;

/** @typedef {[number, number]} Point */
/**
 * @typedef {{type: "tap", x: number, y: number}
 *   | {type: "pan", begin: boolean, from: Point, to: Point}
 *   | {type: "pinch", begin: boolean, from: [Point, Point], to: [Point, Point]}
 *   | {type: "end"}} Gesture
 */

/**
 * @param {{slop?: number}} [opts]
 */
export function createGestures({ slop = TAP_SLOP_PX } = {}) {
  /** @type {Map<number, Point>} pointer id → current position; at most two are tracked */
  const pointers = new Map();
  /** @type {"idle"|"press"|"pan"|"pinch"} */
  let mode = "idle";
  /** @type {Point} */
  let start = [0, 0];
  /** @type {any} */
  let from = null;

  const pair = () => /** @type {[Point, Point]} */ ([...pointers.values()]);

  /**
   * A pointer went down. A third finger is ignored.
   * @param {number} id @param {number} x @param {number} y
   * @returns {Gesture|null}
   */
  function down(id, x, y) {
    if (pointers.size >= 2 || pointers.has(id)) return null;
    pointers.set(id, [x, y]);
    if (pointers.size === 1) {
      mode = "press";
      start = [x, y];
      return null;
    }
    // A second finger turns any press or pan into a pinch; it can no longer end in a tap.
    mode = "pinch";
    from = pair();
    return { type: "pinch", begin: true, from, to: from };
  }

  /**
   * @param {number} id @param {number} x @param {number} y
   * @returns {Gesture|null}
   */
  function move(id, x, y) {
    if (!pointers.has(id)) return null;
    pointers.set(id, [x, y]);
    if (mode === "press") {
      if (Math.hypot(x - start[0], y - start[1]) <= slop) return null;
      mode = "pan";
      from = start;
      return { type: "pan", begin: true, from, to: [x, y] };
    }
    if (mode === "pan") return { type: "pan", begin: false, from, to: [x, y] };
    if (mode === "pinch") return { type: "pinch", begin: false, from, to: pair() };
    return null;
  }

  /**
   * A pointer lifted, or the browser cancelled it (no tap then).
   * @param {number} id @param {number} x @param {number} y
   * @param {boolean} [cancelled]
   * @returns {Gesture|null}
   */
  function up(id, x, y, cancelled = false) {
    if (!pointers.has(id)) return null;
    pointers.delete(id);
    if (mode === "pinch") {
      // The finger left on the screen carries on as a pan from where it is.
      const rest = [...pointers.values()][0];
      mode = "pan";
      from = rest;
      return { type: "pan", begin: true, from, to: rest };
    }
    const was = mode;
    mode = "idle";
    if (was === "press") return cancelled ? null : { type: "tap", x, y };
    if (was === "pan") return { type: "end" };
    return null;
  }

  /** Forget every pointer (e.g. the window lost focus mid-gesture). @returns {Gesture|null} */
  function reset() {
    const was = mode;
    pointers.clear();
    mode = "idle";
    return was === "pan" || was === "pinch" ? { type: "end" } : null;
  }

  return { down, move, up, reset, active: () => mode !== "idle", mode: () => mode };
}
