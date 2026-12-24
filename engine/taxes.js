// Taxes of a whole realm (M12.7, GDD §6, D-176): low, normal or high. They multiply the gold its
// provinces make and move their morale targets, so high taxes pay now and cost later. A realm's level
// is state.realms[id].taxes = {level, since}. Numbers: economy.json taxes. Independents raise none.

import { MS_PER_HOUR } from "./time.js";

/** The tax level in force in a realm: its numbers, or null for independents. */
export function taxLevel(rules, state, realmId) {
  return rules.data.economy.taxes.levels[state.realms?.[realmId]?.taxes?.level] ?? null;
}

/** Multiplier on the gold a realm's provinces make. */
export const taxGold = (rules, state, realmId) => taxLevel(rules, state, realmId)?.gold ?? 1;

/** What a realm's taxes add to the morale target of its provinces. */
export const taxMorale = (rules, state, realmId) => taxLevel(rules, state, realmId)?.morale ?? 0;

/** From when on the taxes may be changed again (game ms); 0: they never were changed. */
export function taxesFreeAt(rules, state, realmId) {
  const { since } = state.realms[realmId].taxes;
  return since === null ? 0 : since + rules.data.economy.taxes.changeHours * MS_PER_HOUR;
}
