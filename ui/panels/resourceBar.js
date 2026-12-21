// Resource bar (M4, GDD §21, D-090): the player's realm, its stock of every resource and the net
// change per game hour (production − upkeep at the current morale and season). The net rate is
// always on screen, not only in a tooltip; the title adds the breakdown for mouse users.

import { realmIncome, realmUpkeep, RESOURCES } from "../../engine/index.js";
import { esc } from "./provinceInfo.js";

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

const NAMES = { gold: "Gold", grain: "Grain", timber: "Timber", iron: "Iron", horses: "Horses", manpower: "Manpower" };
const num = (n) => Math.floor(n).toLocaleString("en-US");
const rate = (n) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

/**
 * The bar's resource list HTML.
 * @param {ReturnType<typeof realmEconomy>} econ
 * @param {{unpaid?: boolean}} [opts]
 */
export function resourceBarHtml(econ, { unpaid = false } = {}) {
  const items = econ.map((e) => `<li class="res${e.net < 0 ? " falling" : ""}" title="${esc(NAMES[e.id] ?? e.id)}: ${num(e.stock)} · +${e.income.toFixed(1)}/h produced, −${e.upkeep.toFixed(1)}/h upkeep">
<span class="res-name">${esc(NAMES[e.id] ?? e.id)}</span> <span class="res-stock">${num(e.stock)}</span> <span class="res-rate">${rate(e.net)}/h</span></li>`).join("");
  return `<ul class="res-list">${items}</ul>${unpaid ? `<span class="unpaid" role="status">Upkeep unpaid: forts decaying</span>` : ""}`;
}
