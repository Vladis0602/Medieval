// Construction orders (M4, GDD §7, D-086): Build, Demolish and CancelConstruction, and the
// scheduled ConstructionDone that finishes the active job.
//
// Each province has one construction list, `province.construction`: the first job is the active
// one (it has startedAt/finishAt and a scheduled ConstructionDone), the rest wait in order. At
// most construction.activePerProvince + queuePerProvince jobs (1 + 3).
//   Build:   the full cost is paid when the order is accepted. Cancelling a waiting job refunds
//            everything; cancelling the active one refunds construction.cancelRefund (75%).
//   Demolish: takes construction.demolishHours, no refund; the building and its slot are freed
//            when it finishes.
// A stage of the realm's Great Work takes the place of the active job: all wait until it ends (D-311).
// A slot is reserved as soon as a new building type is queued. Winter slows work exactly across
// season changes (engine/buildings.js finishTime). New jobs are refused while an enemy army is in
// the province; the siege and pillage blocks, and pausing work already under way, come with
// M5/M7. Forts use the same queue with building FORT_ID ("fortifications"): one level at a time,
// no slot, no placement rule, and they can't be demolished (engine/forts.js, D-089). Border forts
// (building BORDER_FORT_ID, with the neighbour they face in `toward`) go the same way (engine/borderForts.js, D-208).

import { greatWorkUnderWay, realmCost, realmHours } from "../greatWorks.js";
import { armyProvince } from "../supply.js";
import { ownProvince, reject } from "./validate.js";
import { atWar } from "../diplomacy.js";
import { slotExempt, provinceSlots, placementOk, isRepair, workCost, levelHours, winterTimeMultiplier, finishTime } from "../buildings.js";
import { fillGarrison } from "../garrisons.js";
import { paceOf } from "../pace.js";
import { FORT_ID, maxFortLevel, fortLevelDef, fortLevelCost, fortLevelHours, raiseFort, wallStrength } from "../forts.js";
import { BORDER_FORT_ID, borderFortCost, borderFortDef, borderFortHours, fortSites, heldAtFort } from "../borderForts.js";
import { recentlyRaided } from "../raids.js";

const BUILD_SCHEMA = { provinceId: { type: "id" }, building: { type: "id" }, toward: { type: "id", optional: true } };
const DEMOLISH_SCHEMA = { provinceId: { type: "id" }, building: { type: "id" } };
const CANCEL_SCHEMA = { provinceId: { type: "id" }, jobId: { type: "id" } };

/** True if an army of a realm at war with the owner is in the province: one on the road, on its side of the border (D-097), unless a manned border fort holds it up (D-208). */
export function enemyArmyIn(state, pid, owner, among = Object.values(state.armies)) {
  for (const a of among) { // the cheap questions first; `among`: the armies of the province, if known already
    if (a.owner !== owner && armyProvince(a, state.time) === pid && atWar(state, owner, a.owner) && !heldAtFort(state, a, pid)) return true;
  }
  return false;
}

/** Checks shared by every new job: queue space and no enemy army. */
function newJobAllowed(state, ctx, prov) {
  const c = ctx.rules.buildings.construction;
  const active = greatWorkUnderWay(ctx.world, state, prov.id) ? 0 : c.activePerProvince;
  if (prov.construction.length >= active + c.queuePerProvince) {
    return reject("QueueFull", `${prov.id} already has ${prov.construction.length} constructions (${active} active + ${c.queuePerProvince} waiting)`);
  }
  if (enemyArmyIn(state, prov.id, prov.owner)) return reject("ConstructionBlocked", `An enemy army is in ${prov.id}`);
  if (recentlyRaided(prov, ctx.time)) return reject("ConstructionBlocked", `${prov.id} was raided in the last ${ctx.rules.buildings.raiding.penaltyLastsHoursAfter} h`);
  return null;
}

