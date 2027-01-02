// "Send feedback" (D-349): the player writes, sees exactly what goes with it and copies the text. The game sends nothing.

import { feedbackText } from "../feedback.js";
import { esc } from "../html.js";
import { openDialog } from "../parts/dialog.js";
import { windowHead } from "../parts/window.js";

/** What was written and not copied yet, for as long as the page is open. */
let draft = "";

/** @param {{facts: string[], words?: string}} o */
export const feedbackHtml = ({ facts, words = "" }) => `${windowHead({ titleId: "feedback-title", title: "Send feedback", note: "The game waits", closeLabel: "Close feedback" })}
<label for="feedback-words">What was good, bad or unclear? If something went wrong: what did you do just before?</label>
<textarea id="feedback-words" rows="6" maxlength="5000">${esc(words)}</textarea>
<h3>This goes with it</h3>
<pre class="feedback-facts">${esc(facts.join("\n"))}</pre>
<p class="muted">The game sends nothing by itself. Copy the text and send it, by email or chat, to whoever invited you to play.</p>
<div class="btn-row"><button type="button" class="btn" data-copy>Copy</button></div>
<p class="feedback-news" role="status"></p>`;

/** Put a text on the clipboard. Where the browser refuses, the older way. @returns {Promise<boolean>} */
async function copyText(text, field) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* not allowed here */ }
  field.value = text;
  field.hidden = false;
  field.select();
  let done = false;
  try { done = document.execCommand("copy"); } catch { /* not there either */ }
  field.hidden = done; // else it stays, selected, to be copied by hand
  return done;
}

/** Open the window. @param {{facts: string[], onClose?: () => void}} o */
export function openFeedback({ facts, onClose }) {
  const el = openDialog({ titleId: "feedback-title", cls: "feedback", html: feedbackHtml({ facts, words: draft }), onClose });
  const words = /** @type {HTMLTextAreaElement} */ (el.querySelector("#feedback-words"));
  const news = el.querySelector(".feedback-news");
  const field = Object.assign(document.createElement("textarea"), { readOnly: true, hidden: true, rows: 6 });
  field.setAttribute("aria-label", "The text to copy");
  news.after(field);
  words.addEventListener("input", () => { draft = words.value; news.textContent = ""; });
  el.querySelector("[data-copy]").addEventListener("click", async () => {
    const done = await copyText(feedbackText(words.value, facts), field);
    news.className = `feedback-news ${done ? "ng-good" : "blocked"}`;
    news.textContent = done ? "Copied. Now paste it into an email or a message." : "Your browser doesn't allow copying here. The text below is selected: copy it with Ctrl+C, or press and hold it.";
  });
  words.focus();
}
