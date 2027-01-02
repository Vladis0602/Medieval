// Province production (GDD §5a, §6). Every number comes from engine/data: terrain.json (base output,
// features, seasons, climate) and buildings.json (production bonuses, Granary). Mirrors
// tools/maplib.py (production, season_factors, production_now); tests compare the two.
//
// Production per game hour = base × (1 + building bonus) × morale% × season factor × (1 − levy penalty) × taxes (gold only)
//   base:           terrain × main resource × features, derived, never stored (maplib.production)
//   building bonus: sum of productionPct × level over the province's buildings
//   morale%:        province morale / 100
//   season factor:  terrain.json seasons.production; a penalty (< 1) is scaled by the climate's
//                   severity for that season, and a Granary shrinks the winter grain penalty;
//                   grain is also multiplied by the climate's growingSeason
//   levy penalty:   gold and grain only, while the province has levies raised (engine/raised.js)

import { taxGold } from "./taxes.js";
import { greatWorkEffect } from "./greatWorks.js";
import { coastPlunder } from "./seaRaids.js";
import { harbourDues } from "./trade.js";
import { MS_PER_HOUR } from "./time.js";
import { isMinor } from "./world.js";
import { seasonAt } from "./seasons.js";
import { isLevied, levyPenalty, raisedLevies } from "./raised.js";

/** The resources a province produces, in a fixed order. */
export const RESOURCES = Object.freeze(["gold", "grain", "timber", "iron", "horses", "manpower"]);

/** What raiding fleets carry off from a coast (engine/seaRaids.js, D-206). */
export const PLUNDERED = Object.freeze(RESOURCES.filter((r) => r !== "manpower"));

/** Land never changes: what a world's province gives is worked out once (D-243). @type {WeakMap<object, {terrain: any, out: Record<string, number>}>} */
const BASE = new WeakMap();

/**
 * Base production per game hour, before buildings, morale and season (maplib.production, unrounded).
 * For reading only: a province of a world gives the same object every time.
 * @param {any} terrain  terrain.json
 * @param {{terrain: string, resource: string, features?: string[]}} prov
 * @returns {Record<string, number>}
 */
export function baseProduction(terrain, prov) {
  const known = BASE.get(prov);
  if (known?.terrain === terrain) return known.out;
  const out = landProduction(terrain, prov);
  if (Object.isFrozen(prov)) BASE.set(prov, { terrain, out: Object.freeze(out) });
  return out;
}

function landProduction(terrain, prov) {
  const pr = terrain.production;
  const mult = pr.multiplier[prov.terrain];
  const out = Object.fromEntries(RESOURCES.map((r) => [r, pr.base[r] * mult[r]]));
  out[prov.resource] += pr.mainBonus[prov.resource];
  const f = terrain.features;
  const has = (x) => (prov.features ?? []).includes(x);
  if (has("river")) { out.grain *= f.river.grainMultiplier; out.gold += f.river.goldAdd; }
  if (has("coastal")) { out.gold += f.coastal.goldAdd; out.grain += f.coastal.grainAdd; }
  if (has("rich")) out.gold += f.rich.goldAdd;
  return out;
}

/** How hard a season hits a climate zone (maplib.severity). */
export function severity(terrain, climate, season) {
  const eff = terrain.climate.effects[climate];
  return season === "winter" ? eff.winterSeverity : season === "spring" ? eff.springSeverity : 1;
}

/** A penalty (multiplier < 1) scaled by severity; a bonus is unchanged (maplib.scaled). */
export function scaledPenalty(mult, sev) {
  return mult >= 1 ? mult : Math.max(0.1, 1 - (1 - mult) * sev);
}

/**
 * Season factor per resource for a province: the seasonal multiplier scaled by its climate, the
 * Granary's cut of the winter grain penalty, and the climate's growingSeason on grain.
 * @param {any} terrain    terrain.json
 * @param {any} buildingsData  buildings.json
 * @param {{climate: string}} prov
 * @param {string} season
 * @param {Record<string, number>} [buildings]  building id → level
 * @returns {Record<string, number>}
 */
export function seasonFactors(terrain, buildingsData, prov, season, buildings = {}) {
  const table = terrain.seasons.production[season] ?? {};
  const sev = severity(terrain, prov.climate, season);
  const out = {};
  for (const r of RESOURCES) {
    const m = table[r];
    if (m === undefined || typeof m !== "number") { out[r] = 1; continue; }
    let f = scaledPenalty(m, sev);
    if (r === "grain" && season === "winter" && f < 1) f = 1 - (1 - f) * granaryKeep(buildingsData, buildings);
    out[r] = f;
  }
  out.grain *= terrain.climate.effects[prov.climate].growingSeason;
  return out;
}

/** Share of the winter grain penalty left after the province's Granary levels. */
function granaryKeep(buildingsData, buildings) {
  let cut = 0;
  for (const [id, level] of Object.entries(buildings)) {
    cut += (buildingsData.buildings[id]?.effects?.winterGrainPenaltyReductionPct ?? 0) * level;
  }
  return Math.max(0, 1 - cut);
}

/**
 * Production bonus per resource from a province's buildings: productionPct × level, summed.
 * @param {any} buildingsData  buildings.json
 * @param {Record<string, number>} buildings  building id → level
 * @returns {Record<string, number>}
 */
