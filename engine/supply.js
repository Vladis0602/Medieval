// Supply and attrition (M6, GDD §5a, §13, D-117). Pure reads of the state; the losses are applied by
// supplyTick in engine/orders/supply.js. Numbers: terrain.json supply, seasons.supply,
// seasons.attrition and climate; buildings.json supplyAdd. Mirrored in tools/maplib.py.
//
//   limit   = (terrain base + river + buildings) × season × (1 at home, hostileMultiplier elsewhere)
//   used    = companies of all field armies a realm has in the province; cavalry counts less when
//             it can graze and more in winter
//   loss    = weather (terrain × season × climate, outside own land only)
//             + overLimitAttrition for each company over the limit (at home too), % HP per game hour
// Garrisons live off their fort's food: they use no supply and lose nothing here. An army on a road
// is in the province on its side of the border.

import { severity, scaledPenalty } from "./economy.js";
import { legFraction, pointSide } from "./roads.js";

/**
 * How many companies a province feeds per realm.
 * @param {import("./rules.js").Rules} rules
 * @param {{terrain: string, climate: string, features?: string[]}} geo
 * @param {string} season
 * @param {Record<string, number>} buildings  building id → level
 * @param {boolean} own  the armies' realm owns the province
 */
export function supplyLimit(rules, geo, season, buildings, own) {
  const T = rules.terrain;
  let base = T.supply.base[geo.terrain] + (geo.features?.includes("river") ? T.supply.riverAdd : 0);
  for (const [id, level] of Object.entries(buildings)) base += (rules.buildings.buildings[id]?.effects?.supplyAdd ?? 0) * level;
  return base * scaledPenalty(T.seasons.supply[season], severity(T, geo.climate, season)) * (own ? 1 : T.supply.hostileMultiplier);
}

/** Supply slots one company uses. */
export function supplyWeight(T, unit, terrain, season) {
  const w = T.supply.cavalryWeight;
  if (!unit.tags.includes(w.tag)) return 1;
  if (w.grazing.terrains.includes(terrain) && w.grazing.seasons.includes(season)) return w.grazing.weight;
  return (season === "winter" ? w.winter : w.default).weight;
}

/** Supply slots a set of companies uses (damaged ones by what is left of them). */
export function supplyUse(rules, units, terrain, season) {
  let sum = 0;
  for (const [id, n] of Object.entries(units)) if (rules.units[id]) sum += n * supplyWeight(rules.terrain, rules.units[id], terrain, season);
  return sum;
}

/**
 * % HP per game hour a unit class loses to weather outside its own territory (maplib.attrition);
 * 0 at home.
 */
export function weatherAttrition(T, geo, season, unitClass, ownTerritory) {
  if (ownTerritory) return 0;
  let a = T.seasons.attrition[geo.terrain][season] * severity(T, geo.climate, season);
  if (season === "summer" && T.climate.summerHeatClasses.includes(unitClass)) a += T.climate.effects[geo.climate].summerHeat;
  return a;
}

/** The province an army is in now: on a road, the one on its side of the border. */
export function armyProvince(army, time) {
  const leg = army.move?.leg;
  return leg ? pointSide({ a: leg.a, b: leg.b, f: legFraction(leg, time) }) : army.location;
}

/**
 * What an army loses per game hour in a province in a season.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {any} army
 * @param {string} pid
 * @param {string} season
 * @param {number} [used]  supply its realm uses there; default: this army plus its realm's others there now
 * @returns {{limit: number, used: number, over: number, overPct: number, byUnit: Record<string, number>, pctPerHour: number}}
 *   byUnit: % per hour per unit type; pctPerHour: the average over the army's companies
 */
export function armyLosses(rules, world, state, army, pid, season, used) {
  const geo = world.provinces[pid];
  const own = state.provinces[pid].owner === army.owner;
  const limit = supplyLimit(rules, geo, season, state.provinces[pid].buildings, own);
  if (used === undefined) {
    used = supplyUse(rules, army.units, geo.terrain, season);
    for (const a of Object.values(state.armies)) {
      if (a.id !== army.id && a.owner === army.owner && a.role === "field" && armyProvince(a, state.time) === pid) used += supplyUse(rules, a.units, geo.terrain, season);
    }
  }
  const over = Math.max(0, used - limit);
  const overPct = over * rules.terrain.supply.overLimitAttrition.perUnitOverPerHour;
  const byUnit = {};
  let sum = 0;
  let companies = 0;
  for (const [id, n] of Object.entries(army.units)) {
    const u = rules.units[id];
    if (!u || n <= 0) continue;
    byUnit[id] = overPct + weatherAttrition(rules.terrain, geo, season, u.terrainClass, own) * (u.attritionMultiplier?.[geo.terrain] ?? 1);
    sum += byUnit[id] * n;
    companies += n;
  }
  return { limit, used, over, overPct, byUnit, pctPerHour: companies ? sum / companies : 0 };
}