/** Level a new Build of `bid` would reach: built level + queued builds + 1. */
export function nextLevel(prov, bid, toward = null) {
  const built = bid === FORT_ID ? prov.fortLevel : bid === BORDER_FORT_ID ? prov.borderForts[toward]?.level ?? 0 : prov.buildings[bid] ?? 0;
  return built + prov.construction.filter((j) => j.kind === "build" && j.building === bid && j.toward === toward).length + 1;
}

/** Cost of a level of a building or fort in a province, for its owner. */
const jobCost = (ctx, state, bid, level, prov) => realmCost(ctx.rules, ctx.world, state, prov.owner, "build", plainCost(ctx.rules, bid, level, ctx.world.provinces[prov.id], prov));

function plainCost(rules, bid, level, geo, prov) {
  if (bid === BORDER_FORT_ID) return borderFortCost(rules.buildings, rules.terrain, level, geo);
  return bid === FORT_ID ? fortLevelCost(rules.buildings, rules.terrain, level, geo) : workCost(rules, geo, prov, bid, level);
}

const isKnown = (B, bid) => bid === FORT_ID || bid === BORDER_FORT_ID || Object.hasOwn(B.buildings, bid);

/** Slots taken: building types built or queued (slot-exempt ones excluded). */
export function usedSlots(buildingsData, prov) {
  const types = new Set(Object.keys(prov.buildings).filter((b) => prov.buildings[b] > 0));
  for (const j of prov.construction) if (j.kind === "build") types.add(j.building);
  return [...types].filter((b) => !slotExempt(buildingsData, b)).length;
}

/** Checks for the next fort level. */
function validateFort(state, ctx, prov) {
  const level = nextLevel(prov, FORT_ID);
  const max = maxFortLevel(ctx.rules.buildings);
  if (level > max) return reject("MaxLevel", `The fort is already at or queued to level ${max}`);
  return newJobAllowed(state, ctx, prov) ?? affordable(state, prov, jobCost(ctx, state, FORT_ID, level, prov), fortLevelDef(ctx.rules.buildings, level).name);
}

/** Checks for the next level of the border fort towards a neighbour. */
function validateBorderFort(state, ctx, prov, toward) {
  const B = ctx.rules.buildings;
  const geo = ctx.world.provinces[prov.id];
  if (!fortSites(geo, B).includes(toward)) return reject("NoBorder", `A border fort must face a neighbour of ${prov.id} by land, or a sea it lies on`);
  const level = nextLevel(prov, BORDER_FORT_ID, toward);
  const max = B.borderForts.levels.length;
  if (level > max) return reject("MaxLevel", `The border fort is already at or queued to level ${max}`);
  return newJobAllowed(state, ctx, prov) ?? affordable(state, prov, jobCost(ctx, state, BORDER_FORT_ID, level, prov), borderFortDef(B, level).name);
}

