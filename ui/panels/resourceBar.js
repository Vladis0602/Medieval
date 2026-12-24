// Resource bar (M4, GDD §21, D-090): the player's realm, its stock of every resource and the net
// change per game hour (production − upkeep at the current morale and season). The net rate is
// always on screen; the tooltip (hover, focus or tap) adds the name and the breakdown.

import { wholeNumber } from "../format.js";
import { realmIncome, realmUpkeep, RESOURCES } from "../../engine/index.js";
import { esc, label } from "../html.js";
import { resourceIcon } from "../parts/icons.js";

/**
 * Stock, income, upkeep and net per hour for one realm.
 * @param {any} world
 * @param {any} rules
 * @param {any} state
 * @param {string} realmId
 * @returns {{id: string, stock: number, income: number, upkeep: number, net: number}[]}
 */
export function realmEconomy(world, rules, state, realmId) {
  const income = realmIncome(rules, world, state)[realmId] ?? {};
  const upkeep = realmUpkeep(rules, world, state)[realmId]?.total ?? {};
  const stock = state.realms[realmId]?.resources ?? {};
  return RESOURCES.map((r) => ({
    id: r, stock: stock[r] ?? 0, income: income[r] ?? 0, upkeep: upkeep[r] ?? 0, net: (income[r] ?? 0) - (upkeep[r] ?? 0),
  }));
}

const num = (n) => wholeNumber(Math.floor(n));
/** In the bar, 10,000 and more as "12.3k", so the bar keeps its width; the tooltip has the full number. */
const short = (n) => (n >= 10000 ? `${(Math.floor(n / 100) / 10).toFixed(1)}k` : num(n));
const rate = (n) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

/**
 * The bar's resource list HTML: icon, stock and net per hour. Each item opens a tooltip (hover,
 * focus or tap) with its name and breakdown.
 * @param {ReturnType<typeof realmEconomy>} econ
 * @param {{unpaid?: boolean}} [opts]
 */
export function resourceBarHtml(econ, { unpaid = false } = {}) {
  const items = econ.map((e) => `<li class="res${e.net < 0 ? " falling" : ""}" data-tip="resource:${esc(e.id)}" tabindex="0">
${resourceIcon(e.id)}<span class="sr-only">${esc(label(e.id))}</span> <span class="res-stock">${short(e.stock)}</span> <span class="res-rate">${rate(e.net)}<span class="sr-only"> per hour</span></span></li>`).join("");
  return `<ul class="res-list">${items}</ul>${unpaid ? `<span class="unpaid" role="status">Upkeep unpaid: forts decaying</span>` : ""}`;
}

/** A resource's tooltip: name, stock, and what makes up the net change. @param {{name: string, gold: number}|null} [taxes]  for gold: the realm's taxes */
export function resourceTipHtml(e, taxes = null) {
  if (!e) return "";
  const row = (name, value) => `<dt>${name}</dt><dd>${value}</dd>`;
  return `<strong>${esc(label(e.id))}</strong><dl class="tip-rows">${row("In store", num(e.stock))}${row("Produced", `${rate(e.income)}/h`)}${taxes && taxes.gold !== 1 ? row(`${esc(taxes.name)} taxes`, `× ${taxes.gold.toFixed(1)}, counted`) : ""}${row("Upkeep", e.upkeep ? `${rate(-e.upkeep)}/h` : "none")}${row("Net", `<b class="${e.net < 0 ? "bad" : "good"}">${rate(e.net)}/h</b>`)}</dl>`;
}
