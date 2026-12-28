// A company, or a ship, as a card (D-227): its portrait, how many, the name, and a bar with its strength. The same
// card, always the same size, in the army bar, the fleet bar and the Troops tab. What a unit is good for is in its
// tooltip: hover with a mouse, tap on a touch screen. The bars show the roster (D-262): a card for every company,
// the commander before them. The game knows the strength of all companies of a kind together, not of each one, so
// they share it evenly. A green cross in the upper right corner: it is winning strength back (D-265). The upper
// left corner is kept free for the marks of experience to come.

import { countText, wholeCompanies } from "../map/armies.js";
import { esc } from "../html.js";
import { fmtSupply } from "../panels/losses.js";
import { icon } from "./icons.js";
import { portraitHtml } from "./portraits.js";

/** The green cross. @param {{recovering?: boolean}} u @param {string} kind */
const crossHtml = (u, kind) => (u.recovering ? `<span class="recovering">${icon("cross")}<span class="sr-only">${kind === "ship" ? "Under repair" : "Recovering"} </span></span>` : "");

/**
 * @param {{id: string, name: string, picture: string, count: number, lost?: number, recovering?: boolean, unique?: boolean, gone?: boolean}} u
 *   lost: strength it can win back, or lost in a battle; recovering: it does so now; gone: nothing is left of it; picture: markup
 * @param {string} [kind]  what its tooltip is about: "unit" or "ship"
 */
export function unitCardHtml(u, kind = "unit") {
  const now = wholeCompanies(u.count), whole = fullSize(u);
  return `<li class="unit-card${u.unique ? " is-unique" : ""}${u.gone ? " is-gone" : ""}" data-tip="${kind}:${esc(u.id)}">${u.picture}${crossHtml(u, kind)}<strong class="unit-count"><span class="sr-only">${esc(u.name)} </span>${
    whole > now ? `×${fmtSupply(u.count)}/${whole}` : countText(u.count)}</strong><span class="unit-name" aria-hidden="true">${esc(u.name)}</span><span class="meter strength"><span style="width:${((u.count / whole) * 100).toFixed(0)}%"></span></span></li>`;
}

/** How many cards stand for these: all companies at full size, if known. */
const fullSize = (u) => Math.max(wholeCompanies(u.count), wholeCompanies(u.count + (u.lost ?? 0)));

/** One of several equal companies. @param {Parameters<typeof unitCardHtml>[0]} u @param {string} kind */
function singleCardHtml(u, kind) {
  const share = Math.round((u.count / fullSize(u)) * 100);
  return `<li class="unit-card is-single${u.unique ? " is-unique" : ""}" data-tip="${kind}:${esc(u.id)}">${u.picture}${crossHtml(u, kind)}${share < 100 ? `<strong class="unit-count">${share}%</strong>` : ""}<span class="unit-name">${esc(u.name)}</span><span class="meter strength"><span style="width:${share}%"></span></span></li>`;
}

/** The commander's card: who leads the army, and how well. @param {{name: string, role: string, martial: number}} c @param {{color: string, change: boolean}} o  change: he can be replaced from here */
function commanderCardHtml(c, { color, change }) {
  return `<li class="unit-card is-single is-commander" style="--realm:${esc(color)}">${portraitHtml(c.role === "ruler" ? "ruler" : "commander")}<strong class="unit-count">${icon("swords")}<span class="sr-only">Martial </span>${c.martial}</strong><span class="unit-name">${esc(c.name)}</span>${
    change ? `<button type="button" class="card-cover" data-command="commander" aria-label="${esc(c.name)} leads this army. Change the commander"></button>` : ""}</li>`;
}

/**
 * The roster: the commander, if there is one, and a card for every company or ship.
 * @param {Parameters<typeof unitCardHtml>[0][]} units
 * @param {{kind?: string, name?: string, leader?: any, color?: string, change?: boolean}} [o]
 */
export const rosterHtml = (units, { kind = "unit", name = "Companies", leader = null, color = "", change = false } = {}) => `<ul class="plain unit-cards roster" aria-label="${esc(name)}">${
  leader ? commanderCardHtml(leader, { color, change }) : ""}${units.map((u) => singleCardHtml(u, kind).repeat(fullSize(u))).join("")}</ul>`;

/** A row of cards, one for each kind. @param {Parameters<typeof unitCardHtml>[0][]} units */
export const unitCardsHtml = (units, kind = "unit", name = "Companies") => `<ul class="plain unit-cards" aria-label="${esc(name)}">${units.map((u) => unitCardHtml(u, kind)).join("")}</ul>`;
