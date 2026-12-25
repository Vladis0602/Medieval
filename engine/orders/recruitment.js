// Recruitment orders (M5, GDD §7, §9, D-092): Recruit and CancelRecruitment, and the scheduled
// RecruitDone that finishes the company in training.
//
// Each province has one recruitment list, `province.recruitment`, independent of construction:
// the first job is in training (startedAt/finishAt and a scheduled RecruitDone), the rest wait,
// at most recruitment.activePerProvince + queuePerProvince (1 + 3).
//   Recruit: the full cost, manpower included, is paid when the order is accepted. Cancelling a
//            waiting company refunds everything; the one in training refunds cancelRefund (75%).
//   Refused while the realm's upkeep is unpaid; companies already queued still finish.
// A finished company joins one of its realm's field armies standing in the province (the first
// by creation), or forms a new army there.

import { allArmies } from "../voyages.js";
import { reject } from "./validate.js";
import { rosterProblem, missingBuilding, unitRequirement, recruitHours, recruitCost } from "../recruitment.js";
import { battleOf } from "../battles.js";
import { trainingHeld } from "../realmorders.js";
import { checkContact } from "./battles.js";

const RECRUIT_SCHEMA = { provinceId: { type: "id" }, unit: { type: "id" } };
const CANCEL_SCHEMA = { provinceId: { type: "id" }, jobId: { type: "id" } };

const ROSTER_REASONS = {
  UnknownUnit: (u) => `Unknown unit "${u}"`,
  LevyUnit: (u) => `${u} is a levy: levies are raised from the levy pool, not recruited`,
  WrongCulture: (u) => `${u} is another culture's unique unit`,
  ReplacedByUnique: (u) => `Your realm recruits its own unique unit in place of ${u}`,
};

/** Province of the order's realm, or a rejection. */
export function ownProvince(state, ctx, pid) {
  if (!Object.hasOwn(state.provinces, pid)) return { error: reject("UnknownProvince", `Unknown province "${pid}"`) };
  const prov = state.provinces[pid];
  if (prov.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${pid} does not belong to your realm`) };
  return { prov };
}

function validateRecruit(state, order, ctx) {
  const { provinceId: pid, unit } = order.payload;
  const { units, buildings: B } = ctx.rules;
  const realmId = ctx.player.realmId;
  const problem = rosterProblem(units, unit, ctx.world.realms[realmId]?.culture ?? null);
  if (problem) return reject(problem, ROSTER_REASONS[problem](unit));
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  const name = units[unit].name;
  if (unitRequirement(B, unit).capitalOnly && state.realms[realmId].capital !== pid) {
    return reject("CapitalOnly", `${name} can only be recruited in your capital`);
  }
  const missing = missingBuilding(B, unit, prov.buildings);
  if (missing) {
    return reject("BuildingRequired", `${name} needs ${B.buildings[missing.building]?.name ?? missing.building} ${missing.level} in ${pid}`);
  }
  if (state.realms[realmId].upkeepUnpaid) return reject("RecruitingStopped", "Recruiting has stopped: your realm can't pay its upkeep");
  const max = units[unit].maxCount;
  if (max !== undefined && realmCount(state, realmId, unit) >= max) return reject("MaxCount", `Your realm can have at most ${max} ${name}`);
  const R = B.recruitment;
  if (prov.recruitment.length >= R.activePerProvince + R.queuePerProvince) {
    return reject("QueueFull", `${pid} already has ${prov.recruitment.length} companies queued (1 in training + ${R.queuePerProvince} waiting)`);
  }
  const cost = recruitCost(units, unit);
  const res = state.realms[realmId].resources;
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${name}`) : null;
}

/** Companies of `unit` a realm has: in its armies plus queued in its provinces. */
function realmCount(state, realmId, unit) {
  let n = 0;
  for (const a of allArmies(state)) if (a.owner === realmId) n += a.units[unit] ?? 0;
  for (const p of Object.values(state.provinces)) if (p.owner === realmId) n += p.recruitment.filter((j) => j.unit === unit).length;
  return n;
}

