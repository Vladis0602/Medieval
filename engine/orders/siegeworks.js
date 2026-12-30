// Orders for siege engines built on site (M7, GDD §14, D-124; rules in engine/siegeworks.js), given
// through any army taking part in the siege:
//   BuildEngine {armyId, unit}    pay for an engine and queue it at the siege
//   CancelEngine {armyId, jobId}  drop one of the realm's own jobs, with a refund
// A finished engine joins the army that ordered it, or another of its realm's in the siege.

import { realmCost, realmHours } from "../greatWorks.js";
import { reject } from "./validate.js";
import { siegeOf } from "./siege.js";
import { hasRoom } from "../armySize.js";
import { newArmy } from "../state.js";
import { battleIn } from "../battles.js";
import { siegeStatus } from "../siege.js";
import { siteEngines, siteCost, siteMs, siteCrew, missingKnowHow, worksOf, dropJob, closeYards } from "../siegeworks.js";

const ownArmies = (state, siege, realm) => siege.armies.map((id) => state.armies[id]).filter((a) => a.owner === realm);

function validateBuild(state, order, ctx) {
  const { siege, error } = siegeOf(state, order, ctx);
  if (error) return error;
  const { rules, world } = ctx;
  const { armyId, unit } = order.payload;
  const realm = ctx.player.realmId;
  const pid = state.armies[armyId].location;
  if (!siteEngines(rules.units, world.realms[realm]?.culture ?? null).includes(unit)) return reject("NotSiegeEngine", `${unit} can't be built at a siege`);
  const name = rules.units[unit].name;
  const missing = missingKnowHow(rules, state, realm, unit);
  if (missing) return reject("BuildingRequired", `Needs ${rules.buildings.buildings[missing.building].name} ${missing.level} in any of your provinces`);
  const S = rules.terrain.siegeOnSite;
  if (!siteCrew(rules, state, ownArmies(state, siege, realm)).ok) return reject("NoEngineers", `Needs a commander or ${S.crewCompanies} companies of ${rules.units[S.crewUnit].name} at the siege`);
  if (state.realms[realm].upkeepUnpaid) return reject("RecruitingStopped", "Building has stopped: your realm can't pay its upkeep");
  if (worksOf(state.provinces[pid], realm).length >= S.activePerSiege + S.queuePerSiege) {
    return reject("QueueFull", `Already ${S.activePerSiege + S.queuePerSiege} engines ordered here`);
  }
  const cost = realmCost(rules, world, state, realm, "force", siteCost(rules, unit, world.provinces[pid].terrain));
  const res = state.realms[realm].resources;
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${name}`) : null;
}

/** Start the realm's next waiting engines, up to activePerSiege, and schedule their end. */
function startNext(draft, ctx, pid, realm) {
  const siege = siegeStatus(ctx.rules, ctx.world, draft, pid);
  if (!siege) return;
  for (const job of worksOf(draft.provinces[pid], realm).slice(0, ctx.rules.terrain.siegeOnSite.activePerSiege)) {
    if (job.startedAt !== null) continue;
    const { engineer } = siteCrew(ctx.rules, draft, ownArmies(draft, siege, realm));
    job.startedAt = draft.time;
    job.finishAt = draft.time + Math.round(realmHours(ctx.rules, ctx.world, draft, realm, "force", siteMs(ctx.rules, job.unit, ctx.world.provinces[pid].terrain, engineer)));
    job.scheduleId = ctx.schedule(job.finishAt, "EngineDone", { provinceId: pid, jobId: job.id });
    ctx.emit("EngineStarted", { realm, provinceId: pid, jobId: job.id, unit: job.unit, finishAt: job.finishAt });
  }
}

function applyBuild(draft, order, ctx) {
  const { armyId, unit } = order.payload;
  const { location: pid, owner: realm } = draft.armies[armyId];
  const cost = realmCost(ctx.rules, ctx.world, draft, realm, "force", siteCost(ctx.rules, unit, ctx.world.provinces[pid].terrain));
  const res = draft.realms[realm].resources;
  for (const [r, v] of Object.entries(cost)) res[r] = (res[r] ?? 0) - v;
  const job = { id: ctx.nextId("eng"), realm, armyId, unit, paid: cost, startedAt: null, finishAt: null, scheduleId: null };
  draft.provinces[pid].occupation.works.push(job);
  ctx.emit("EngineQueued", { realm, provinceId: pid, jobId: job.id, unit, cost });
  startNext(draft, ctx, pid, realm);
}

const ownJob = (state, order, realm) => worksOf(state.provinces[state.armies[order.payload.armyId].location], realm).find((j) => j.id === order.payload.jobId);

function validateCancel(state, order, ctx) {
  const { error } = siegeOf(state, order, ctx);
  if (error) return error;
  return ownJob(state, order, ctx.player.realmId) ? null : reject("UnknownJob", `No engine "${order.payload.jobId}" of yours is being built here`);
}

function applyCancel(draft, order, ctx) {
  const { location: pid, owner: realm } = draft.armies[order.payload.armyId];
  const job = ownJob(draft, order, realm);
  const refund = dropJob(draft, ctx, draft.provinces[pid], job);
  ctx.emit("EngineCancelled", { realm, provinceId: pid, jobId: job.id, unit: job.unit, refund });
  startNext(draft, ctx, pid, realm);
}

/** The army that takes the engine: the one that ordered it, another at the siege with room, or a new one there. */
function roomFor(draft, ctx, armies, job) {
  const first = armies.find((a) => a.id === job.armyId) ?? armies[0];
  const found = [first, ...armies].find((a) => hasRoom(ctx.rules, a, { units: { [job.unit]: 1 } }));
  if (found) return found;
  const id = ctx.nextId("army");
  return (draft.armies[id] = { ...newArmy(id, first.owner, first.location), siegeOrder: first.siegeOrder });
}

/** Scheduled end of the work: the engine joins an army. During a battle there it waits a round. */
function engineDone(draft, item, ctx) {
  const { provinceId: pid, jobId } = item.payload;
  const prov = draft.provinces[pid];
  const job = prov.occupation?.works.find((j) => j.id === jobId);
  if (!job) return;
  if (battleIn(draft, pid)) {
    job.finishAt = draft.time + ctx.rules.time.combatRoundMs;
    job.scheduleId = ctx.schedule(job.finishAt, "EngineDone", item.payload);
    return;
  }
  const siege = siegeStatus(ctx.rules, ctx.world, draft, pid);
  const armies = siege ? ownArmies(draft, siege, job.realm) : [];
  if (!armies.length) { closeYards(draft, ctx, prov, (r) => !siege || r === job.realm); return; } // left since the last tick
  const army = roomFor(draft, ctx, armies, job);
  prov.occupation.works = prov.occupation.works.filter((j) => j.id !== jobId);
  army.units[job.unit] = (army.units[job.unit] ?? 0) + 1;
  ctx.emit("EngineBuilt", { realm: job.realm, provinceId: pid, jobId, unit: job.unit, armyId: army.id });
  startNext(draft, ctx, pid, job.realm);
}

export const SIEGEWORK_ORDERS = {
  BuildEngine: { schema: { armyId: { type: "id" }, unit: { type: "id" } }, validate: validateBuild, apply: applyBuild },
  CancelEngine: { schema: { armyId: { type: "id" }, jobId: { type: "id" } }, validate: validateCancel, apply: applyCancel },
};

export const SIEGEWORK_SCHEDULED = { EngineDone: engineDone };
