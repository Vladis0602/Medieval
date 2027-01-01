// The switch of the pack horses (D-298), in the bar of an army and of a group.

import { plural } from "../format.js";
import { esc } from "../html.js";

const pct = (x) => `${Math.round(Math.abs(1 - x) * 100)}%`;

/** What pack horses do, for a tooltip. @param {{speed: number, supplyShare: number, horsesPerCompanyPerDay: number}} p  terrain.json packHorses */
export const packHint = (p) => `Horses carry the food and tents: the army marches ${pct(p.speed)} faster and needs ${pct(p.supplyShare)} less supply from the land. Costs ${p.horsesPerCompanyPerDay} horse a day for each company, until you switch it off or have none left.`;

/** @param {{on: boolean, perDay: number, rules: any}|null} p */
export function packHtml(p) {
  if (!p) return "";
  return `<button type="button" class="switch army-switch" data-command="pack" aria-pressed="${p.on}" data-hint="${esc(`${pct(p.rules.speed)} faster, eats ${pct(p.rules.supplyShare)} less. ${packHint(p.rules)}`)}"><span>Pack horses <span class="muted">${plural(Math.ceil(p.perDay), "horse", "horses")} a day</span></span></button>`;
}
