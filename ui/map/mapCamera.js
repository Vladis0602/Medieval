// What part of the map is on screen, and every way of moving it (D-345): at once, as a slide, with the
// fingers, the wheel, the keys or the buttons. The geometry is in camera.js (pure); this file holds the
// camera, and moves the picture already drawn or has it drawn anew (`draw`).

import { centerCamera, clampCamera, fitCamera, gestureTransform, overscanPx, overscanViewBox, panBy, pinchCamera, pxPerUnit, revealCamera, screenToMap, viewBoxOf, wheelFactor, zoomAt } from "./camera.js";

/** Redraw this long after the last wheel step; until then the picture is only moved. */
const WHEEL_REDRAW_MS = 150;
/** How long the map takes to slide to a province or out from under a window. */
const GLIDE_MS = 240;

/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {import("./camera.js").Pad} Pad */
/** @typedef {[number, number]} Point */

/**
 * @param {object} o
 * @param {HTMLElement} o.container  the visible map box
 * @param {any[]} o.layers  the pictures that move together
 * @param {{width: number, height: number}} o.mapSize
 * @param {() => Pad} o.room  how far the map may be pulled past its edges
 * @param {(area: [number, number, number, number]) => void} o.onView
 * @param {(shot: {area: [number, number, number, number], ppu: number, zoomed: boolean, width: number, height: number}) => void} o.draw
 *   draw what depends on the camera: `area` in map units, drawn `width` × `height` px large
 */
