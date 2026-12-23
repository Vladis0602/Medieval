// What each realm has plenty of and what it lacks (M10, GDD §18a, D-145): the base production of
// its land per province against the map's average. Owners and land are common knowledge, so a
// player's view will do. The same numbers as realm_profiles in tools/maplib.py, but for the
// provinces a realm holds now. Used by the diplomacy and trade screens, and by the bots (M11).

import { baseProduction } from "./economy.js";

/** The limits of the scenario (diplomacy.asymmetry), the same defaults as tools/maplib.py. */
const DEFAULTS = { deficitBelow: 0.75, surplusAbove: 1.3 };

/** @param {(pid: string) => boolean} counts */
function perProvince(rules, world, counts) {
  const { resources } = rules.data.economy.trade;
  const sum = Object.fromEntries(resources.map((r) => [r, 0]));
  let n = 0;
  for (const pid of world.provinceIds) {
    if (!counts(pid)) continue;
    n += 1;
    const out = baseProduction(rules.terrain, world.provinces[pid]);
    for (const r of resources) sum[r] += out[r];
  }
  return n ? Object.fromEntries(resources.map((r) => [r, sum[r] / n])) : null;
}

/**
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a player's view
 * @param {string} realmId
 * @returns {{relative: Record<string, number>, deficits: string[], surpluses: string[]}|null}
 *   relative: 1 is the map's average; null for a realm without land
 */
export function realmProfile(rules, world, state, realmId) {
  const { deficitBelow, surplusAbove } = { ...DEFAULTS, ...world.scenario.diplomacy?.asymmetry };
  const average = perProvince(rules, world, () => true);
  const own = perProvince(rules, world, (pid) => state.provinces[pid].owner === realmId);
  if (!own) return null;
  const relative = Object.fromEntries(Object.keys(own).map((r) => [r, average[r] ? own[r] / average[r] : 1]));
  const where = (test) => Object.keys(relative).filter((r) => test(relative[r]));
  return { relative, deficits: where((x) => x < deficitBelow), surpluses: where((x) => x > surplusAbove) };
}