/** Start training the first company of the province's list (if any, and the realm's upkeep allows it, D-167) and schedule its end. */
function startNext(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const job = prov.recruitment[0];
  if (!job || job.startedAt !== null || trainingHeld(ctx.rules, ctx.world, draft, prov.owner, job.unit)) return;
  job.startedAt = draft.time;
  job.finishAt = draft.time + recruitHours(ctx.rules.units, ctx.rules.buildings, job.unit, prov.buildings) * 3_600_000;
  job.scheduleId = ctx.schedule(job.finishAt, "RecruitDone", { provinceId: pid, jobId: job.id });
  ctx.emit("RecruitmentStarted", { realm: prov.owner, provinceId: pid, jobId: job.id, unit: job.unit, finishAt: job.finishAt });
}

/** Start whatever waited in a realm for its limit on upkeep (D-167) and may go on now. */
export function resumeTraining(draft, ctx, realmId) {
  for (const pid of ctx.world.provinceIds) if (draft.provinces[pid].owner === realmId) startNext(draft, ctx, pid);
}

function applyRecruit(draft, order, ctx) {
  const { provinceId: pid, unit } = order.payload;
  const prov = draft.provinces[pid];
  const cost = recruitCost(ctx.rules.units, unit);
  const res = draft.realms[prov.owner].resources;
  for (const [r, v] of Object.entries(cost)) res[r] = (res[r] ?? 0) - v;
  const job = { id: ctx.nextId("rec"), unit, paid: cost, startedAt: null, finishAt: null, scheduleId: null };
  prov.recruitment.push(job);
  ctx.emit("RecruitmentQueued", { realm: prov.owner, provinceId: pid, jobId: job.id, unit, cost });
  startNext(draft, ctx, pid);
}

function validateCancel(state, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  return prov.recruitment.some((j) => j.id === jobId) ? null : reject("UnknownJob", `No recruitment "${jobId}" in ${pid}`);
}

function applyCancel(draft, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const prov = draft.provinces[pid];
  const [job] = prov.recruitment.splice(prov.recruitment.findIndex((j) => j.id === jobId), 1);
  const share = job.startedAt !== null ? ctx.rules.buildings.recruitment.cancelRefund : 1;
  const res = draft.realms[prov.owner].resources;
  /** @type {Record<string, number>} */
  const refund = {};
  for (const [r, v] of Object.entries(job.paid)) {
    refund[r] = v * share;
    res[r] = (res[r] ?? 0) + refund[r];
  }
  if (job.scheduleId) ctx.cancel(job.scheduleId);
  ctx.emit("RecruitmentCancelled", { realm: prov.owner, provinceId: pid, jobId, unit: job.unit, refund });
  startNext(draft, ctx, pid);
}

/**
 * The army a new company joins: the realm's first field army standing (not moving) in the
 * province and not fighting. A company finished during a battle forms its own army, which then
 * joins the battle as a reinforcement (D-096).
 */
export function joinableArmy(draft, owner, pid) {
  return Object.values(draft.armies).find((a) => a.owner === owner && a.location === pid && a.role === "field" && !a.move && !a.road && !battleOf(draft, a.id)) ?? null;
}

/** Scheduled end of training: the company joins an army (or forms one); start the next. */
function recruitDone(draft, item, ctx) {
  const { provinceId: pid, jobId } = item.payload;
  const prov = draft.provinces[pid];
  const job = prov.recruitment[0];
  if (!job || job.id !== jobId) return; // cancelled: nothing to finish
  prov.recruitment.shift();
  let army = joinableArmy(draft, prov.owner, pid);
  if (army) army.units[job.unit] = (army.units[job.unit] ?? 0) + 1;
  else {
    const id = ctx.nextId("army");
    army = { id, owner: prov.owner, location: pid, units: { [job.unit]: 1 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
    draft.armies[id] = army;
  }
  ctx.emit("UnitRecruited", { realm: prov.owner, provinceId: pid, jobId, unit: job.unit, armyId: army.id });
  checkContact(draft, ctx, { province: pid }, army.id);
  startNext(draft, ctx, pid);
}

export const RECRUITMENT_ORDERS = {
  Recruit: { schema: RECRUIT_SCHEMA, validate: validateRecruit, apply: applyRecruit },
  CancelRecruitment: { schema: CANCEL_SCHEMA, validate: validateCancel, apply: applyCancel },
};

export const RECRUITMENT_SCHEDULED = { RecruitDone: recruitDone };
