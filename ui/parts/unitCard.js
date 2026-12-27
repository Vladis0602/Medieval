// A company, or a ship, as a card (D-227): its portrait, how many, the name, and a bar with its strength. The same
// card, always the same size, in the army bar, the fleet bar and the Troops tab. What a unit is good for is in its
// tooltip: hover with a mouse, tap on a touch screen.

import { countText, wholeCompanies } from "../map/armies.js";
import { esc } from "../html.js";
import { fmtSupply } from "../panels/losses.js";

/**
 * @param {{id: string, name: string, picture: string, count: number, lost?: number, unique?: boolean, gone?: boolean}} u
 *   lost: strength it can win back, or lost in a battle; gone: nothing is left of it; picture: markup
 * @param {string} [kind]  what its tooltip is about: "unit" or "ship"
 */
export function unitCardHtml(u, kind = "unit") {
  const now = wholeCompanies(u.count), whole = Math.max(now, wholeCompanies(u.count + (u.lost ?? 0))); // its full size, if known
  return `<li class="unit-card${u.unique ? " is-unique" : ""}${u.gone ? " is-gone" : ""}" data-tip="${kind}:${esc(u.id)}">${u.picture}<strong class="unit-count"><span class="sr-only">${esc(u.name)} </span>${
    whole > now ? `×${fmtSupply(u.count)}/${whole}` : countText(u.count)}</strong><span class="unit-name" aria-hidden="true">${esc(u.name)}</span><span class="meter strength"><span style="width:${((u.count / whole) * 100).toFixed(0)}%"></span></span></li>`;
}

/** A row of cards. @param {Parameters<typeof unitCardHtml>[0][]} units */
export const unitCardsHtml = (units, kind = "unit", name = "Companies") => `<ul class="plain unit-cards" aria-label="${esc(name)}">${units.map((u) => unitCardHtml(u, kind)).join("")}</ul>`;
