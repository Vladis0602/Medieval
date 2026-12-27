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

/** What the whole map gives per province, worked out once per world (D-243). @type {WeakMap<object, {rules: any, average: any}>} */
const AVERAGES = new WeakMap();

function mapAverage(rules, world) {
  const known = AVERAGES.get(world);
  if (known?.rules === rules) return known.average;
  const average = perProvince(rules, world, () => true);
  AVERAGES.set(world, { rules, average });
  return average;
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
  const average = mapAverage(rules, world);
  const own = perProvince(rules, world, (pid) => state.provinces[pid].owner === realmId);
  if (!own) return null;
  const relative = Object.fromEntries(Object.keys(own).map((r) => [r, average[r] ? own[r] / average[r] : 1]));
  const where = (test) => Object.keys(relative).filter((r) => test(relative[r]));
  return { relative, deficits: where((x) => x < deficitBelow), surpluses: where((x) => x > surplusAbove) };
}

/**
 * What the land itself means for a realm's wars (M11, D-152): for the provinces it holds now, and
 * as public as they are.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a player's view
 * @param {string} realmId
 * @returns {{fit: Record<string, number>, favours: string[], hinders: string[], terrain: Record<string, number>,
 *   climate: Record<string, number>, chokepoints: {pid: string, to: string, link: string, owner: string}[]}|null}
 *   fit: how well each unit class fights at home, averaged over the own provinces (maplib home_terrain_fit);
 *   favours, hinders: the classes above and below 1, the furthest from it first; terrain, climate: number of
 *   provinces; chokepoints: own provinces whose pass or strait leads to someone else's. Null without land.
 */
export function landProfile(rules, world, state, realmId) {
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).map((pid) => world.provinces[pid]);
  if (!own.length) return null;
  const count = (key) => own.reduce((n, p) => ({ ...n, [p[key]]: (n[p[key]] ?? 0) + 1 }), {});
  const { notes, ...combat } = rules.terrain.combat;
  const fit = Object.fromEntries(Object.entries(combat).map(([cls, on]) => [cls, own.reduce((s, p) => s + on[p.terrain], 0) / own.length]));
  const classes = Object.keys(fit).sort((a, b) => fit[b] - fit[a] || (a < b ? -1 : 1));
  return {
    fit,
    favours: classes.filter((c) => fit[c] > 1 + 1e-9),
    hinders: classes.filter((c) => fit[c] < 1 - 1e-9).reverse(),
    terrain: count("terrain"),
    climate: count("climate"),
    chokepoints: own.flatMap((p) => p.neighbors.filter((n) => n.link !== "land" && state.provinces[n.id].owner !== realmId)
      .map((n) => ({ pid: p.id, to: n.id, link: n.link, owner: state.provinces[n.id].owner }))),
  };
}