export function buildingBonus(buildingsData, buildings = {}) {
  const out = {};
  for (const r of RESOURCES) out[r] = 0;
  for (const [id, level] of Object.entries(buildings)) {
    const pct = buildingsData.buildings[id]?.effects?.productionPct ?? {};
    for (const [r, v] of Object.entries(pct)) if (r in out) out[r] += v * level;
  }
  return out;
}

/**
 * Output factor of a province from its production penalties still running (capture, pillage,
 * raze, raid): the product of (1 − pct).
 * @param {any} prov  province state
 * @param {number} time
 * @param {string|null} [except]  leave out penalties from this source (raid loot, D-099)
 */
export function outputFactor(prov, time, except = null) {
  let f = 1;
  for (const p of prov.penalties ?? []) if (p.until > time && p.source !== except) f *= 1 - p.pct;
  return f;
}

/** Is a penalty from `source` (e.g. "raid") still running in a province? */
export function penaltyActive(prov, source, time) {
  return (prov.penalties ?? []).some((p) => p.source === source && p.until > time);
}

/**
 * Production per game hour of one province now.
 * @param {import("./rules.js").Rules} rules
 * @param {{terrain: string, resource: string, features?: string[], climate: string}} prov  static (world)
 * @param {object} now
 * @param {string} now.season
 * @param {Record<string, number>} [now.buildings]
 * @param {number} now.morale        0–100
 * @param {boolean} [now.levied]     levies of the province are raised (D-115)
 * @param {number} [now.taxes]       multiplier on gold from the realm's taxes (engine/taxes.js, D-176)
 * @param {number} [now.outputFactor] running capture/pillage/raze penalties (outputFactor below; D-098)
 * @returns {Record<string, number>}
 */
export function provinceProduction(rules, prov, { season, buildings = {}, morale, levied = false, outputFactor = 1, taxes = 1 }) {
  const base = baseProduction(rules.terrain, prov);
  const bonus = buildingBonus(rules.buildings, buildings);
  const seasonal = seasonFactors(rules.terrain, rules.buildings, prov, season, buildings);
  const scale = (Math.max(0, morale) / 100) * outputFactor;
  const penalty = levied ? levyPenalty(rules, season) : {};
  const out = {};
  for (const r of RESOURCES) out[r] = base[r] * (1 + bonus[r]) * seasonal[r] * scale * (1 - (penalty[r] ?? 0)) * (r === "gold" ? taxes : 1);
  return out;
}

/**
 * Production per game hour of a province as it is in a state, with the dues its Port takes (D-187)
 * and without what raiding fleets carry off from its coast (D-206).
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} pid
 * @param {{levied?: boolean, except?: string|null, plundered?: boolean, dues?: boolean}} [opts]  levied: as if levies were raised or not;
 *   except: leave out penalties from this source; plundered, dues: false leaves raiders at sea or harbour dues out
 */
export function provinceProductionNow(rules, world, state, pid, { levied = isLevied(state, pid), except = null, plundered = true, dues = true } = {}) {
  const p = state.provinces[pid];
  const out = provinceProduction(rules, world.provinces[pid], {
    season: seasonAt(rules.terrain, state.time, world.scenario.startSeason),
    buildings: p.buildings, morale: p.morale, levied, outputFactor: outputFactor(p, state.time, except),
    taxes: taxGold(rules, state, p.owner) * (1 + greatWorkEffect(rules, world, state, p.owner, "goldPct")),
  });
  const lost = plundered ? coastPlunder(rules, world, state, pid).share : 0;
  if (lost) for (const r of PLUNDERED) out[r] *= 1 - lost;
  if (dues) out.gold += harbourDues(rules, world, state, pid);
  return out;
}

/**
 * Production per game hour of every province in a state, keyed by province id.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @returns {Record<string, Record<string, number>>}
 */
export function productionByProvince(rules, world, state) {
  const raised = raisedLevies(state);
  const out = {};
  for (const pid of world.provinceIds) out[pid] = provinceProductionNow(rules, world, state, pid, { levied: raised[pid] > 0 });
  return out;
}

/**
 * Income per game hour of each major realm (sum over the provinces it owns). Minors don't bank
 * production: they never build or recruit (GDD §5, D-004). In a player's view only his own realm
 * is there: he can't add up another's (D-136).
 * @returns {Record<string, Record<string, number>>}
 */
export function realmIncome(rules, world, state) {
  const out = {};
  const raised = raisedLevies(state);
  for (const pid of world.provinceIds) {
    const owner = state.provinces[pid].owner;
    if (isMinor(owner) || (state.viewer && owner !== state.viewer)) continue;
    const now = provinceProductionNow(rules, world, state, pid, { levied: raised[pid] > 0 });
    const sum = (out[owner] ??= Object.fromEntries(RESOURCES.map((r) => [r, 0])));
    for (const r of RESOURCES) sum[r] += now[r];
  }
  return out;
}

/**
 * Economy tick system: each major realm receives one tick's worth of its provinces' production.
 * The season is the one at the tick's time. Bare states (no world) are left alone.
 * @param {any} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null}} ctx
 */
export function productionTick(draft, { rules, world }) {
  if (!world) return;
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  const income = realmIncome(rules, world, draft);
  for (const realmId of Object.keys(income).sort()) {
    const stock = draft.realms[realmId].resources;
    for (const r of RESOURCES) stock[r] = (stock[r] ?? 0) + income[realmId][r] * tickHours;
  }
}
