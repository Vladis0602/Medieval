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

/**
 * Tooltips for things on the page (resources, later units and buildings): any element with
 * data-tip="<key>" shows contentFor(key) on hover, keyboard focus or tap. One tooltip for the page.
 * @param {HTMLElement} root  usually <body>
 * @param {(key: string) => string} contentFor  HTML, or "" for nothing
 * @returns {{refresh: () => void}}  call refresh when the numbers may have changed
 */
export function mountElementTips(root, contentFor) {
  const el = document.createElement("div");
  el.className = "map-tooltip element-tip";
  el.setAttribute("role", "tooltip");
  el.hidden = true;
  root.append(el);
  /** @type {HTMLElement|null} */
  let anchor = null;
  let html = "";

  const close = () => { anchor = null; el.hidden = true; html = ""; };
  function refresh() {
    if (!anchor) return;
    if (!anchor.isConnected) { close(); return; }
    const next = contentFor(anchor.dataset.tip ?? "");
    if (!next) { close(); return; }
    if (next !== html) { patchHtml(el, next); html = next; }
    el.hidden = false;
    const a = anchor.getBoundingClientRect();
    const p = placeBeside(a, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  }
  const over = (e) => {
    const t = /** @type {HTMLElement|null} */ (e.target instanceof Element ? e.target.closest("[data-tip]") : null);
    if (t === anchor) return;
    if (t) { anchor = t; refresh(); } else close();
  };
  root.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") over(e); });
  root.addEventListener("focusin", over);
  root.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") over(e); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); }, { capture: true });
  return { refresh };
}

/**
 * Under an element, or above it when there is no room, never outside the window.
 * @param {{left: number, top: number, bottom: number}} a  the element's box
 * @param {{width: number, height: number}} tip
 * @param {{width: number, height: number}} box
 */
export function placeBeside(a, tip, box, gap = 6) {
  const y = a.bottom + gap + tip.height <= box.height ? a.bottom + gap : Math.max(0, a.top - gap - tip.height);
  return { x: Math.max(gap, Math.min(a.left, box.width - tip.width - gap)), y };
}
