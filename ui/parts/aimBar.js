// The army bar while it waits for a click on the map: one line, so that the map stays in view (D-296). And
// what the last order did, with the button that takes a march back. For armies, groups and fleets.

import { esc } from "../html.js";
import { icon } from "./icons.js";

const WAYS = [["", "Quickest"], ["land", "By land"], ["sea", "By ship"]];

/**
 * @param {object} o
 * @param {string} o.name
 * @param {string} o.prompt
 * @param {string|null} [o.by]  "land" or "sea" if the player chose; leave it out where there is no choice
 */
export function aimLineHtml({ name, prompt, by }) {
  const ways = by === undefined ? "" : `<span class="aim-ways" role="group" aria-label="How to get there">${WAYS.map(([id, text]) => `<button type="button" class="btn btn-secondary" data-by="${id}" aria-pressed="${(by ?? "") === id}">${text}</button>`).join("")}</span>`;
  return `<div class="army-aim">${icon("move")}<h2 id="army-title">${esc(name)}</h2><p class="army-prompt" role="status">${prompt}</p>${ways}<button type="button" class="btn btn-secondary" data-army-cancel>Cancel</button></div>`;
}

/** Why an order was refused, and what one did. */
export function messagesHtml({ notice = "", done = "", undo = false }) {
  return `${notice ? `<p class="army-note blocked" role="alert">${esc(notice)}</p>` : ""}${
    done ? `<div class="army-note done" role="status">${esc(done)}${undo ? ` <button type="button" class="btn btn-secondary" data-undo data-hint="Take this order back (Z)">Undo</button>` : ""}</div>` : ""}`;
}
