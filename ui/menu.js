// The menu window (M5.5, D-106): saving, new game, auto-pause, controls, and the debug tools with
// ?debug=1. Its content is in index.html; this opens and closes it.

import { onHotkey } from "./keys.js";
import { openWhatsNew } from "./panels/whatsNew.js";
import { VERSION } from "./releases.js";

/** The running game couldn't be saved and would be lost: the button asks once more. */
const SURE = "This game can't be saved and will be lost. Press again to go on";

/**
 * @param {{debug: boolean, playing: string, onSave: () => void, onSaveFile: () => void, onFeedback: (onClose: () => void) => void, onNewGame: (sure: boolean) => Promise<boolean>, onDebug: (sure: boolean) => Promise<boolean>, onOpen: () => void}} o
 *   playing: the realm and difficulty; onNewGame, onDebug (turn the debug tools on or off): leave this
 *   page once the game is saved, or when sure; false if it isn't saved; onOpen: close whatever shares its place
 * @returns {{el: HTMLElement, toggle: (show?: boolean) => void, news: (text: string, bad: boolean) => void, close: () => void}}
 */
export function mountMenu({ debug, playing, onSave, onSaveFile, onFeedback, onNewGame, onDebug, onOpen }) {
  const el = document.getElementById("menu");
  const btn = document.getElementById("btn-menu");
  document.getElementById("menu-playing").textContent = playing;
  const newsEl = document.getElementById("save-news");
  document.getElementById("btn-save").addEventListener("click", onSave);
  document.getElementById("btn-save-file").addEventListener("click", onSaveFile);
  const feedbackBtn = document.getElementById("btn-feedback");
  feedbackBtn.addEventListener("click", () => onFeedback(() => feedbackBtn.focus()));
  const newsBtn = document.getElementById("btn-whats-new");
  newsBtn.querySelector(".muted").textContent = VERSION;
  newsBtn.addEventListener("click", () => openWhatsNew(() => newsBtn.focus()));
  /** A button that leaves the running game; it asks again only if the game would be lost. */
  const leaving = (btn, leave) => {
    const text = btn.querySelector("span");
    const usual = text.innerHTML;
    const askAgain = (on) => { btn.classList.toggle("sure", on); if (on) text.textContent = SURE; else text.innerHTML = usual; };
    btn.addEventListener("click", async () => { if (!(await leave(btn.classList.contains("sure")))) askAgain(true); });
    return () => askAgain(false);
  };
  const calm = [leaving(document.getElementById("btn-new-game"), onNewGame), leaving(document.getElementById("btn-debug"), onDebug)];
  const toggle = (show = el.hidden) => {
    if (show) onOpen();
    for (const c of calm) c();
    el.hidden = !show;
    btn.setAttribute("aria-expanded", String(show));
  };
  const debugTools = document.getElementById("menu-debug");
  if (debug) debugTools.hidden = false; else debugTools.remove(); // with it, the x5000 speed
  document.getElementById("btn-debug").setAttribute("aria-pressed", String(debug));
  btn.addEventListener("click", () => toggle());
  el.addEventListener("click", (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest("[data-close]")) { toggle(false); btn.focus(); }
  });
  onHotkey((key, e) => { // mounted first, so Esc closes the menu before anything under it
    if (key === "escape" && !el.hidden) { e.stopImmediatePropagation(); toggle(false); btn.focus(); }
  });
  /** What to say about the last save. */
  const news = (text, bad) => { newsEl.textContent = text; newsEl.classList.toggle("blocked", bad); };
  return { el, toggle, news, close: () => toggle(false) };
}
