// Drawing around armies to select them (D-170): Shift + drag, or the button and then a drag. What a
// stroke means is in lasso.js (pure); this file follows the pointer and draws the loop.

import { linePath, markerCentre } from "./armies.js";
import { TAP_SLOP_PX } from "./gestures.js";
import { extend, inside, lassoShape } from "./lasso.js";

/** @typedef {[number, number]} Point */

/**
 * @param {object} o
 * @param {SVGSVGElement} o.svg
 * @param {SVGSVGElement} o.overlay
 * @param {HTMLElement} o.button
 * @param {any} o.camera  mapCamera.js
 * @param {any} o.pick  pick.js
 * @param {any} o.units  unitLayer.js
 * @param {string|null} o.playerRealm
 * @param {() => void} o.onStart  the pointer draws now
 * @param {(ids: string[]) => void} o.onLasso
 */
export function createLassoTool({ svg, overlay, button, camera, pick, units, playerRealm, onStart, onLasso }) {
  const loop = overlay.querySelector(".lasso");
  let armed = false;
  /** @type {{pointer: number, start: Point, points: Point[]}|null} */
  let stroke = null;
  /** The armies inside the loop being drawn. @type {Set<string>} */
  let caught = new Set();
  let frame = 0;

  function arm(on) {
    armed = on;
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("is-on", on);
    svg.classList.toggle("lassoing", on);
  }
  /** The player's own field armies whose shields are inside a shape. @param {Point[]} shape */
  const armiesIn = (shape) => units.markers().filter((m) => m.owner === playerRealm && m.age === null && !m.sea && inside(shape, markerCentre(m, pick.toScreen))).map((m) => m.id);

  function draw() {
    const shape = stroke && stroke.points.length > 1 ? lassoShape(stroke.points) : [];
    loop.setAttribute("visibility", shape.length ? "visible" : "hidden");
    if (shape.length) loop.setAttribute("d", `${linePath(shape.map(camera.toMap))}Z`);
    const ids = armiesIn(shape);
    if (ids.length === caught.size && ids.every((id) => caught.has(id))) return;
    caught = new Set(ids);
    units.mark({ caught });
  }
  /** The stroke is over: select what it caught, or with `drop` nothing. */
  function end(drop = false) {
    const ids = [...caught];
    stroke = null;
    cancelAnimationFrame(frame);
    frame = 0;
    draw();
    if (drop) return;
    if (ids.length) arm(false); // nothing caught: the button stays on for another try
    onLasso(ids);
  }
  button.addEventListener("click", () => arm(!armed));

  return {
    /** Does the button wait for a loop? */
    armed: () => armed,
    /** Is one being drawn, by this pointer if given? @param {number} [pointer] */
    drawing: (pointer) => Boolean(stroke) && (pointer === undefined || stroke.pointer === pointer),
    begin(e) {
      camera.stop();
      camera.redraw();
      stroke = { pointer: e.pointerId, start: pick.toBox(e.clientX, e.clientY), points: [] };
    },
    move(e) {
      const at = pick.toBox(e.clientX, e.clientY);
      if (!stroke.points.length) {
        if (Math.hypot(at[0] - stroke.start[0], at[1] - stroke.start[1]) <= TAP_SLOP_PX) return;
        stroke.points = [stroke.start];
        onStart();
      }
      stroke.points = extend(stroke.points, at);
      frame ||= requestAnimationFrame(() => { frame = 0; if (stroke) draw(); });
    },
    /** The pointer is up. @returns {boolean} was it a click after all? */
    up() {
      if (stroke.points.length) { draw(); end(); return false; }
      stroke = null;
      return true;
    },
    /** Stop a stroke; nothing is selected. */
    drop: () => end(true),
    /** Stop waiting for a loop, or drawing one. @returns {boolean} was it? */
    cancel() {
      const on = armed || Boolean(stroke);
      if (stroke) end(true);
      arm(false);
      return on;
    },
    /** The player's own field armies in the part of the map no window covers. */
    armiesInView() {
      const b = camera.boxSize(), pad = camera.pad();
      const [l, t, r, d] = [pad.left ?? 0, pad.top ?? 0, b.width - (pad.right ?? 0), b.height - (pad.bottom ?? 0)];
      return armiesIn([[l, t], [r, t], [r, d], [l, d]]);
    },
  };
}
