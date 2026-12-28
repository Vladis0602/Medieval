// A price as icons and numbers, the same everywhere (M5.5). What the realm can't afford is marked
// in red; the resource's name stays there for screen readers.

import { rounded } from "../format.js";
import { esc, label } from "../html.js";
import { resourceIcon } from "./icons.js";


/**
 * @param {Record<string, number>} cost
 * @param {Record<string, number>} [have]  the realm's stock; without it nothing is marked
 */
export function costHtml(cost, have) {
  const items = Object.entries(cost).map(([r, v]) => {
    const short = have !== undefined && (have[r] ?? 0) < v;
    return `<span class="cost-item${short ? " short" : ""}">${resourceIcon(r)}${rounded(v)}<span class="sr-only"> ${esc(label(r))}${short ? " (not enough)" : ""}</span></span>`;
  }).join(" ");
  return `<span class="cost">${items}</span>`;
}

/** Upkeep per hour, as icons and numbers with one decimal. @param {Record<string, number>} upkeep */
export const upkeepText = (upkeep) => Object.entries(upkeep).filter(([, v]) => v > 0).map(([r, v]) => `${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${v.toFixed(1)}`).join(" ");

/** What is missing to pay a cost: "Need 40 more gold, 5 more iron". */
export const shortText = (cost, resources) => `Need ${Object.keys(cost).filter((r) => (resources[r] ?? 0) < cost[r]).map((r) => `${Math.ceil(cost[r] - (resources[r] ?? 0))} more ${r}`).join(", ")}`;
