// What a choice brings once morale has settled (D-317): a building's gain and what each tax level is
// worth in the end. Morale multiplies all that a province makes, so a Church or low taxes earn too, and high taxes
// cost more than they seem to. "Settled" is the morale target as things stand now. Pure reads for the
// UI; the plain payback of a building's own output stays in engine/buildings.js.

import { RESOURCES, baseProduction, buildingBonus, provinceProductionNow } from "./economy.js";
import { moraleTarget } from "./morale.js";
import { buildingUpkeep } from "./upkeep.js";
import { taxGold } from "./taxes.js";
import { greatWorkEffect } from "./greatWorks.js";

const valueOf = (rules, goods) => Object.entries(goods).reduce((s, [r, v]) => s + v * (rules.data.economy.resourceValue[r] ?? 0), 0);

/** A province's morale target if it had these buildings. */
function settledMorale(rules, world, state, pid, buildings) {
  const provinces = { ...state.provinces, [pid]: { ...state.provinces[pid], buildings } };
  return moraleTarget(rules, world, { ...state, provinces }, pid).target;
}

/**
 * What one more level of a building brings per game hour, in value: goods and the morale it adds,
 * less its upkeep, without the season (like paybackHours). Null if it earns nothing by itself (Granary, barracks), if
 * its worth lies elsewhere (a Port's trade), or if it only adds morale where there is no room for more.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} pid
 * @param {string} bid
 * @param {number} level  the level it would reach
 * @returns {number|null}
 */
export function buildingGain(rules, world, state, pid, bid, level) {
  const { effects } = rules.buildings.buildings[bid];
  if (effects.goldPerLane || !(effects.productionPct || effects.moraleAdd)) return null;
  const geo = world.provinces[pid];
  const base = baseProduction(rules.terrain, geo);
  const { owner } = state.provinces[pid];
  const goldShare = taxGold(rules, state, owner) * (1 + greatWorkEffect(rules, world, state, owner, "goldPct"));
  const at = (l) => {
    const buildings = { ...state.provinces[pid].buildings, [bid]: l };
    const morale = settledMorale(rules, world, state, pid, buildings) / 100;
    const bonus = buildingBonus(rules.buildings, buildings);
    const goods = Object.fromEntries(RESOURCES.map((r) => [r, base[r] * (1 + bonus[r]) * morale * (r === "gold" ? goldShare : 1)]));
    return valueOf(rules, goods) - valueOf(rules, l ? buildingUpkeep(rules.buildings, bid, l) : {});
  };
  const gain = at(level) - at(level - 1);
  return gain > 1e-9 || effects.productionPct ? gain : null;
}

/**
 * What a realm's provinces make per game hour at a tax level, once morale has settled.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} realmId
 * @param {string} level  a level of economy.json taxes
 * @returns {{gold: number, others: number}}  gold, and the value of everything else
 */
export function settledIncome(rules, world, state, realmId, level) {
  const taxed = { ...state, realms: { ...state.realms, [realmId]: { ...state.realms[realmId], taxes: { ...state.realms[realmId].taxes, level } } } };
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const provinces = { ...state.provinces };
  for (const pid of mine) provinces[pid] = { ...provinces[pid], morale: moraleTarget(rules, world, taxed, pid).target };
  const settled = { ...taxed, provinces };
  let gold = 0, all = 0;
  for (const pid of mine) {
    const made = provinceProductionNow(rules, world, settled, pid);
    gold += made.gold;
    all += valueOf(rules, made);
  }
  return { gold, others: all - gold * (rules.data.economy.resourceValue.gold ?? 0) };
}
