// The menu window (M5.5, D-106): new game, auto-pause, controls, and the debug tools with
// ?debug=1. Its content is in index.html; this opens and closes it.

import { onHotkey } from "./keys.js";

/** The running game would be lost: the button asks once more. */
const SURE = "This game will be lost. Press again to start over";

/**
 * @param {{debug: boolean, playing: string, onNewGame: () => void, onDebug: () => void, onOpen: () => void}} o
 *   playing: the realm and difficulty; onDebug: turn the debug tools on or off; onOpen: close whatever shares its place
 * @returns {{el: HTMLElement, toggle: (show?: boolean) => void, close: () => void}}
 */
export function mountMenu({ debug, playing, onNewGame, onDebug, onOpen }) {
  const el = document.getElementById("menu");
  const btn = document.getElementById("btn-menu");
  document.getElementById("menu-playing").textContent = playing;
  const newBtn = document.getElementById("btn-new-game");
  const newText = newBtn.querySelector("span");
  const usual = newText.textContent;
  const askAgain = (on) => { newBtn.classList.toggle("sure", on); newText.textContent = on ? SURE : usual; };
  newBtn.addEventListener("click", () => { if (newBtn.classList.contains("sure")) onNewGame(); else askAgain(true); });
  const toggle = (show = el.hidden) => {
    if (show) onOpen();
    askAgain(false);
    el.hidden = !show;
    btn.setAttribute("aria-expanded", String(show));
  };
  const debugTools = document.getElementById("menu-debug");
  if (debug) debugTools.hidden = false; else debugTools.remove(); // with it, the x5000 speed
  const debugBtn = document.getElementById("btn-debug");
  debugBtn.setAttribute("aria-pressed", String(debug));
  debugBtn.addEventListener("click", onDebug);
  btn.addEventListener("click", () => toggle());
  el.addEventListener("click", (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest("[data-close]")) { toggle(false); btn.focus(); }
  });
  onHotkey((key, e) => { // mounted first, so Esc closes the menu before anything under it
    if (key === "escape" && !el.hidden) { e.stopImmediatePropagation(); toggle(false); btn.focus(); }
  });
  return { el, toggle, close: () => toggle(false) };
}
