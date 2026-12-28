// Levy orders (M6, GDD §12, D-114).
//
//   RaiseLevies {provinceId, units}: whole companies leave the province's pool and muster for the
//         unit's musterHours, then join (or form) an army in the province. A realm raises its own
//         culture's levy units; Levy Bowmen need their building there. Not while an enemy army is
//         in the province. For the whole realm, a host sends one order per province.
//   Disband {armyId}: every levy company of a field army standing in one of its realm's cities
//         goes back to its home province's pool; those without a home join the pool of the province
//         they are in, as far as its limit allows. Professionals stay. Not during a battle.

import { ownProvince, reject } from "./validate.js";
import { rosterProblem, missingBuilding } from "../recruitment.js";
import { enemyArmyIn } from "./construction.js";
import { ownArmy } from "./armies.js";
import { checkContact } from "./battles.js";
import { addHome, leviesIn, levyLimit, readyLevies, scaleHomes } from "../levies.js";
import { raisedLevies } from "../raised.js";
import { shareLost } from "../recovery.js";
import { maxCompanies, takeIn } from "../armySize.js";
import { MS_PER_HOUR } from "../time.js";
import { callOff } from "./voyages.js";

const RAISE_SCHEMA = { provinceId: { type: "id" }, units: { type: "counts" } };
const DISBAND_SCHEMA = { armyId: { type: "id" } };

const REASONS = {
  UnknownUnit: (u) => `Unknown unit "${u}"`,
  NotLevy: (u) => `${u} is not a levy: professionals are recruited`,
  WrongCulture: (u) => `${u} is another culture's unique unit`,
  ReplacedByUnique: (u) => `Your realm raises its own unique unit in place of ${u}`,
};

function validateRaise(state, order, ctx) {
  const { provinceId: pid, units } = order.payload;
  const { rules } = ctx;
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  const culture = ctx.world.realms[ctx.player.realmId]?.culture ?? null;
  let wanted = 0;
  for (const [unit, n] of Object.entries(units)) {
    const problem = rosterProblem(rules.units, unit, culture, "levy");
    if (problem) return reject(problem, REASONS[problem](unit));
    const missing = missingBuilding(rules.buildings, unit, prov.buildings);
    if (missing) {
      const needs = { name: rules.buildings.buildings[missing.building]?.name ?? missing.building, level: missing.level };
      return reject("BuildingRequired", `${rules.units[unit].name} needs ${needs.name} ${needs.level} in ${pid}`, { needs });
    }
    wanted += n;
  }
  if (enemyArmyIn(state, pid, prov.owner)) return reject("EnemyPresent", "An enemy army is in the province");
  const ready = readyLevies(prov);
  return wanted > ready ? reject("NotEnoughLevies", `Only ${ready} levy companies are ready in ${pid}, not ${wanted}`) : null;
}

const applyRaise = (draft, order, ctx) => raiseLevies(draft, ctx, order.payload.provinceId, order.payload.units);

/** Whole companies leave a province's pool and muster. */
export function raiseLevies(draft, ctx, pid, units) {
  const prov = draft.provinces[pid];
  const hours = Math.max(...Object.keys(units).map((u) => ctx.rules.units[u].musterHours));
  prov.levyPool = Math.max(0, prov.levyPool - Object.values(units).reduce((s, n) => s + n, 0));
  const job = { id: ctx.nextId("mus"), units: { ...units }, startedAt: draft.time, finishAt: draft.time + hours * MS_PER_HOUR, scheduleId: null };
  job.scheduleId = ctx.schedule(job.finishAt, "LeviesMuster", { provinceId: pid, jobId: job.id });
  prov.muster.push(job);
  ctx.emit("LeviesRaised", { realm: prov.owner, provinceId: pid, jobId: job.id, units: { ...units }, finishAt: job.finishAt });
}

/** Scheduled end of a muster: the companies join an army in the city, or form one. */
function levyMuster(draft, item, ctx) {
  const { provinceId: pid, jobId } = item.payload;
  const prov = draft.provinces[pid];
  const at = prov.muster.findIndex((j) => j.id === jobId);
  if (at < 0) return; // the province was captured
  const [job] = prov.muster.splice(at, 1);
  for (const units of inArmies(job.units, maxCompanies(ctx.rules))) {
    const army = takeIn(draft, ctx, prov.owner, pid, units);
    for (const [u, n] of Object.entries(units)) addHome(army, pid, u, n);
    ctx.emit("LeviesMustered", { realm: prov.owner, provinceId: pid, jobId, units, armyId: army.id });
    checkContact(draft, ctx, { province: pid }, army.id);
  }
}

