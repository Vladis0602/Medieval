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
// A slot is reserved as soon as a new building type is queued. Winter slows work exactly across
// season changes (engine/buildings.js finishTime). New jobs are refused while an enemy army is in
// the province; the siege and pillage blocks, and pausing work already under way, come with
// M5/M7.

import { reject } from "./validate.js";
import { atWar } from "../diplomacy.js";
import { slotExempt, provinceSlots, placementOk, levelCost, levelHours, winterTimeMultiplier, finishTime } from "../buildings.js";

const BUILD_SCHEMA = { provinceId: { type: "id" }, building: { type: "id" } };
const CANCEL_SCHEMA = { provinceId: { type: "id" }, jobId: { type: "id" } };

/** Province of the order's realm, or a rejection. */
function ownProvince(state, ctx, pid) {
  if (!Object.hasOwn(state.provinces, pid)) return { error: reject("UnknownProvince", `Unknown province "${pid}"`) };
  const prov = state.provinces[pid];
  if (prov.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${pid} does not belong to your realm`) };
  return { prov };
}

/** True if an army of a realm at war with the owner stands in the province. */
export function enemyArmyIn(state, pid, owner) {
  for (const a of Object.values(state.armies)) {
    if (a.location === pid && a.owner !== owner && atWar(state, owner, a.owner)) return true;
  }
  return false;
}

/** Checks shared by every new job: queue space and no enemy army. */
function newJobAllowed(state, ctx, prov) {
  const c = ctx.rules.buildings.construction;
  if (prov.construction.length >= c.activePerProvince + c.queuePerProvince) {
    return reject("QueueFull", `${prov.id} already has ${prov.construction.length} constructions (1 active + ${c.queuePerProvince} waiting)`);
  }
  if (enemyArmyIn(state, prov.id, prov.owner)) return reject("ConstructionBlocked", `An enemy army is in ${prov.id}`);
  return null;
}

/** Level a new Build of `bid` would reach: built level + queued builds + 1. */
function nextLevel(prov, bid) {
  return (prov.buildings[bid] ?? 0) + prov.construction.filter((j) => j.kind === "build" && j.building === bid).length + 1;
}

/** Slots taken: building types built or queued (slot-exempt ones excluded). */
export function usedSlots(buildingsData, prov) {
  const types = new Set(Object.keys(prov.buildings).filter((b) => prov.buildings[b] > 0));
  for (const j of prov.construction) if (j.kind === "build") types.add(j.building);
  return [...types].filter((b) => !slotExempt(buildingsData, b)).length;
}

function validateBuild(state, order, ctx) {
  const B = ctx.rules.buildings;
  const { provinceId: pid, building: bid } = order.payload;
  if (!Object.hasOwn(B.buildings, bid)) return reject("UnknownBuilding", `Unknown building "${bid}"`);
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  const geo = ctx.world.provinces[pid];
  const def = B.buildings[bid];
  if (prov.construction.some((j) => j.kind === "demolish" && j.building === bid)) {
    return reject("DemolishPending", `${def.name} is being demolished in ${pid}`);
  }
  const level = nextLevel(prov, bid);
  if (level > def.maxLevel) return reject("MaxLevel", `${def.name} is already at or queued to level ${def.maxLevel}`);
  if (!placementOk(B, ctx.rules.terrain, bid, geo)) return reject("PlacementNotAllowed", `${def.name} cannot be built on this land`);
  const isNewType = level === 1 && !slotExempt(B, bid);
  const slots = provinceSlots(B, geo, state.realms[prov.owner]?.capital === pid);
  if (isNewType && usedSlots(B, prov) >= slots) return reject("NoFreeSlot", `All ${slots} building slots of ${pid} are taken`);
  const blocked = newJobAllowed(state, ctx, prov);
  if (blocked) return blocked;
  const res = state.realms[prov.owner].resources;
  const cost = levelCost(B, ctx.rules.terrain, bid, level, geo);
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  if (short.length) return reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${def.name} ${level}`);
  return null;
}

/** Start the first job of the province's list (if any): set its times and schedule its end. */
function startNext(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const job = prov.construction[0];
  if (!job || job.startedAt !== null) return;
  const B = ctx.rules.buildings;
  const T = ctx.rules.terrain;
  const geo = ctx.world.provinces[pid];
  const hrs = job.kind === "build" ? levelHours(B, T, job.building, job.level, geo) : B.construction.demolishHours;
  const winter = job.kind === "build" ? winterTimeMultiplier(B, T, geo.climate) : 1;
  job.startedAt = draft.time;
  job.finishAt = finishTime(T, draft.time, hrs, winter, ctx.world.scenario.startSeason);
  job.scheduleId = ctx.schedule(job.finishAt, "ConstructionDone", { provinceId: pid, jobId: job.id });
  ctx.emit("ConstructionStarted", { realm: prov.owner, provinceId: pid, jobId: job.id, kind: job.kind, building: job.building, level: job.level, finishAt: job.finishAt });
}

function newJob(ctx, kind, building, level, paid) {
  return { id: ctx.nextId("job"), kind, building, level, paid, startedAt: null, finishAt: null, scheduleId: null };
}

function applyBuild(draft, order, ctx) {
  const { provinceId: pid, building: bid } = order.payload;
  const prov = draft.provinces[pid];
  const level = nextLevel(prov, bid);
  const cost = levelCost(ctx.rules.buildings, ctx.rules.terrain, bid, level, ctx.world.provinces[pid]);
  const res = draft.realms[prov.owner].resources;
  for (const [r, v] of Object.entries(cost)) res[r] -= v;
  const job = newJob(ctx, "build", bid, level, cost);
  prov.construction.push(job);
  ctx.emit("ConstructionQueued", { realm: prov.owner, provinceId: pid, jobId: job.id, kind: "build", building: bid, level, cost });
  startNext(draft, ctx, pid);
}

function validateDemolish(state, order, ctx) {
  const B = ctx.rules.buildings;
  const { provinceId: pid, building: bid } = order.payload;
  if (!Object.hasOwn(B.buildings, bid)) return reject("UnknownBuilding", `Unknown building "${bid}"`);
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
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
  if (job.kind === "build" && prov.construction.slice(i + 1).some((j) => j.kind === "build" && j.building === job.building)) {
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
  if (job.kind === "build") {
    prov.buildings[job.building] = job.level;
    ctx.emit("BuildingCompleted", { realm: prov.owner, provinceId: pid, jobId, building: job.building, level: job.level });
  } else {
    delete prov.buildings[job.building];
    ctx.emit("BuildingDemolished", { realm: prov.owner, provinceId: pid, jobId, building: job.building });
  }
  startNext(draft, ctx, pid);
}

export const CONSTRUCTION_ORDERS = {
  Build: { schema: BUILD_SCHEMA, validate: validateBuild, apply: applyBuild },
  Demolish: { schema: BUILD_SCHEMA, validate: validateDemolish, apply: applyDemolish },
  CancelConstruction: { schema: CANCEL_SCHEMA, validate: validateCancel, apply: applyCancel },
};

export const CONSTRUCTION_SCHEDULED = { ConstructionDone: constructionDone };
