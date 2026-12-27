// Which provinces have levies raised, and what that costs them (M6, GDD §12, D-115). While any
// company from a province is mustering or serving, the province makes less gold and grain (twice as
// much less in Autumn, the harvest) and its morale target drops: one company costs as much as all.
// Numbers: economy.json levies.whileRaised. Used by economy.js, morale.js and levies.js.

import { allArmies } from "./voyages.js";
import { companiesOf } from "./units.js";


/** Raised companies per home province: in armies, and mustering. */
export function raisedLevies(state) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const a of allArmies(state)) {
    for (const [pid, units] of Object.entries(a.homes ?? {})) out[pid] = (out[pid] ?? 0) + companiesOf(units);
  }
  for (const p of Object.values(state.provinces)) for (const j of p.muster ?? []) out[p.id] = (out[p.id] ?? 0) + companiesOf(j.units);
  return out;
}

/** Does a province have levies raised? */
export function isLevied(state, pid) {
  return (state.provinces[pid].muster ?? []).length > 0 || allArmies(state).some((a) => a.homes?.[pid]);
}

/** Every province with levies raised: isLevied for the whole map at once. */
export function leviedProvinces(state) {
  const out = new Set();
  for (const a of allArmies(state)) for (const pid in a.homes) if (a.homes[pid]) out.add(pid);
  for (const p of Object.values(state.provinces)) if (p.muster?.length) out.add(p.id);
  return out;
}

/**
 * Share of each resource a province with raised levies loses in a season (0–1).
 * @param {import("./rules.js").Rules} rules
 * @param {string} season
 * @returns {Record<string, number>}
 */
export function levyPenalty(rules, season) {
  const W = rules.data.economy.levies.whileRaised;
  const times = W.seasonMultiplier[season] ?? 1;
  return Object.fromEntries(Object.entries(W.productionPct).map(([r, pct]) => [r, Math.min(1, pct * times)]));
}