/** Whole companies in groups of at most `max`: more than one only where a province has very many levies. */
function inArmies(units, max) {
  const out = [];
  let room = 0;
  for (const [u, n] of Object.entries(units)) {
    for (let left = n; left > 0;) {
      if (!room) { out.push({}); room = max; }
      const some = Math.min(left, room);
      out.at(-1)[u] = some;
      left -= some;
      room -= some;
    }
  }
  return out;
}

function validateDisband(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (army.road) return reject("OnRoad", "The army is out on a road: march it to a city first");
  if (state.provinces[army.location].owner !== army.owner) return reject("NotOwnProvince", "Levies can only be disbanded in your own land");
  return Object.keys(leviesIn(ctx.rules, army)).length ? null : reject("NoLevies", "This army has no levies");
}

/**
 * Where an army's levies go if disbanded, per province: companies coming home, and how many its
 * pool has room for (the rest are lost).
 * @param {import("../rules.js").Rules} rules
 * @param {import("../world.js").World} world
 * @param {any} state
 * @param {any} army
 * @returns {Record<string, {back: number, kept: number}>}
 */
export function disbandPlan(rules, world, state, army) {
  /** @type {Record<string, number>} */
  const back = {};
  const fromHome = {};
  let homeless = Object.values(leviesIn(rules, army)).reduce((s, n) => s + n, 0);
  for (const [pid, units] of Object.entries(army.homes ?? {})) {
    fromHome[pid] = Object.values(units).reduce((s, n) => s + n, 0);
    back[pid] = fromHome[pid];
    homeless -= fromHome[pid];
  }
  if (homeless > 1e-6) back[army.location] = (back[army.location] ?? 0) + homeless;
  const raised = raisedLevies(state);
  return Object.fromEntries(Object.keys(back).sort().map((pid) => {
    const prov = state.provinces[pid];
    const own = fromHome[pid] ?? 0; // they left this pool, so there is room for them
    const room = Math.max(0, levyLimit(rules, world.provinces[pid], prov) - (raised[pid] ?? 0) - prov.levyPool);
    return [pid, { back: back[pid], kept: own + Math.min(back[pid] - own, room) }];
  }));
}

function applyDisband(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const units = leviesIn(ctx.rules, army);
  const homes = disbandPlan(ctx.rules, ctx.world, draft, army);
  for (const u of Object.keys(units)) {
    shareLost(army, u, 1, 1);
    delete army.units[u];
    scaleHomes(army, u, 0);
  }
  for (const [pid, { kept }] of Object.entries(homes)) draft.provinces[pid].levyPool += kept;
  gone(draft, ctx, army, units, homes);
}

/** Levies have left an army; without anybody else in it, it is no more. */
function gone(draft, ctx, army, units, homes) {
  const armyGone = !Object.keys(army.units).length;
  if (armyGone) {
    const c = army.commanderId ? draft.characters[army.commanderId] : null;
    if (c) Object.assign(c, { armyId: null, location: army.location });
    callOff(draft, ctx, army.id);
    delete draft.armies[army.id];
  }
  ctx.emit("LeviesDisbanded", { realm: army.owner, provinceId: army.location, armyId: army.id, units, homes, armyGone });
}

/**
 * Only the levies called up in the realm's provinces leave an army: they have room in the pool they
 * left. Those without a home stay.
 * @returns {Record<string, {back: number, kept: number}>}  per home province
 */
export function sendCalledHome(draft, ctx, army) {
  const units = {};
  const homes = {};
  for (const [pid, called] of Object.entries(army.homes)) {
    const back = Object.values(called).reduce((s, n) => s + n, 0);
    for (const [u, n] of Object.entries(called)) units[u] = (units[u] ?? 0) + n;
    draft.provinces[pid].levyPool += back;
    homes[pid] = { back, kept: back };
  }
  army.homes = {};
  for (const [u, n] of Object.entries(units)) {
    shareLost(army, u, n, army.units[u]);
    army.units[u] -= n;
    if (army.units[u] < 1e-6) delete army.units[u];
  }
  gone(draft, ctx, army, units, homes);
  return homes;
}

export const LEVY_ORDERS = {
  RaiseLevies: { schema: RAISE_SCHEMA, validate: validateRaise, apply: applyRaise },
  Disband: { schema: DISBAND_SCHEMA, validate: validateDisband, apply: applyDisband },
};

export const LEVY_SCHEDULED = { LeviesMuster: levyMuster };