/** NotEnoughResources if the owner can't pay `cost`. */
function affordable(state, prov, cost, what) {
  const res = state.realms[prov.owner].resources;
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${what}`) : null;
}

function validateBuild(state, order, ctx) {
  const B = ctx.rules.buildings;
  const { provinceId: pid, building: bid, toward } = order.payload;
  if (!isKnown(B, bid)) return reject("UnknownBuilding", `Unknown building "${bid}"`);
  if (toward !== undefined && bid !== BORDER_FORT_ID) return reject("BadOrder", "Only border forts face a neighbour");
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  if (bid === BORDER_FORT_ID) return validateBorderFort(state, ctx, prov, toward);
  if (bid === FORT_ID) return validateFort(state, ctx, prov);
  const geo = ctx.world.provinces[pid];
  const def = B.buildings[bid];
  if (prov.construction.some((j) => j.kind === "demolish" && j.building === bid)) {
    return reject("DemolishPending", `${def.name} is being demolished in ${pid}`);
  }
  const level = nextLevel(prov, bid);
  if (level > def.maxLevel) return reject("MaxLevel", `${def.name} is already at or queued to level ${def.maxLevel}`);
  if (!placementOk(B, ctx.rules.terrain, bid, geo)) return reject("PlacementNotAllowed", `${def.name} cannot be built on this land`);
  const needed = def.placement?.requiresBuilding;
  if (needed && !prov.buildings[needed]) return reject("BuildingRequired", `${def.name} needs a ${B.buildings[needed].name} in ${pid}`);
  const isNewType = level === 1 && !slotExempt(B, bid);
  const slots = provinceSlots(B, geo, state.realms[prov.owner]?.capital === pid);
  if (isNewType && usedSlots(B, prov) >= slots) return reject("NoFreeSlot", `All ${slots} building slots of ${pid} are taken`);
  return newJobAllowed(state, ctx, prov) ?? affordable(state, prov, jobCost(ctx, state, bid, level, prov), `${def.name} ${level}`);
}

/** Start the first job of the province's list (if any, and if no Great Work keeps the builders): set its times and schedule its end. */
export function startNext(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const job = prov.construction[0];
  if (!job || job.startedAt !== null || greatWorkUnderWay(ctx.world, draft, pid)) return;
  const B = ctx.rules.buildings;
  const T = ctx.rules.terrain;
  const geo = ctx.world.provinces[pid];
  const hrs = job.kind === "demolish" ? B.construction.demolishHours
    : job.building === BORDER_FORT_ID ? borderFortHours(B, T, job.level, geo)
    : job.building === FORT_ID ? fortLevelHours(B, T, job.level, geo) : levelHours(B, T, job.building, job.level, geo) * (job.repair ? B.construction.repair.timePct : 1);
  const pace = job.kind === "build" ? realmHours(ctx.rules, ctx.world, draft, prov.owner, "build", paceOf(ctx.rules, draft).buildTime) : 1;
  const winter = job.kind === "build" ? winterTimeMultiplier(B, T, geo.climate) : 1;
  job.startedAt = draft.time;
  job.finishAt = finishTime(T, draft.time, hrs * pace, winter, ctx.world.scenario.startSeason);
  job.scheduleId = ctx.schedule(job.finishAt, "ConstructionDone", { provinceId: pid, jobId: job.id });
  ctx.emit("ConstructionStarted", { realm: prov.owner, provinceId: pid, jobId: job.id, kind: job.kind, building: job.building, level: job.level, finishAt: job.finishAt });
}

function newJob(ctx, kind, building, level, paid, { repair = false, toward = null } = {}) {
  return { id: ctx.nextId("job"), kind, building, toward, level, paid, repair, startedAt: null, finishAt: null, scheduleId: null };
}

function applyBuild(draft, order, ctx) {
  const { provinceId: pid, building: bid, toward = null } = order.payload;
  const prov = draft.provinces[pid];
  const level = nextLevel(prov, bid, toward);
  const cost = jobCost(ctx, draft, bid, level, prov);
  const res = draft.realms[prov.owner].resources;
  for (const [r, v] of Object.entries(cost)) res[r] -= v;
  const job = newJob(ctx, "build", bid, level, cost, { repair: Object.hasOwn(ctx.rules.buildings.buildings, bid) && isRepair(prov, bid, level), toward });
  prov.construction.push(job);
  ctx.emit("ConstructionQueued", { realm: prov.owner, provinceId: pid, jobId: job.id, kind: "build", building: bid, ...(toward && { toward }), level, cost });
  startNext(draft, ctx, pid);
}

function validateDemolish(state, order, ctx) {
  const B = ctx.rules.buildings;
  const { provinceId: pid, building: bid } = order.payload;
  if (!isKnown(B, bid)) return reject("UnknownBuilding", `Unknown building "${bid}"`);
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  if (bid === FORT_ID || bid === BORDER_FORT_ID) return reject("CannotDemolishFort", "Forts can't be demolished; they are lost only by capture or razing");
  if (!(prov.buildings[bid] > 0)) return reject("NotBuilt", `There is no ${B.buildings[bid].name} in ${pid}`);
  if (prov.construction.some((j) => j.building === bid)) {
    return reject("BuildingQueued", `${B.buildings[bid].name} has construction queued in ${pid}; cancel it first`);
  }
  return newJobAllowed(state, ctx, prov);
}

function applyDemolish(draft, order, ctx) {
  const { provinceId: pid, building: bid } = order.payload;
  const prov = draft.provinces[pid];
  const job = newJob(ctx, "demolish", bid, null, {});
  prov.construction.push(job);
  ctx.emit("ConstructionQueued", { realm: prov.owner, provinceId: pid, jobId: job.id, kind: "demolish", building: bid, level: null, cost: {} });
  startNext(draft, ctx, pid);
}

function validateCancel(state, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  const i = prov.construction.findIndex((j) => j.id === jobId);
  if (i < 0) return reject("UnknownJob", `No construction "${jobId}" in ${pid}`);
  const job = prov.construction[i];
  if (job.kind === "build" && prov.construction.slice(i + 1).some((j) => j.kind === "build" && j.building === job.building && j.toward === job.toward)) {
    return reject("LaterLevelQueued", `A higher level of this building is queued after it; cancel that one first`);
  }
  return null;
}

function applyCancel(draft, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const prov = draft.provinces[pid];
  const i = prov.construction.findIndex((j) => j.id === jobId);
  const [job] = prov.construction.splice(i, 1);
  const share = job.startedAt !== null ? ctx.rules.buildings.construction.cancelRefund : 1;
  const res = draft.realms[prov.owner].resources;
  /** @type {Record<string, number>} */
  const refund = {};
  for (const [r, v] of Object.entries(job.paid)) {
    refund[r] = v * share;
    res[r] = (res[r] ?? 0) + refund[r];
  }
  if (job.scheduleId) ctx.cancel(job.scheduleId);
  ctx.emit("ConstructionCancelled", { realm: prov.owner, provinceId: pid, jobId, kind: job.kind, building: job.building, level: job.level, refund });
  startNext(draft, ctx, pid);
}

/** Scheduled end of the active job: apply it and start the next one. */
function constructionDone(draft, item, ctx) {
  const { provinceId: pid, jobId } = item.payload;
  const prov = draft.provinces[pid];
  const job = prov.construction[0];
  if (!job || job.id !== jobId) return; // cancelled or moved: nothing to finish
  prov.construction.shift();
  if (job.kind === "build" && job.building === FORT_ID) {
    raiseFort(ctx.rules, prov, ctx.world.provinces[pid].terrain, job.level, wallStrength(ctx.rules, ctx.world, draft, prov.owner));
    ctx.emit("BuildingCompleted", { realm: prov.owner, provinceId: pid, jobId, building: FORT_ID, level: job.level });
    fillGarrison(draft, ctx, pid);
  } else if (job.kind === "build" && job.building === BORDER_FORT_ID) {
    prov.borderForts[job.toward] = { level: job.level, f: prov.borderForts[job.toward]?.f ?? ctx.rules.buildings.borderForts.position };
    ctx.emit("BuildingCompleted", { realm: prov.owner, provinceId: pid, jobId, building: BORDER_FORT_ID, toward: job.toward, level: job.level });
  } else if (job.kind === "build") {
    prov.buildings[job.building] = job.level;
    if (job.level >= (prov.ruins[job.building] ?? 0)) delete prov.ruins[job.building];
    ctx.emit("BuildingCompleted", { realm: prov.owner, provinceId: pid, jobId, building: job.building, level: job.level });
  } else {
    delete prov.buildings[job.building];
    delete prov.ruins[job.building];
    ctx.emit("BuildingDemolished", { realm: prov.owner, provinceId: pid, jobId, building: job.building });
  }
  startNext(draft, ctx, pid);
}

export const CONSTRUCTION_ORDERS = {
  Build: { schema: BUILD_SCHEMA, validate: validateBuild, apply: applyBuild },
  Demolish: { schema: DEMOLISH_SCHEMA, validate: validateDemolish, apply: applyDemolish },
  CancelConstruction: { schema: CANCEL_SCHEMA, validate: validateCancel, apply: applyCancel },
};

export const CONSTRUCTION_SCHEDULED = { ConstructionDone: constructionDone };
