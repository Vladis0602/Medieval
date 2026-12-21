// PC hover tooltip over the map (GDD §21): follows the mouse, stays inside the map area, and
// never takes pointer events. Touch screens have no hover; there the same facts are in the panel.

import { patchHtml } from "../dom/patch.js";

/** Gap between the cursor and the tooltip (CSS px). */
const CURSOR_GAP_PX = 16;
/** Hover this long before the first tooltip shows; moving to another province while one is up switches at once. */
export const SHOW_DELAY_MS = 200;

/**
 * Where to put the tooltip: below-right of the cursor, flipped to the left or above when it would
 * leave the box, and never outside the box. All in px relative to the box.
 * @param {{x: number, y: number}} cursor
 * @param {{width: number, height: number}} tip
 * @param {{width: number, height: number}} box
 * @param {number} [gap]
 * @returns {{x: number, y: number}}
 */
export function placeTooltip(cursor, tip, box, gap = CURSOR_GAP_PX) {
  const axis = (c, size, room) => {
    if (c + gap + size <= room) return c + gap;
    if (c - gap - size >= 0) return c - gap - size;
    return Math.max(0, Math.min(room - size, c + gap));
  };
  return { x: axis(cursor.x, tip.width, box.width), y: axis(cursor.y, tip.height, box.height) };
}

/**
 * @param {HTMLElement} container  the map area (position: relative)
 * @returns {{show: (html: string) => void, hide: () => void, isShown: () => boolean}}
 */
export function mountTooltip(container) {
  const el = document.createElement("div");
  el.className = "map-tooltip";
  el.setAttribute("role", "tooltip");
  el.hidden = true;
  container.append(el);
  let html = "";
  let cursor = null;
  let timer = 0;

  function place() {
    if (!cursor) return;
    const r = container.getBoundingClientRect();
    const p = placeTooltip({ x: cursor.x - r.left, y: cursor.y - r.top }, { width: el.offsetWidth, height: el.offsetHeight }, { width: r.width, height: r.height });
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  }
  function reveal() {
    timer = 0;
    el.hidden = false;
    place();
  }
  container.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    cursor = { x: e.clientX, y: e.clientY };
    if (!el.hidden) place();
  });

  return {
    /** Show (or refresh) the tooltip with this content; cheap when the content is unchanged. */
    show(next) {
      if (next !== html) { patchHtml(el, next); html = next; if (!el.hidden) place(); }
      if (el.hidden && !timer) timer = setTimeout(reveal, SHOW_DELAY_MS);
    },
    hide() {
      clearTimeout(timer);
      timer = 0;
      el.hidden = true;
      html = "";
    },
    isShown: () => !el.hidden,
  };
}
