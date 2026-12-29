// The small "i" beside a heading or a fact (D-287): the rule behind it, out of the way until asked for.
// It opens like every hint: under the mouse, on keyboard focus, by a tap. For explanations only: a
// warning, or why something is refused, stays in plain sight.
import { esc } from "../html.js";

/** @param {string} text  plain text; "" gives no mark */
export const infoHtml = (text) => (text ? ` <span class="info-mark" role="note" tabindex="0" data-hint="${esc(text)}" aria-label="${esc(text)}">i</span>` : "");
