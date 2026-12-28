// Levies (M6, GDD §12, D-114): each province's pool of levy companies, and which province every
// raised company came from. Numbers come from terrain.json (levyPool), buildings.json
// (levyPoolAdd) and economy.json (levies).
//
//   limit   = terrain base × morale% + levyPoolAdd × building level
//   raised  = companies from this province mustering or alive in its realm's armies
//   pool    = companies at home, ready to raise (province.levyPool, fractional). It grows up to
//             limit − raised. A pool above that (morale has dropped since) waits: nobody leaves.
// So a lost company frees room in the pool and is replaced slowly; one that is disbanded comes
// straight back. The pool regrows levies.regenPerDay companies per game day (× regenSeason),
// paid in manpower; when the realm can't pay for all, every province gets the same share. It
// doesn't regrow while an enemy army is in the province. Minors raise no levies.
//
// army.homes = {provinceId: {unit: companies}} says where an army's levies came from. Levies in
// no home (starting armies, and those whose province was captured) serve and are disbanded alike,
// but count as raised nowhere.

import { allArmies } from "./voyages.js";
import { MS_PER_DAY } from "./time.js";
import { provinceProductionNow } from "./economy.js";
import { seasonAt } from "./seasons.js";
import { isLevied, raisedLevies } from "./raised.js";
import { enemyArmyIn } from "./orders/construction.js";
import { armiesByProvince } from "./supply.js";
import { isMinor } from "./world.js";

const EPS = 1e-9;

/**
 * Most levy companies a province can have, at home and raised together.
 * @param {import("./rules.js").Rules} rules
 * @param {{terrain: string}} geo
 * @param {{morale: number, buildings: Record<string, number>}} prov
 */
export function levyLimit(rules, geo, prov) {
  let add = 0;
  for (const [id, level] of Object.entries(prov.buildings)) add += (rules.buildings.buildings[id]?.effects?.levyPoolAdd ?? 0) * level;
  return (rules.terrain.levyPool[geo.terrain] * Math.max(0, prov.morale)) / 100 + add;
}

/** Whole companies that can be raised now from a pool. */
export const readyLevies = (prov) => Math.floor(prov.levyPool + EPS);

/** Companies a pool regrows per game day in a season, if the manpower is there. */
export function levyRegenPerDay(rules, season) {
  const L = rules.data.economy.levies;
  return L.regenPerDay * (L.regenSeason[season] ?? 1);
}

/**
 * Where a province's levies stand, for the panel.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} pid
 */
export function levyStatus(rules, world, state, pid) {
  const prov = state.provinces[pid];
  const raised = raisedLevies(state)[pid] ?? 0;
  const limit = levyLimit(rules, world.provinces[pid], prov);
  const room = Math.max(0, limit - raised);
  const perDay = levyRegenPerDay(rules, seasonAt(rules.terrain, state.time, world.scenario.startSeason));
  const ready = readyLevies(prov);
  const paused = enemyArmyIn(state, pid, prov.owner) ? "enemy" : (state.realms[prov.owner]?.resources.manpower ?? 0) <= 0 ? "manpower" : null;
  // Days until one more whole company is ready; null if the limit doesn't allow one more.
  const nextDays = ready + 1 <= room + EPS ? (ready + 1 - prov.levyPool) / perDay : null;
  return { limit, raised, ready, room, nextDays, paused };
}

/**
 * Economy-tick system: pools regrow for manpower, up to the room morale leaves them.
 * @param {any} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null}} ctx
 */
export function levyTick(draft, { rules, world }) {
  if (!world) return;
  const raised = raisedLevies(draft);
  const step = levyRegenPerDay(rules, seasonAt(rules.terrain, draft.time, world.scenario.startSeason)) * (rules.time.economyTickMs / MS_PER_DAY);
  const price = rules.data.economy.levies.manpowerPerCompany;
  /** @type {Record<string, {prov: any, grow: number}[]>} */
  const growing = {};
  const at = armiesByProvince(draft);
  for (const pid of world.provinceIds) {
    const prov = draft.provinces[pid];
    if (isMinor(prov.owner)) continue;
    const room = Math.max(0, levyLimit(rules, world.provinces[pid], prov) - (raised[pid] ?? 0));
    if (prov.levyPool < room && !enemyArmyIn(draft, pid, prov.owner, at.get(pid) ?? [])) (growing[prov.owner] ??= []).push({ prov, grow: Math.min(step, room - prov.levyPool) });
  }
  for (const [realmId, list] of Object.entries(growing)) {
    const stock = draft.realms[realmId].resources;
    const have = stock.manpower ?? 0;
    const due = list.reduce((s, x) => s + x.grow, 0) * price;
    const share = due > have ? have / due : 1;
    for (const { prov, grow } of list) prov.levyPool += grow * share;
    stock.manpower = have - due * share;
  }
}

/**
 * What a province's raised levies cost it per game hour now, or would if some were raised: the
 * output lost at its present morale, and the change of its morale target.
 */
export function levyCost(rules, world, state, pid) {
  const without = provinceProductionNow(rules, world, state, pid, { levied: false });
  const levied = provinceProductionNow(rules, world, state, pid, { levied: true });
  const lost = {};
  for (const r of Object.keys(without)) if (without[r] - levied[r] > EPS) lost[r] = without[r] - levied[r];
  return { active: isLevied(state, pid), lost, morale: rules.data.economy.levies.whileRaised.morale };
}

/** Add companies from `pid` to an army's homes. */
export function addHome(army, pid, unit, n) {
  if (!(n > 0)) return;
  const home = ((army.homes ??= {})[pid] ??= {});
  home[unit] = (home[unit] ?? 0) + n;
}

/** Everyone of `from` joins `into`: their homes come along. */
export function mergeHomes(into, from) {
  for (const [pid, units] of Object.entries(from.homes ?? {})) for (const [u, n] of Object.entries(units)) addHome(into, pid, u, n);
}

function dropEmpty(army) {
  for (const [pid, units] of Object.entries(army.homes)) {
    for (const [u, n] of Object.entries(units)) if (n <= EPS) delete units[u];
    if (!Object.keys(units).length) delete army.homes[pid];
  }
}

/**
 * `n` companies of `unit` leave `from` for `into`: one home after the other (by province id), so
 * a province's levies stay together; levies without a home go last.
 */
export function moveHomes(from, into, unit, n) {
  let left = n;
  for (const pid of Object.keys(from.homes ?? {}).sort()) {
    const take = Math.min(left, from.homes[pid][unit] ?? 0);
    if (take <= 0) continue;
    from.homes[pid][unit] -= take;
    addHome(into, pid, unit, take);
    left -= take;
  }
  if (from.homes) dropEmpty(from);
}

/** An army keeps this share of a unit type (0 = none left): losses fall on every home alike. */
export function scaleHomes(army, unit, ratio) {
  if (!army.homes) return;
  for (const units of Object.values(army.homes)) if (units[unit]) units[unit] *= ratio;
  dropEmpty(army);
}

/** A province changes hands: its former owner's levies from there have no home any more. */
export function forgetHome(state, pid) {
  for (const a of allArmies(state)) if (a.homes?.[pid]) delete a.homes[pid];
}

/** The levy companies of an army, as unit counts. */
export function leviesIn(rules, army) {
  return Object.fromEntries(Object.entries(army.units).filter(([u, n]) => n > 0 && rules.units[u]?.kind === "levy"));
}
