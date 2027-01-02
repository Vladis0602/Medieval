// A selected army or fleet dragged from its marker (D-228): what it would do shows as for a right-click,
// and letting go gives the order. Near an edge the map moves along. The way itself is pulled in the same
// manner (`grip`, D-299).

import { TAP_SLOP_PX } from "./gestures.js";

/** An army dragged this near the edge of the open map moves the map along, this far a frame (px). */
const CARRY_EDGE_PX = 36;
const CARRY_STEP_PX = 9;

/**
 * @param {object} o
 * @param {Element[]} o.els  what shows the grabbing hand
 * @param {any} o.camera  mapCamera.js
 * @param {any} o.pick  pick.js
 * @param {any} o.aim  aim.js
 * @param {any} o.marks  mapMarks.js
 * @param {(mark: {army: string|null, fleet: string|null}) => boolean} o.mayDrag
 * @param {(target: any, touch: boolean) => void} o.onDrop
 * @param {(grip: any, target: any, done?: boolean, remove?: boolean) => void} o.onPull
 */
export function createCarry({ els, camera, pick, aim, marks, mayDrag, onDrop, onPull }) {
  /** @type {null|{pointer: number, start: [number, number], at: [number, number], on: boolean, touch: boolean, shift: boolean, id: string|null, grip: any}} */
  let held = null;
  let frame = 0;
  /** The selected army or fleet there, if the player may send it. */
  const grabbed = (x, y) => { const m = aim.chosenAt(x, y); return m && mayDrag(m) ? m.army ?? m.fleet : null; };

  function along() {
    frame = 0;
    if (!held?.on) return;
    const [x, y] = pick.toBox(...held.at), { width, height } = camera.boxSize(), pad = camera.pad();
    const push = (v, before, after) => (v < before + CARRY_EDGE_PX ? CARRY_STEP_PX : v > after - CARRY_EDGE_PX ? -CARRY_STEP_PX : 0);
    const dx = push(x, pad.left ?? 0, width - (pad.right ?? 0)), dy = push(y, pad.top ?? 0, height - (pad.bottom ?? 0));
    if (dx || dy) { camera.push(dx, dy); frame = requestAnimationFrame(along); }
    if (held.grip) onPull(held.grip, aim.at(...held.at, true));
    else aim.set(aim.at(...held.at, held.shift));
    if (!held.touch) marks.hover(pick.province(...held.at));
  }

  return {
    /** Is something held, by this pointer if given? @param {number} [pointer] */
    holds: (pointer) => Boolean(held) && (pointer === undefined || held.pointer === pointer),
    /** Is it being dragged, not only pressed? */
    dragging: () => Boolean(held?.on),
    /** A pointer goes down. @param {PointerEvent} e @returns {boolean} does it hold something now? */
    grab(e) {
      const { clientX: x, clientY: y, shiftKey: shift } = e, touch = e.pointerType === "touch";
      const id = grabbed(x, y), grip = id || shift ? null : aim.gripAt(x, y, touch);
      if (id || grip) held = { grip, pointer: e.pointerId, start: [x, y], at: [x, y], on: false, touch, shift, id };
      return Boolean(held);
    },
    /** @param {PointerEvent} e @param {() => void} onStart  the drag begins: it was no press */
    move(e, onStart) {
      held.at = [e.clientX, e.clientY];
      held.shift = e.shiftKey;
      if (!held.on) {
        if (Math.hypot(e.clientX - held.start[0], e.clientY - held.start[1]) <= TAP_SLOP_PX) return;
        onStart();
        camera.stop();
        held.on = true;
        for (const el of els) el.classList.add("carrying");
      }
      frame ||= requestAnimationFrame(along);
    },
    /** Let go without having dragged. @returns {any} the stop of a way that was clicked, or null */
    release() {
      const flag = held.grip?.stop ? held.grip : null;
      held = null;
      return flag;
    },
    /** The drag is over; without the point where it was let go nothing is ordered. @param {[number, number]} [dropAt] */
    end(dropAt) {
      const { on, touch, shift, id, grip } = held, [x, y] = dropAt ?? held.at;
      cancelAnimationFrame(frame);
      frame = 0;
      const back = (pick.army(x, y) ?? pick.fleet(x, y)) === id;
      const target = !grip && on && dropAt && !back ? aim.at(x, y, shift) : null;
      held = null;
      if (!on) return;
      for (const el of els) el.classList.remove("carrying");
      camera.redraw();
      aim.set(null);
      aim.setGrip(null);
      if (grip) onPull(grip, dropAt ? aim.at(x, y, true) : null, true);
      else onDrop(target, touch);
    },
  };
}
