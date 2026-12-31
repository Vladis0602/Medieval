// The keyboard on the map: hold WASD or the arrows to move it, + and − zoom, Home shows all of it.

import { isTyping } from "../keys.js";

/** CSS px per second. */
const PAN_PX_PER_S = 700;
const PAN_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

/**
 * @param {{start: () => void, pan: (dx: number, dy: number) => void, end: () => void, zoomIn: () => void, zoomOut: () => void, fit: () => void}} on
 *   start and end: a key held to move the map goes down, and the last one is up again
 */
export function createKeyPan(on) {
  const held = new Set();
  let frame = 0;
  let last = 0;
  function loop(t) {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60;
    last = t;
    let dx = 0, dy = 0;
    for (const k of held) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    const len = Math.hypot(dx, dy);
    if (len) on.pan((dx / len) * PAN_PX_PER_S * dt, (dy / len) * PAN_PX_PER_S * dt);
    frame = held.size ? requestAnimationFrame(loop) : 0;
    if (!frame) { last = 0; on.end(); }
  }
  /** What a key does besides moving the map. */
  function press(e) {
    if (/^Digit[1-9]$/.test(e.code)) return null; // number groups; on some keyboards the 1 gives a plus
    if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") return on.zoomIn;
    if (e.key === "-" || e.code === "NumpadSubtract") return on.zoomOut;
    return e.code === "Home" ? on.fit : null;
  }
  const down = (e) => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PAN_KEYS[e.code]) {
      e.preventDefault();
      held.add(e.code);
      on.start();
      if (!frame) frame = requestAnimationFrame(loop);
      return;
    }
    const act = press(e);
    if (act) { e.preventDefault(); act(); }
  };
  const up = (e) => held.delete(e.code);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  return {
    /** Is a key moving the map? */
    moving: () => frame !== 0,
    /** Forget the keys held: the window lost the focus and will not hear them go up. */
    release: () => held.clear(),
    destroy() {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
