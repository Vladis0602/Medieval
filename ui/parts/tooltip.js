// Tooltips (GDD §21, D-111): one that follows the mouse over the map, and one for things on the page.
// They never take pointer events. On touch screens a long press opens the same card.

import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";

/** Gap between the cursor and the tooltip (CSS px). */
const CURSOR_GAP_PX = 16;
/** Hover this long before the first tooltip shows; moving to another province while one is up switches at once. */
const SHOW_DELAY_MS = 200;
/** A finger held this long asks what something is. */
export const LONG_PRESS_MS = 450;
/** A finger that moves further than this scrolls, it doesn't hold. */
const PRESS_SLOP_PX = 10;

/**
 * Where to put the tooltip: below-right of the cursor, flipped to the left or above when it would
 * leave the box, and never outside the box; on another side if it would cover something to keep in sight
 * and one of the four is free. All in px relative to the box.
 * @param {{x: number, y: number}} cursor
 * @param {{width: number, height: number}} tip
 * @param {{width: number, height: number}} box
 * @param {number} [gap]
 * @param {{x: number, y: number, width: number, height: number}[]} [keep]  what it should not cover
 * @returns {{x: number, y: number}}
 */
export function placeTooltip(cursor, tip, box, gap = CURSOR_GAP_PX, keep = []) {
  const axis = (c, size, room) => {
    if (c + gap + size <= room) return c + gap;
    if (c - gap - size >= 0) return c - gap - size;
    return Math.max(0, Math.min(room - size, c + gap));
  };
  const usual = { x: axis(cursor.x, tip.width, box.width), y: axis(cursor.y, tip.height, box.height) };
  const covers = (p) => keep.some((k) => p.x < k.x + k.width && k.x < p.x + tip.width && p.y < k.y + k.height && k.y < p.y + tip.height);
  if (!covers(usual)) return usual;
  const [left, right] = [cursor.x - gap - tip.width, cursor.x + gap], [above, below] = [cursor.y - gap - tip.height, cursor.y + gap];
  const inside = (p) => p.x >= 0 && p.y >= 0 && p.x + tip.width <= box.width && p.y + tip.height <= box.height;
  return [{ x: right, y: below }, { x: right, y: above }, { x: left, y: below }, { x: left, y: above }].find((p) => inside(p) && !covers(p)) ?? usual;
}

/**
 * @param {HTMLElement} container  the map area (position: relative)
 * @param {() => Element[]} [keepClear]  what it should not cover, if there is another place
 * @returns {{show: (html: string) => void, showAt: (html: string, x: number, y: number) => void, hide: () => void, isShown: () => boolean}}
 */
export function mountTooltip(container, keepClear = () => []) {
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
    const p = placeTooltip({ x: cursor.x - r.left, y: cursor.y - r.top }, { width: el.offsetWidth, height: el.offsetHeight }, { width: r.width, height: r.height }, CURSOR_GAP_PX, keepClear().map((k) => { const b = k.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, width: b.width, height: b.height }; }));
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
    /** Show at once, at this point of the screen (long press). */
    showAt(next, x, y) {
      clearTimeout(timer);
      cursor = { x, y };
      if (next !== html) { patchHtml(el, next); html = next; }
      reveal();
    },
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
 * Tooltips for things on the page: any element with data-tip="<key>" shows contentFor(key), and one
 * with data-hint="<text>" that text. With a mouse they show after a short rest on it (at once when
 * another tooltip is open), with the keyboard on focus. On a touch screen a long press opens them,
 * and so does a tap on something that isn't a button. One tooltip for the page, never nested.
 * @param {HTMLElement} root  usually <body>
 * @param {(key: string) => string} contentFor  HTML, or "" for nothing
 * @returns {{refresh: () => void, open: (el: HTMLElement|null) => void}}  call refresh when the numbers may have changed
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
  let timer = 0;
  let pressed = null; // where a finger went down
  let swallow = false; // the click that ends a long press does nothing

  const close = () => { clearTimeout(timer); anchor = null; el.hidden = true; html = ""; };
  const owner = (e) => /** @type {HTMLElement|null} */ (e.target instanceof Element ? e.target.closest("[data-tip], [data-hint]") : null);
  function refresh() {
    if (!anchor || el.hidden) return;
    if (!anchor.isConnected) { close(); return; }
    const next = (anchor.dataset.tip && contentFor(anchor.dataset.tip)) || (anchor.dataset.hint ? esc(anchor.dataset.hint) : "");
    if (!next) { close(); return; }
    if (next === html) return;
    patchHtml(el, next);
    html = next;
    place();
  }
  function place() {
    const a = anchor.getBoundingClientRect();
    const tip = { width: el.offsetWidth, height: el.offsetHeight }, box = { width: window.innerWidth, height: window.innerHeight };
    const list = anchor.closest("[data-tips-beside]")?.getBoundingClientRect();
    const p = (list && placeAside(a, list, tip, box)) ?? placeBeside(a, tip, box);
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  }
  function open(target) {
    if (!target) return;
    close();
    anchor = target;
    el.hidden = false;
    refresh();
  }
  root.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const t = owner(e);
    if (t === anchor) return;
    const wasOpen = !el.hidden;
    close();
    if (!t) return;
    if (wasOpen) { open(t); return; }
    anchor = t;
    timer = setTimeout(() => open(t), SHOW_DELAY_MS);
  });
  document.documentElement.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") close(); });
  root.addEventListener("focusin", (e) => { if (e.target instanceof Element && e.target.matches(":focus-visible")) { const t = owner(e); if (t) open(t); else close(); } });
  root.addEventListener("pointerdown", (e) => {
    close();
    swallow = false;
    const t = e.pointerType === "mouse" ? null : owner(e);
    pressed = t && { x: e.clientX, y: e.clientY };
    if (t) timer = setTimeout(() => { swallow = true; open(t); }, LONG_PRESS_MS);
  });
  const letGo = () => { if (pressed && !swallow) clearTimeout(timer); pressed = null; };
  root.addEventListener("pointermove", (e) => { if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > PRESS_SLOP_PX) letGo(); });
  root.addEventListener("pointercancel", letGo);
  root.addEventListener("pointerup", letGo);
  root.addEventListener("contextmenu", (e) => { if (swallow || pressed) e.preventDefault(); });
  root.addEventListener("click", (e) => {
    if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }
    const t = owner(e);
    if (t && /** @type {PointerEvent} */ (e).pointerType === "touch" && !(/** @type {Element} */ (e.target).closest("button, a, select, input"))) open(t);
  }, { capture: true });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); }, { capture: true });
  return { refresh, open };
}

/**
 * Beside the window an element is in, level with it, so it covers none of the list; null without room.
 * @param {{top: number}} a  the element's box
 * @param {{left: number, right: number}} list  the window's box
 * @param {{width: number, height: number}} tip
 * @param {{width: number, height: number}} box
 */
export function placeAside(a, list, tip, box, gap = 8) {
  const x = list.right + gap + tip.width <= box.width ? list.right + gap : list.left - gap - tip.width;
  return x < 0 ? null : { x, y: Math.max(gap, Math.min(a.top, box.height - tip.height - gap)) };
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
