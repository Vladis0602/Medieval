// The menu window (M5.5, D-106): realm picker, auto-pause, controls, and the debug tools with
// ?debug=1. Its content is in index.html; this opens and closes it.

import { onHotkey } from "./keys.js";

/**
 * @param {{debug: boolean, onOpen: () => void}} o  onOpen: close whatever shares its place
 * @returns {{el: HTMLElement, toggle: (show?: boolean) => void, close: () => void}}
 */
export function mountMenu({ debug, onOpen }) {
  const el = document.getElementById("menu");
  const btn = document.getElementById("btn-menu");
  const toggle = (show = el.hidden) => {
    if (show) onOpen();
    el.hidden = !show;
    btn.setAttribute("aria-expanded", String(show));
  };
  const debugTools = document.getElementById("menu-debug");
  if (debug) debugTools.hidden = false; else debugTools.remove(); // with it, the x5000 speed
  const debugBtn = document.getElementById("btn-debug");
  debugBtn.setAttribute("aria-pressed", String(debug));
  debugBtn.addEventListener("click", () => {
    const next = new URLSearchParams(location.search);
    if (debug) next.delete("debug"); else next.set("debug", "1");
    location.search = next.toString();
  });
  btn.addEventListener("click", () => toggle());
  el.addEventListener("click", (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest("[data-close]")) { toggle(false); btn.focus(); }
  });
  onHotkey((key, e) => { // mounted first, so Esc closes the menu before anything under it
    if (key === "escape" && !el.hidden) { e.stopImmediatePropagation(); toggle(false); btn.focus(); }
  });
  return { el, toggle, close: () => toggle(false) };
}
