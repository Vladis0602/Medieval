// Guards in conquered land (GDD §6, D-289): while people taken by force are close to a revolt, some companies stay in
// the city, as many as it takes to rule a revolt out. A big army leaves them there and goes on; a small one waits
// until the province has calmed down. Used by general.js.

import { companyPlaces } from "../engine/armySize.js";
import { moraleTarget } from "../engine/morale.js";

/** Would a conquered province of ours come close to a revolt with nobody there? */
function uneasy({ rules, world, state, realmId }, pid) {
  const p = state.provinces[pid];
  if (p.owner !== realmId || !p.conquest || p.occupation || state.realms[realmId].capital === pid) return false;
  const { belowMorale } = rules.data.economy.morale.revolt;
  if (p.morale < belowMorale) return true;
  const { parts } = moraleTarget(rules, world, state, pid);
  return Object.values(parts).reduce((s, x) => s + x, 0) - parts.army < belowMorale;
}

/** Whole companies worth least, `n` of them; null if there aren't that many. */
function cheapest(rules, army, n) {
  const units = {};
  let left = n;
  for (const u of Object.keys(army.units).sort((a, b) => rules.units[a].value - rules.units[b].value || (a < b ? -1 : 1))) {
    const k = Math.min(left, Math.floor(army.units[u]));
    if (k > 0) { units[u] = k; left -= k; }
  }
  return left ? null : units;
}

/**
 * @param {import("./index.js").Bot} bot
 * @param {any[]} armies  the realm's armies
 * @returns {{army: any, pid: string, units: Record<string, number>|null}[]}  who keeps guard; units: only these, the rest may go
 */
export function guards(bot, armies) {
  const { rules, world, state } = bot;
  const { guardCompanies } = rules.data.economy.morale.revolt;
  const { minCompanies } = rules.data.bots.global.general;
  const out = [];
  for (const pid of world.provinceIds) {
    if (!uneasy(bot, pid)) continue;
    const here = armies.filter((a) => a.location === pid && !a.move && !a.road && !a.wait).sort((a, b) => companyPlaces(a) - companyPlaces(b) || (a.id < b.id ? -1 : 1));
    const enough = here.find((a) => companyPlaces(a) >= guardCompanies);
    if (!enough) out.push(...here.map((army) => ({ army, pid, units: null })));
    else out.push({ army: enough, pid, units: companyPlaces(enough) >= guardCompanies + minCompanies ? cheapest(rules, enough, guardCompanies) : null });
  }
  return out;
}
