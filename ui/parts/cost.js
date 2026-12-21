// A price as icons and numbers, the same everywhere (M5.5). What the realm can't afford is marked
// in red; the resource's name stays there for screen readers.

import { wholeNumber } from "../format.js";
import { esc, label } from "../html.js";
import { resourceIcon } from "./icons.js";

const num = (n) => wholeNumber(Math.round(n));

/**
 * @param {Record<string, number>} cost
 * @param {Record<string, number>} [have]  the realm's stock; without it nothing is marked
 */
export function costHtml(cost, have) {
  const items = Object.entries(cost).map(([r, v]) => {
    const short = have !== undefined && (have[r] ?? 0) < v;
    return `<span class="cost-item${short ? " short" : ""}">${resourceIcon(r)}${num(v)}<span class="sr-only"> ${esc(label(r))}${short ? " (not enough)" : ""}</span></span>`;
  }).join(" ");
  return `<span class="cost">${items}</span>`;
}
