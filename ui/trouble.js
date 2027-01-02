// When something breaks while a game runs: say so instead of standing still without a word.
// eachOf and troubleText are pure; mountTrouble puts the message on the page.

import { VERSION } from "./releases.js";

/** Do all of them, even if one fails; then throw the first error. */
export function eachOf(steps) {
  let first = null;
  for (const step of steps) try { step(); } catch (err) { first ??= err; }
  if (first) throw first;
}

/** The game doesn't answer: its worker may be gone without a word (D-319). */
export class Silence extends Error {}

/** How long an answer may take, in ms, before the player is told. */
export const SILENCE_MS = 30_000;

/** @param {Error} err @param {boolean} stopped  the game itself broke, not only its picture */
export function troubleText(err, stopped) {
  if (err instanceof Silence) return "The game hasn't answered for half a minute. If the clock stays still, reload the page and continue from the last autosave.";
  return stopped
    ? `The game has stopped because of an error. Reload the page and continue from your last save. (${err.message}; version ${VERSION})`
    : `Part of the screen can't be drawn because of an error. The game goes on and is still saved. Reloading the page may help. (${err.message}; version ${VERSION})`;
}

/** @param {{page?: any, onReport?: (text: string) => void}} [o]  onReport: the player wants to tell us about it
 * @returns {(err: Error|null, stopped?: boolean) => void}  shows each kind of trouble once; null: the game answers again */
export function mountTrouble({ page = document, onReport = () => {} } = {}) {
  let el = null;
  let shown = "";
  return (err, stopped = false) => {
    if (!err) { if (shown === troubleText(new Silence(), false)) { el.hidden = true; shown = ""; } return; }
    const text = troubleText(err, stopped);
    if (text === shown) return;
    shown = text;
    console.error(err);
    if (!el) {
      el = page.createElement("div");
      el.id = "trouble";
      el.setAttribute("role", "alert");
      page.body.append(el);
    }
    const p = page.createElement("p");
    p.textContent = text;
    const button = (label, cls, press) => { const b = page.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.addEventListener("click", press); return b; };
    el.replaceChildren(p, button("Reload", "btn", () => page.defaultView.location.reload()), button("Send feedback", "btn btn-secondary", () => onReport(text)), button("Close", "btn btn-secondary", () => { el.hidden = true; }));
    el.hidden = false;
  };
}