export function createMapCamera({ container, layers, mapSize, room, onView, draw }) {
  let cam = fitCamera(mapSize);
  let lastPpu = null;
  /** What the open windows cover. @type {Pad} */
  let pad = {};
  let drawn = null; // the camera the picture was last drawn for
  let margin = 0; // px drawn past each edge of the visible box (overscanPx)

  /** The visible map box (CSS px); the pictures themselves are larger by `margin` on each side. Its size
   *  is kept: reading it from the page in the middle of a frame forces a layout. */
  let box = null;
  const boxSize = () => (box ??= { width: container.clientWidth || 1, height: container.clientHeight || 1 });

  /** Draw the map for a camera: viewBox (with the overscan margin), and the zoom-dependent sizes. @param {Camera} next */
  function apply(next) {
    const box = boxSize();
    cam = clampCamera(next, mapSize, box, room());
    const m = overscanPx(box), width = box.width + 2 * m, height = box.height + 2 * m;
    if (m !== margin || layers[0].style.width !== `${width}px` || layers[0].style.height !== `${height}px`) {
      margin = m;
      for (const el of layers) Object.assign(el.style, { left: `${-m}px`, top: `${-m}px`, width: `${width}px`, height: `${height}px` });
    }
    onView(viewBoxOf(cam, mapSize, box));
    const area = overscanViewBox(cam, mapSize, box, margin);
    const vb = area.map((v) => v.toFixed(2)).join(" ");
    for (const el of layers) { el.setAttribute("viewBox", vb); el.style.transform = ""; }
    drawn = cam;
    const ppu = pxPerUnit(cam, mapSize, box), zoomed = ppu !== lastPpu;
    lastPpu = ppu;
    draw({ area, ppu, zoomed, width, height });
  }

  /**
   * Show a camera without redrawing: move and scale the picture already drawn (a GPU transform,
   * cheap on phones). Redraws only when the picture no longer covers the box or gets too blurry.
   * @param {Camera} next
   */
  function preview(next) {
    const box = boxSize();
    const c = clampCamera(next, mapSize, box, room());
    const t = drawn && gestureTransform(drawn, c, mapSize, box, margin);
    if (!t || !t.ok) { apply(c); return; }
    cam = c;
    onView(viewBoxOf(cam, mapSize, box));
    const tf = `translate(${t.tx.toFixed(2)}px, ${t.ty.toFixed(2)}px) scale(${t.scale.toFixed(5)})`;
    for (const el of layers) el.style.transform = tf;
  }

  // ---- Slides (D-106) ----
  let glideFrame = 0;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stop = () => { cancelAnimationFrame(glideFrame); glideFrame = 0; };

  /** Slide the map to a camera: moves the picture already drawn, and redraws once at the end. @param {Camera} target */
  function glideTo(target) {
    stop();
    const from = cam;
    if (Math.hypot(target.cx - from.cx, target.cy - from.cy) * (lastPpu || 1) < 1) return;
    if (calm.matches || document.hidden) { apply(target); return; }
    let t0 = null;
    const step = (t) => {
      t0 ??= t;
      const k = Math.min(1, (t - t0) / GLIDE_MS);
      const e = 1 - (1 - k) ** 3;
      if (k === 1) { glideFrame = 0; apply(target); return; }
      preview({ zoom: target.zoom, cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e });
      glideFrame = requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  }

  // ---- Drag and pinch: they move the picture at most once per frame (touch screens send more moves
  // than that) and redraw it sharp when the fingers lift ----
  let gesturing = false;
  let base = cam; // where the gesture began
  let pending = null;
  let frame = 0;
  const schedule = (next) => {
    pending = next;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; preview(pending); });
  };
  const flush = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    preview(pending);
  };
  const gesture = {
    begin() { flush(); gesturing = true; base = cam; },
    /** @param {Point} from @param {Point} to */
    pan: (from, to) => schedule(panBy(base, mapSize, boxSize(), to[0] - from[0], to[1] - from[1], room())),
    /** Two fingers, in the box's px. @param {[Point, Point]} from @param {[Point, Point]} to */
    pinch: (from, to) => schedule(pinchCamera(base, mapSize, boxSize(), from, to, room())),
    end() { flush(); gesturing = false; apply(cam); }, // sharp, with the normal terrain tile bounds
  };

  // ---- Wheel, keys and buttons ----
  let wheelTimer = 0;
  /** Zoom around a point of the box. @param {WheelEvent} e @param {Point} at */
  function wheel(e, at) {
    stop();
    preview(zoomAt(cam, mapSize, boxSize(), wheelFactor(e), at[0], at[1], room()));
    clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(() => { wheelTimer = 0; apply(cam); }, WHEEL_REDRAW_MS); // a trackpad sends many small steps
  }
  /** Zoom around the middle of the part no window covers. @param {number} f */
  function zoomBy(f) {
    stop();
    const box = boxSize();
    apply(zoomAt(cam, mapSize, box, f, (box.width + (pad.left ?? 0) - (pad.right ?? 0)) / 2, (box.height + (pad.top ?? 0) - (pad.bottom ?? 0)) / 2, room()));
  }

  // Keep the same view when the window or layout changes size.
  const resize = new ResizeObserver(() => { box = null; apply(cam); });
  resize.observe(container);

  return {
    now: () => cam,
    boxSize,
    /** Screen px per map unit as last drawn; null before the first time. */
    ppu: () => lastPpu,
    pad: () => pad,
    /** Tell the map what the open windows cover. The map itself stays where it is. @param {Pad} next */
    setPadding: (next) => { pad = next; },
    /** What is on screen, [x, y, width, height] in map units. */
    view: () => viewBoxOf(cam, mapSize, boxSize()),
    /** The map point at a point of the box. @param {Point} at */
    toMap: ([x, y]) => screenToMap(cam, mapSize, boxSize(), x, y),
    /** Draw the map sharp where it is. */
    redraw: () => apply(cam),
    /** Go there at once. @param {Camera} next */
    jump: (next) => { stop(); apply(next); },
    stop, gesture, wheel, zoomBy,
    fit: () => { stop(); apply(fitCamera(mapSize)); },
    /** Move by px, without drawing anew. @param {number} dx @param {number} dy */
    push: (dx, dy) => preview(panBy(cam, mapSize, boxSize(), dx, dy, room())),
    /** Slide a point to the middle of the part no window covers. @param {Point} at */
    center: (at) => glideTo(centerCamera(cam, mapSize, boxSize(), at, pad)),
    /** Slide a place out from under a window; nothing moves when it is already in the open. @param {any} place  spots and area */
    reveal: (place) => glideTo(revealCamera(cam, mapSize, boxSize(), place, pad)),
    gesturing: () => gesturing,
    /** Is the map being moved or zoomed? */
    moving: () => gesturing || Boolean(wheelTimer || glideFrame),
    destroy() {
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
      stop();
      clearTimeout(wheelTimer);
    },
  };
}
