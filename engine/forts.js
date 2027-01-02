// The fortification ladder (M4, GDD §7, §14, D-089): Palisade → Motte-and-Bailey → Stone Keep →
// Concentric Castle. Forts are built one level at a time through the province's construction
// queue (Build with building FORT_ID), use no slot, and cost the listed price × the terrain
// construction multiplier, with the same winter slowdown as other buildings.
//
// Every economy tick (after upkeep):
//   walls: forts repair fortifications.repairPctPerHour of their full HP per hour; a realm with
//          unpaid upkeep gets no repair and loses unpaidDecayPctPerHour instead (D-087).
//   food:  the garrison's food stock (days) refills by one day every foodRefillHoursPerDay hours,
//          up to fort foodDays × (1 + Granary fortFoodPct × level).
//   garrison: what is left of it recovers, one company per garrisonRefillHoursPerCompany hours (D-122);
//          one that is gone comes back after newGarrisonAfterHours quiet hours (D-180).
// A siege stops all three (engine/capture.js).

import { MS_PER_HOUR } from "./time.js";
import { fortHp } from "./combat.js";
import { greatWorkEffect } from "./greatWorks.js";
import { battleIn } from "./battles.js";
import { garrisonOf, newGarrisonDue, recoverGarrison } from "./garrisons.js";
import { enemyArmyIn } from "./orders/construction.js";
import { armiesByProvince } from "./supply.js";
import { isMinor } from "./world.js";
import { roundHalfEven, winterTimeMultiplier } from "./buildings.js";

/** Building id used by Build / CancelConstruction for the next fort level (slots.exempt lists it). */
export const FORT_ID = "fortifications";

/**
 * Definition of a fort level from buildings.json (null for 0 or out of range).
 * @param {any} buildingsData
 * @param {number} level
 */
export function fortLevelDef(buildingsData, level) {
  return buildingsData.fortifications.levels.find((f) => f.level === level) ?? null;
}

/** Highest fort level. @param {any} buildingsData */
export function maxFortLevel(buildingsData) {
  return buildingsData.fortifications.levels.length;
}

/**
 * Cost of building fort `level`: the listed cost × terrain construction multiplier, rounded half
 * to even (maplib.fort_level_cost).
 * @param {any} buildingsData
 * @param {any} terrain  terrain.json
 * @param {number} level
 * @param {{terrain: string}} prov
 * @returns {Record<string, number>}
 */
export function fortLevelCost(buildingsData, terrain, level, prov) {
  const tm = terrain.construction[prov.terrain];
  /** @type {Record<string, number>} */
  const cost = {};
  for (const [r, v] of Object.entries(fortLevelDef(buildingsData, level).cost)) cost[r] = roundHalfEven(v * tm);
  return cost;
}

/**
 * Build time of fort `level` outside winter, in game hours (× terrain construction multiplier).
 * @param {any} buildingsData
 * @param {any} terrain
 * @param {number} level
 * @param {{terrain: string}} prov
 */
export function fortLevelHours(buildingsData, terrain, level, prov) {
  return fortLevelDef(buildingsData, level).buildHours * terrain.construction[prov.terrain];
}

/** Winter pace for fort work, as for buildings. */
export { winterTimeMultiplier as fortWinterMultiplier };

/**
 * Full food stock in days: the fort level's foodDays × (1 + fortFoodPct × Granary level).
 * @param {any} buildingsData
 * @param {number} level
 * @param {Record<string, number>} buildings  building id → level
 */
export function foodMaxDays(buildingsData, level, buildings) {
  const days = fortLevelDef(buildingsData, level)?.foodDays ?? 0;
  let pct = 0;
  for (const [bid, lvl] of Object.entries(buildings)) pct += (buildingsData.buildings[bid]?.effects?.fortFoodPct ?? 0) * lvl;
  return days * (1 + pct);
}

/**
 * Finish a fort level: the new stone adds the HP difference (damage stays) and the food stock
 * grows by the difference too.
 * @param {import("./rules.js").Rules} rules
 * @param {any} prov   the province state (changed)
 * @param {string} terrainId
 * @param {number} level
 * @param {number} [stronger]  what Great Walls make of it (D-310)
 */
export function raiseFort(rules, prov, terrainId, level, stronger = 1) {
  const B = rules.buildings;
  prov.fortHp += (fortHp(rules, level, terrainId) - fortHp(rules, prov.fortLevel, terrainId)) * stronger;
  prov.food += foodMaxDays(B, level, prov.buildings) - foodMaxDays(B, prov.fortLevel, prov.buildings);
  prov.fortLevel = level;
}

/** How much stronger a realm's castle walls are than their stone: 1, or more with Great Walls (D-310). */
export const wallStrength = (rules, world, state, realmId) => 1 + greatWorkEffect(rules, world, state, realmId, "fortStrengthPct");

/** Full strength of the walls of a province's castle under its present owner. */
export const wallHp = (rules, world, state, pid) => fortHp(rules, state.provinces[pid].fortLevel, world.provinces[pid].terrain) * wallStrength(rules, world, state, state.provinces[pid].owner);

/**
 * Economy-tick system: wall repair or unpaid decay, and food refill (none while a hostile army
 * occupies the city, D-098).
 * @param {import("./state.js").GameState} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null}} ctx
 */
export function fortTick(draft, ctx) {
  const { rules, world } = ctx;
  if (!world) return;
  const F = rules.buildings.fortifications;
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  const at = armiesByProvince(draft);
  for (const pid of world.provinceIds) {
    const p = draft.provinces[pid];
    const here = at.get(pid) ?? [];
    const unpaid = !isMinor(p.owner) && draft.realms[p.owner]?.upkeepUnpaid;
    newGarrisonDue(draft, ctx, pid, !unpaid && !p.occupation && !battleIn(draft, pid) && !enemyArmyIn(draft, pid, p.owner, here), here);
    if (p.occupation) continue; // a hostile army in the city: no repair, no refill (D-098)
    const foodMax = foodMaxDays(rules.buildings, p.fortLevel, p.buildings);
    p.food = Math.min(foodMax, p.food + tickHours / F.foodRefillHoursPerDay);
    if (!unpaid) recoverGarrison(draft, { rules, world }, pid, tickHours, garrisonOf(draft, pid, p.owner, here) ? here : undefined); // one that came just now isn't in `here`
    if (p.fortLevel <= 0) continue;
    const full = wallHp(rules, world, draft, pid);
    if (unpaid) p.fortHp = Math.max(0, p.fortHp - full * (F.unpaidDecayPctPerHour / 100) * tickHours);
    else if (p.fortHp > full) p.fortHp = full; // the realm's Great Walls are lost
    else if (p.fortHp < full) p.fortHp = Math.min(full, p.fortHp + full * (F.repairPctPerHour / 100) * tickHours);
  }
}
