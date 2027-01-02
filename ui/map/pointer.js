// The mouse, pen and fingers on the map: who a press belongs to (a loop, a dragged army, or the map
// itself), clicks and taps, the long press, what is under the mouse, right-click and wheel.

import { LONG_PRESS_MS } from "../parts/tooltip.js";
import { createGestures } from "./gestures.js";

/**
 * @param {SVGSVGElement} svg  the base map
 * @param {object} o
 * @param {any} o.camera  mapCamera.js
 * @param {any} o.pick  pick.js
 * @param {any} o.aim  aim.js
 * @param {any} o.marks  mapMarks.js
 * @param {any} o.lasso  lassoTool.js
 * @param {any} o.carry  carry.js
 * @param {(tap: any) => void} o.onTap
 * @param {(at: any) => void} o.onHold
 * @param {(target: any, shift: boolean) => void} o.onCommand
 * @param {(grip: any, target: any, done?: boolean, remove?: boolean) => void} o.onPull
 */
export function mountPointer(svg, { camera, pick, aim, marks, lasso, carry, onTap, onHold, onCommand, onPull }) {
  // Mouse, pen or one finger: drag to pan, a press that hardly moves is a click / tap.
  // Two fingers: pinch to zoom and pan together (ui/map/gestures.js).
  const gestures = createGestures();
  const toBox = ([x, y]) => pick.toBox(x, y);
  const capture = (e) => { try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };

  function tap({ x, y }, shift) {
    onTap({
      x, y, province: pick.province(x, y), army: pick.army(x, y), fleet: pick.fleet(x, y), rider: pick.rider(x, y)?.armyId ?? null, battle: pick.battlefield(x, y), shift,
      target: aim.at(x, y, shift),
    });
  }
  function onGesture(g, shift = false) {
    if (!g) return;
    if (g.type === "tap") { tap(g, shift); return; }
    camera.stop();
    if (g.type === "end") {
      camera.gesture.end();
      svg.classList.remove("dragging");
      return;
    }
    if (g.begin) {
      camera.gesture.begin();
      svg.classList.add("dragging");
      marks.hover(null);
    }
    if (g.type === "pan") camera.gesture.pan(g.from, g.to);
    else camera.gesture.pinch([toBox(g.from[0]), toBox(g.from[1])], [toBox(g.to[0]), toBox(g.to[1])]);
  }

  /** A finger that stays put asks what is there; lifting it then is no tap. */
  let holdTimer = 0;
  const stopHold = () => clearTimeout(holdTimer);
  function hold(e) {
    stopHold();
    if (e.pointerType === "mouse") return;
    const { clientX: x, clientY: y } = e;
    holdTimer = window.setTimeout(() => {
      if (gestures.mode() !== "press" && !(carry.holds() && !carry.dragging())) return;
      gestures.reset();
      if (carry.holds()) carry.release();
      onHold({ province: pick.province(x, y), army: pick.army(x, y), sea: pick.fleet(x, y) ?? pick.rider(x, y)?.id ?? pick.zone(x, y), x, y });
    }, LONG_PRESS_MS);
  }

  let middle = false; // the middle button only moves the map: its click is no tap
  function down(e) {
    if (e.button !== 0 && e.button !== 1) return;
    middle = e.button === 1;
    if (lasso.drawing()) { lasso.drop(); return; } // a second finger: not a loop after all
    if (middle) onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
    else if (carry.holds()) { carry.end(); return; }
    else if ((lasso.armed() || (e.shiftKey && e.pointerType === "mouse")) && !gestures.active()) lasso.begin(e);
    else {
      if (gestures.active() || !carry.grab(e)) onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
      hold(e);
    }
    capture(e);
  }

  let mouse = null; // the last mouse position over the map, for Shift pressed while it rests
  /** The mouse moves over the map with no button down. */
  function look(e) {
    const { clientX: x, clientY: y, shiftKey: shift } = e;
    mouse = [x, y];
    const army = pick.army(x, y), grip = shift ? null : aim.gripAt(x, y, false);
    aim.set(grip ? null : aim.at(x, y, shift));
    aim.setGrip(grip);
    const ship = army ? null : pick.fleet(x, y) ?? pick.rider(x, y)?.id ?? null;
    const field = army || ship ? null : pick.battlefield(x, y);
    marks.hover(pick.province(x, y), army, ship ?? pick.zone(x, y), field);
    svg.classList.toggle("over-army", Boolean(army ?? ship ?? field));
  }
  function move(e) {
    if (carry.holds()) { if (carry.holds(e.pointerId)) carry.move(e, stopHold); return; }
    if (lasso.drawing()) { if (lasso.drawing(e.pointerId)) lasso.move(e); return; }
    if (gestures.active()) {
      onGesture(gestures.move(e.pointerId, e.clientX, e.clientY));
      if (gestures.mode() !== "press") return;
    }
    if (e.pointerType === "mouse") look(e);
  }

  function up(e) {
    const at = { x: e.clientX, y: e.clientY };
    if (carry.holds(e.pointerId)) {
      stopHold();
      if (carry.dragging()) carry.end([at.x, at.y]);
      else {
        const flag = carry.release(); // a click after all
        if (flag) { aim.setGrip(null); onPull(flag, null, true, true); }
        else tap(at, e.shiftKey);
      }
    } else if (lasso.drawing(e.pointerId)) { if (lasso.up()) tap(at, e.shiftKey); }
    onGesture(gestures.up(e.pointerId, at.x, at.y, middle), e.shiftKey);
  }
  function cancel(e) {
    if (carry.holds(e.pointerId)) carry.end();
    if (lasso.drawing(e.pointerId)) lasso.drop();
    onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, true));
  }

  svg.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // no scrolling circle
  svg.addEventListener("pointerdown", down);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", cancel);
  svg.addEventListener("pointerleave", () => { if (!gestures.active()) { mouse = null; aim.set(null); aim.setGrip(null); marks.hover(null); } });
  // A tap opens the sheet and lifts the map buttons above it: without this, the click a phone sends
  // after the tap would press the button that has just arrived under the finger.
  svg.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // Right-click (PC): an order for the selected army, given by main.js. Never the browser menu.
  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (aim.any() && /** @type {PointerEvent} */ (e).pointerType !== "touch") onCommand(aim.at(e.clientX, e.clientY, e.shiftKey), e.shiftKey);
  });
  // Wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (lasso.drawing() || carry.holds() || gestures.mode() === "pan" || gestures.mode() === "pinch") return; // the gesture owns the camera
    camera.wheel(e, pick.toBox(e.clientX, e.clientY));
    marks.hover(pick.province(e.clientX, e.clientY)); // near the edges the view is clamped, so the map can shift under the cursor
  }, { passive: false });

  const onShift = (e) => { if (e.key === "Shift" && mouse && !gestures.active()) aim.set(aim.at(mouse[0], mouse[1], e.type === "keydown")); };
  /** The window lost the focus and will not hear the button or finger go up. */
  const onBlur = () => { if (carry.holds()) carry.end(); if (lasso.drawing()) lasso.drop(); onGesture(gestures.reset()); };
  window.addEventListener("keydown", onShift);
  window.addEventListener("keyup", onShift);
  window.addEventListener("blur", onBlur);

  return {
    destroy() {
      stopHold();
      window.removeEventListener("keydown", onShift);
      window.removeEventListener("keyup", onShift);
      window.removeEventListener("blur", onBlur);
    },
  };
}
