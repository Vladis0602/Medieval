// Building rules (M4, GDD §7): slots, terrain placement, cost and build time per level, and the
// winter-aware finish time of a construction. Every number comes from buildings.json and
// terrain.json. The Python mirrors are tools/maplib.py `slots`, `placement_ok`, `level_cost` and
// `level_hours` (tests/engine/buildings.test.js compares them).

import { baseProduction } from "./economy.js";
import { seasonInfo } from "./seasons.js";
import { MS_PER_HOUR } from "./time.js";

/**
 * True if a building uses no slot (buildings.json slots.exempt lists ids or categories).
 * @param {any} buildingsData  buildings.json
 * @param {string} bid
 */
export function slotExempt(buildingsData, bid) {
  const ex = buildingsData.slots.exempt;
  return ex.includes(bid) || ex.includes(buildingsData.buildings[bid]?.category);
}

/**
 * Building slots of a province: terrain base + feature bonuses (+ capital bonus).
 * @param {any} buildingsData
 * @param {{terrain: string, features?: string[]}} prov
 * @param {boolean} isCapital
 * @returns {number}
 */
export function provinceSlots(buildingsData, prov, isCapital) {
  const sl = buildingsData.slots;
  let n = sl.base[prov.terrain] ?? 0;
  for (const f of prov.features ?? []) n += sl.bonus[f] ?? 0;
  return n + (isCapital ? sl.bonus.capital ?? 0 : 0);
}

/**
 * Terrain placement: an extraction building needs terrain at least average for its resource, or
 * that resource as the province's main one; some buildings need a feature (Port: coastal).
 * @param {any} buildingsData
 * @param {any} terrain  terrain.json
 * @param {string} bid
 * @param {{terrain: string, resource: string, features?: string[]}} prov
 * @returns {boolean}
 */
export function placementOk(buildingsData, terrain, bid, prov) {
  const pl = buildingsData.buildings[bid].placement ?? {};
  const r = pl.extraction;
  if (r && !(terrain.production.multiplier[prov.terrain][r] >= 1 || prov.resource === r)) return false;
  if (pl.requiresFeature && !(prov.features ?? []).includes(pl.requiresFeature)) return false;
  return true;
}

/**
 * Cost of one level: base cost × costGrowth^(level−1) × terrain construction multiplier, rounded.
 * @param {any} buildingsData
 * @param {any} terrain
 * @param {string} bid
 * @param {number} level  the level being built (1 = first)
 * @param {{terrain: string}} prov
 * @returns {Record<string, number>}
 */
export function levelCost(buildingsData, terrain, bid, level, prov) {
  const g = buildingsData.growth.costGrowth ** (level - 1);
  const tm = terrain.construction[prov.terrain];
  /** @type {Record<string, number>} */
  const cost = {};
  for (const [r, v] of Object.entries(buildingsData.buildings[bid].cost)) cost[r] = roundHalfEven(v * g * tm);
  return cost;
}

/** Is this level one the province lost to raiders or a pillage, so that it only needs repair (D-181)? */
export const isRepair = (prov, bid, level) => level <= (prov.ruins?.[bid] ?? 0);

/** A province lost levels of a building that can be repaired: note how high it stood. */
export function noteRuin(prov, bid, level) {
  prov.ruins[bid] = Math.max(prov.ruins[bid] ?? 0, level);
}

/** What a level costs in this province now: levelCost, less for a repair. @param {any} prov  the province's state */
export function workCost(rules, geo, prov, bid, level) {
  const cost = levelCost(rules.buildings, rules.terrain, bid, level, geo);
  if (!isRepair(prov, bid, level)) return cost;
  return Object.fromEntries(Object.entries(cost).map(([r, v]) => [r, roundHalfEven(v * rules.buildings.construction.repair.costPct)]));
}

/** How many hours it takes: levelHours, less for a repair. */
export function workHours(rules, geo, prov, bid, level) {
  return levelHours(rules.buildings, rules.terrain, bid, level, geo) * (isRepair(prov, bid, level) ? rules.buildings.construction.repair.timePct : 1);
}

/** Round to the nearest integer, ties to even, like Python's round() (maplib.level_cost). */
export function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/**
 * Build time of one level outside winter, in game hours: buildHours × timeGrowth^(level−1) ×
 * terrain construction multiplier (not rounded).
 * @param {any} buildingsData
 * @param {any} terrain
 * @param {string} bid
 * @param {number} level
 * @param {{terrain: string}} prov
 */
export function levelHours(buildingsData, terrain, bid, level, prov) {
  const b = buildingsData.buildings[bid];
  return b.buildHours * buildingsData.growth.timeGrowth ** (level - 1) * terrain.construction[prov.terrain];
}

/**
 * How much longer work takes in winter in a climate zone: base, scaled by the zone's winter
 * severity (continental ×1.5, northern ×1.75, mediterranean ×1.25).
 * @param {any} buildingsData
 * @param {any} terrain
 * @param {string} climate
 */
export function winterTimeMultiplier(buildingsData, terrain, climate) {
  const w = buildingsData.construction.winterTimeMultiplier;
  if (!w.scaleWithWinterSeverity) return w.base;
  return 1 + (w.base - 1) * terrain.climate.effects[climate].winterSeverity;
}

/**
 * When work started at `start` finishes: `workHours` of work at the normal pace, slower during
 * the winter part (seasons are known in advance, so the finish is exact across season changes).
 * @param {any} terrain
 * @param {number} start        game ms
 * @param {number} workHours    hours of work outside winter
 * @param {number} winterMult   winter time multiplier for the province
 * @param {string} [startSeason]  the scenario's first season
 * @returns {number} game ms (integer, > start when workHours > 0)
 */
export function finishTime(terrain, start, workHours, winterMult, startSeason) {
  let t = start;
  let left = workHours * MS_PER_HOUR; // work still to do, in ms at the normal pace
  for (;;) {
    const { season, endsAt: end } = seasonInfo(terrain, t, startSeason);
    const rate = season === "winter" ? 1 / winterMult : 1;
    const capacity = (end - t) * rate;
    if (left <= capacity) return Math.ceil(t + left / rate);
    left -= capacity;
    t = end;
  }
}

/**
 * Hours for one level of an economy building to repay its cost in resource value
 * (economy.json resourceValue): cost value ÷ the value of the extra output per hour, from the
 * province's base output at `morale` (no season). Null for buildings with no production bonus;
 * Infinity if they add nothing here. Mirrors maplib.payback_hours (at morale 100).
 * @param {import("./rules.js").Rules} rules
 * @param {{terrain: string, resource: string, features?: string[]}} prov
 * @param {string} bid
 * @param {number} level
 * @param {number} [morale]  0–100, default 100
 * @returns {number|null}
 */
export function paybackHours(rules, prov, bid, level, morale = 100) {
  const eff = rules.buildings.buildings[bid].effects?.productionPct ?? {};
  if (!Object.keys(eff).length) return null;
  const value = rules.data.economy.resourceValue;
  const base = baseProduction(rules.terrain, prov);
  let gain = 0;
  for (const [r, pct] of Object.entries(eff)) gain += base[r] * pct * value[r] * (morale / 100);
  let cost = 0;
  for (const [r, v] of Object.entries(levelCost(rules.buildings, rules.terrain, bid, level, prov))) cost += v * (value[r] ?? 0);
  return gain > 0 ? cost / gain : Infinity;
}
