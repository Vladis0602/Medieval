// Orders for a realm's Great Work (D-310, engine/greatWorks.js):
//   BuildGreatWork   {}  begin the next stage, paid in full at once. It needs no building slot,
//                        but the city's builders: it can't begin while they are at something
//                        else, and buildings ordered meanwhile wait until the stage ends (D-311).
//   CancelGreatWork  {}  give up the stage under way; as much comes back as for a building.
// While a hostile army holds the city the work rests: greatWorkTick puts its end off. A city lost
// takes the stage under way with it (dropGreatWork); the finished ones stay.

import { finishTime, winterTimeMultiplier } from "../buildings.js";
import { greatWorkCost, greatWorkState } from "../greatWorks.js";
import { paceOf } from "../pace.js";
import { startNext } from "./construction.js";
import { reject } from "./validate.js";

const realmOf = (state, order) => state.players[order.playerId].realmId;

function validateBuild(state, order, { rules, world }) {
  const realmId = realmOf(state, order);
  const work = world.realms[realmId].greatWork;
  const { stage, job } = greatWorkState(state, realmId);
  if (stage >= rules.data.greatWorks.stages) return reject("MaxLevel", `${work.name} is finished`);
  if (job) return reject("BuildingQueued", `Stage ${job.stage} of ${work.name} is under way`);
  const city = state.provinces[work.provinceId];
  if (city.owner !== realmId) return reject("NotOwner", `${work.name} stands in ${world.provinces[work.provinceId].name}, which you don't hold`);
  if (city.occupation) return reject("ConstructionBlocked", "An enemy army holds the city");
  if (city.construction.length) return reject("BuildersBusy", `The builders of ${world.provinces[work.provinceId].name} are busy: wait for them, or cancel what they are building`);
  const { short, goods } = greatWorkCost(rules, world, state, realmId);
  if (short.length) return reject("NotEnoughResources", `Not enough ${short.map((s) => (s === "goods" ? `goods (${goods} of ${rules.data.greatWorks.goods.join(", ")} together)` : s)).join(" or ")} for ${work.name}`);
  return null;
}

function applyBuild(draft, order, ctx) {
  const { rules, world } = ctx;
  const realmId = realmOf(draft, order);
  const { provinceId } = world.realms[realmId].greatWork;
  const { cost } = greatWorkCost(rules, world, draft, realmId);
  const res = draft.realms[realmId].resources;
  for (const [r, v] of Object.entries(cost)) res[r] -= v;
  const work = (draft.greatWorks[realmId] ??= { stage: 0, job: null });
  const hours = rules.data.greatWorks.stageHours * paceOf(rules, draft).buildTime;
  const finishAt = finishTime(rules.terrain, draft.time, hours, winterTimeMultiplier(rules.buildings, rules.terrain, world.provinces[provinceId].climate), world.scenario.startSeason);
  work.job = { id: ctx.nextId("work"), stage: work.stage + 1, paid: cost, startedAt: draft.time, finishAt, scheduleId: ctx.schedule(finishAt, "GreatWorkDone", { realm: realmId }) };
  ctx.emit("GreatWorkStarted", { realm: realmId, provinceId, stage: work.job.stage, cost, finishAt });
}

const validateCancel = (state, order) => (greatWorkState(state, realmOf(state, order)).job ? null : reject("UnknownJob", "No stage of your Great Work is under way"));

function applyCancel(draft, order, ctx) {
  const realmId = realmOf(draft, order);
  const work = draft.greatWorks[realmId];
  const { job } = work;
  const res = draft.realms[realmId].resources;
  const refund = Object.fromEntries(Object.entries(job.paid).map(([r, v]) => [r, v * ctx.rules.buildings.construction.cancelRefund]));
  for (const [r, v] of Object.entries(refund)) res[r] = (res[r] ?? 0) + v;
  ctx.cancel(job.scheduleId);
  work.job = null;
  ctx.emit("GreatWorkCancelled", { realm: realmId, provinceId: ctx.world.realms[realmId].greatWork.provinceId, stage: job.stage, refund });
  startNext(draft, ctx, ctx.world.realms[realmId].greatWork.provinceId);
}

function stageDone(draft, item, ctx) {
  const { realm } = item.payload;
  const work = draft.greatWorks[realm];
  if (!work?.job || work.job.scheduleId !== item.id) return;
  const { provinceId, kind } = ctx.world.realms[realm].greatWork;
  work.stage = work.job.stage;
  work.job = null;
  const done = work.stage >= ctx.rules.data.greatWorks.stages;
  ctx.emit(done ? "GreatWorkCompleted" : "GreatWorkStageDone", { realm, provinceId, kind, stage: work.stage });
  startNext(draft, ctx, provinceId);
}

/** The realm loses the city: the stage under way is lost. @returns {boolean} there was one */
export function dropGreatWork(draft, ctx, realmId, pid) {
  const work = draft.greatWorks?.[realmId];
  if (!work?.job || ctx.world.realms[realmId]?.greatWork?.provinceId !== pid) return false;
  ctx.cancel(work.job.scheduleId);
  work.job = null;
  return true;
}

/** Economy-tick system: work in an occupied city rests, so its end moves on by a tick. */
export function greatWorkTick(draft, ctx) {
  if (!ctx.world) return;
  for (const [realm, { job }] of Object.entries(draft.greatWorks)) {
    if (!job || !draft.provinces[ctx.world.realms[realm].greatWork.provinceId].occupation) continue;
    ctx.cancel(job.scheduleId);
    job.finishAt += ctx.rules.time.economyTickMs;
    job.scheduleId = ctx.schedule(job.finishAt, "GreatWorkDone", { realm });
  }
}

export const GREAT_WORK_ORDERS = {
  BuildGreatWork: { schema: {}, validate: validateBuild, apply: applyBuild },
  CancelGreatWork: { schema: {}, validate: validateCancel, apply: applyCancel },
};
export const GREAT_WORK_SCHEDULED = { GreatWorkDone: stageDone };
