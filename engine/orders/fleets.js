// Orders for ships and fleets (stage 2 of the naval layer, D-189, D-190), and the hourly care for them.
//
//   BuildShip {provinceId, ship, port?}  in a province with a Port and a Shipyard; paid at once. Each yard
//     has its own list, `province.slipway`, like recruitment: one ship on it, the next ones wait. `port`: the port of
//     the province it will lie in, by the zone that names it; without it the one nearest to the city (D-294).
//   CancelShip {provinceId, jobId}     refunds as in recruitment.
//   MoveFleet {fleetId, to, task?}     to a sea zone, or an own or allied Port. Under way it may be sent elsewhere.
//   SetFleetTask {fleetId, task}       "guard", "raid" or "blockade".
//   MergeFleets {fleetId, intoFleetId} two fleets at the same place become one.
//   SplitFleet {fleetId, ships}        whole ships leave and form a fleet of their own there.
//   DisbandFleet {fleetId}             in an own Port only; nothing comes back.
// Finished ships join a fleet that lies in the Port, or form one. Every hour: fleets whose Port is no
// longer theirs put to sea, those in Port repair, those of fallen realms are gone, enemies meet.

import { FLEET_TASKS, fleetRoute, isZone, moor, portLain, portOpen, seaBattleOf, shipCount } from "../fleets.js";
import { missingForShip, shipCost, shipHours, shipProblem } from "../ships.js";
import { MS_PER_HOUR } from "../time.js";
import { seaContact } from "./seaBattles.js";
import { ownProvince, reject } from "./validate.js";

const EPS = 1e-9;
const nameOf = (ctx, pid) => ctx.world.provinces[pid]?.name ?? pid;

// ---- Building ships ----

const PROBLEMS = {
  UnknownUnit: ["UnknownShip", (s) => `Unknown ship "${s}"`],
  WrongCulture: ["WrongCulture", (s) => `${s} is another culture's ship`],
  ReplacedByUnique: ["ReplacedByUnique", (s) => `Your realm builds its own ship in place of ${s}`],
};

function validateBuild(state, order, ctx) {
  const { provinceId: pid, ship, port } = order.payload;
  const { rules, world, player: { realmId } } = ctx;
  const problem = shipProblem(rules, ship, world.realms[realmId]?.culture ?? null);
  if (problem) return reject(PROBLEMS[problem][0], PROBLEMS[problem][1](ship));
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  if (port !== undefined && !Object.values(world.provinces[pid].ports).includes(port)) return reject("UnknownPort", `${nameOf(ctx, pid)} has no such port`);
  const { name } = rules.sea.units[ship];
  const missing = missingForShip(rules, ship, prov);
  const needs = missing && { name: rules.buildings.buildings[missing.building].name, level: missing.level };
  if (needs) return reject("BuildingRequired", `${name} needs ${needs.name} ${needs.level} in ${pid}`, { needs });
  if (prov.occupation) return reject("Occupied", `${pid} is under siege`);
  if (state.realms[realmId].upkeepUnpaid) return reject("RecruitingStopped", "The shipyards have stopped: your realm can't pay its upkeep");
  const R = rules.buildings.recruitment;
  if (prov.slipway.length >= R.activePerProvince + R.queuePerProvince) return reject("QueueFull", `The Shipyard of ${pid} already has ${prov.slipway.length} ships to build`);
  const cost = shipCost(rules, ship);
  const res = state.realms[realmId].resources;
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${name}`) : null;
}

function startNext(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const job = prov.slipway[0];
  if (!job || job.startedAt !== null) return;
  job.startedAt = draft.time;
  job.finishAt = draft.time + shipHours(ctx.rules, job.ship, prov.buildings) * MS_PER_HOUR;
  job.scheduleId = ctx.schedule(job.finishAt, "ShipDone", { provinceId: pid, jobId: job.id });
}

function applyBuild(draft, order, ctx) {
  const { provinceId: pid, ship, port } = order.payload;
  const prov = draft.provinces[pid];
  const cost = shipCost(ctx.rules, ship);
  const res = draft.realms[prov.owner].resources;
  for (const [r, v] of Object.entries(cost)) res[r] = (res[r] ?? 0) - v;
  const job = { id: ctx.nextId("ship"), ship, paid: cost, startedAt: null, finishAt: null, scheduleId: null, ...(port && { port }) };
  prov.slipway.push(job);
  ctx.emit("ShipQueued", { realm: prov.owner, provinceId: pid, jobId: job.id, ship, cost });
  startNext(draft, ctx, pid);
}

function validateCancel(state, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  return prov.slipway.some((j) => j.id === jobId) ? null : reject("UnknownJob", `No ship "${jobId}" on the slipway of ${pid}`);
}

function applyCancel(draft, order, ctx) {
  const { provinceId: pid, jobId } = order.payload;
  const prov = draft.provinces[pid];
  const [job] = prov.slipway.splice(prov.slipway.findIndex((j) => j.id === jobId), 1);
  const share = job.startedAt !== null ? ctx.rules.buildings.recruitment.cancelRefund : 1;
  const refund = Object.fromEntries(Object.entries(job.paid).map(([r, v]) => [r, v * share]));
  const res = draft.realms[prov.owner].resources;
  for (const [r, v] of Object.entries(refund)) res[r] = (res[r] ?? 0) + v;
  if (job.scheduleId) ctx.cancel(job.scheduleId);
  ctx.emit("ShipCancelled", { realm: prov.owner, provinceId: pid, jobId, ship: job.ship, refund });
  startNext(draft, ctx, pid);
}

const newFleet = (ctx, owner, at, port, ships, task = "guard") => ({ id: ctx.nextId("fleet"), owner, at, port, ships, lost: {}, task, move: null, prizes: null });

function shipDone(draft, item, ctx) {
  const { provinceId: pid, jobId } = item.payload;
  const prov = draft.provinces[pid];
  const job = prov.slipway[0];
  if (!job || job.id !== jobId) return;
  prov.slipway.shift();
  const port = job.port ?? ctx.world.provinces[pid].homePort;
  let fleet = Object.values(draft.fleets).find((f) => f.owner === prov.owner && f.at === pid && !f.move && portLain(ctx.world, f) === port);
  if (fleet) fleet.ships[job.ship] = (fleet.ships[job.ship] ?? 0) + 1;
  else {
    fleet = newFleet(ctx, prov.owner, pid, port, { [job.ship]: 1 });
    draft.fleets[fleet.id] = fleet;
  }
  ctx.emit("ShipBuilt", { realm: prov.owner, provinceId: pid, jobId, ship: job.ship, fleetId: fleet.id });
  startNext(draft, ctx, pid);
}

// ---- Fleets ----

/** The order's own fleet, not fighting, or a rejection. */
function ownFleet(state, ctx, id) {
  if (!Object.hasOwn(state.fleets, id)) return { error: reject("UnknownFleet", `Unknown fleet "${id}"`) };
  const fleet = state.fleets[id];
  if (fleet.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your fleet`) };
  if (seaBattleOf(state, id)) return { error: reject("InBattle", "This fleet is fighting a battle") };
  if (fleet.move?.retreat) return { error: reject("Retreating", "This fleet is fleeing to a Port") };
  return { fleet };
}

function validateMove(state, order, ctx) {
  const { fleetId, to } = order.payload;
  const { fleet, error } = ownFleet(state, ctx, fleetId);
  if (error) return error;
  if (!isZone(ctx.world, to) && !Object.hasOwn(state.provinces, to)) return reject("UnknownPlace", `Unknown place "${to}"`);
  if (!isZone(ctx.world, to) && !portOpen(ctx.rules, state, fleet.owner, to)) return reject("NoPort", "Fleets can only enter your own Ports and your allies'");
  if (!fleet.move && fleet.at === to) return reject("AlreadyThere", "The fleet is already there");
  return fleetRoute(ctx.rules, ctx.world, state, fleet, to) ? null : reject("NoRoute", "No sea lane leads there");
}

/** Start or change a voyage: the places still to come, the first of them now. */
export function setSail(draft, ctx, fleet, path, retreat = false) {
  fleet.move = { path: [...path], leg: null, retreat, scheduleId: null };
  nextLeg(draft, ctx, fleet);
}

function nextLeg(draft, ctx, fleet) {
  const to = fleet.move.path[0];
  const way = fleetRoute(ctx.rules, ctx.world, draft, { ...fleet, move: null }, to);
  // The Port may have closed, or fallen, since the voyage was planned.
  if (!way) { fleet.move = null; return; }
  fleet.move.path.shift();
  begin(ctx, fleet, { from: fleet.at, to, startedAt: draft.time, arriveAt: Math.ceil(draft.time + way.hours * MS_PER_HOUR) });
}

function begin(ctx, fleet, leg) {
  fleet.move.leg = leg;
  fleet.move.scheduleId = ctx.schedule(leg.arriveAt, "FleetArrived", { fleetId: fleet.id });
}

function applyMove(draft, order, ctx) {
  const { fleetId, to, task } = order.payload;
  const fleet = draft.fleets[fleetId];
  if (task) fleet.task = task;
  const way = fleetRoute(ctx.rules, ctx.world, draft, fleet, to);
  if (!fleet.move) setSail(draft, ctx, fleet, way.path);
  else {
    const { leg } = fleet.move;
    fleet.move.path = way.path;
    if (way.back) {
      // About turn: the way back takes as long as it has sailed.
      ctx.cancel(fleet.move.scheduleId);
      fleet.at = leg.to;
      const arriveAt = draft.time + (draft.time - leg.startedAt);
      begin(ctx, fleet, { from: leg.to, to: leg.from, startedAt: arriveAt - (leg.arriveAt - leg.startedAt), arriveAt });
    }
  }
  ctx.emit("FleetSailed", { realm: fleet.owner, fleetId, to, arriveAt: Math.ceil(draft.time + way.hours * MS_PER_HOUR) });
}

function fleetArrived(draft, item, ctx) {
  const fleet = draft.fleets[item.payload.fleetId];
  if (!fleet?.move || fleet.move.scheduleId !== item.id) return;
  const { leg, path, retreat } = fleet.move;
  // A Port that closed on the way in: the fleet stays at sea.
  if (isZone(ctx.world, leg.to) || portOpen(ctx.rules, draft, fleet.owner, leg.to)) moor(ctx.world, fleet, leg.to, leg.from);
  const { move } = fleet;
  fleet.move = null;
  if (isZone(ctx.world, fleet.at) && !retreat) {
    seaContact(draft, ctx, fleet.at, fleet.id);
    if (!draft.fleets[fleet.id] || fleet.move || seaBattleOf(draft, fleet.id)) return;
  }
  if (path.length) {
    fleet.move = move;
    nextLeg(draft, ctx, fleet);
  }
  if (!fleet.move) ctx.emit("FleetArrived", { realm: fleet.owner, fleetId: fleet.id, at: fleet.at });
}

function validateTask(state, order, ctx) {
  const { error } = ownFleet(state, ctx, order.payload.fleetId);
  return error ?? null;
}

function applyTask(draft, order, ctx) {
  const fleet = draft.fleets[order.payload.fleetId];
  fleet.task = order.payload.task;
  if (!fleet.move && isZone(ctx.world, fleet.at)) seaContact(draft, ctx, fleet.at, fleet.id);
}

function validateMerge(state, order, ctx) {
  const { fleetId, intoFleetId } = order.payload;
  if (fleetId === intoFleetId) return reject("SameFleet", "A fleet can't merge into itself");
  const a = ownFleet(state, ctx, fleetId);
  const b = ownFleet(state, ctx, intoFleetId);
  if (a.error || b.error) return a.error ?? b.error;
  return a.fleet.move || b.fleet.move || a.fleet.at !== b.fleet.at ? reject("NotTogether", "The fleets must lie at the same place")
    : portLain(ctx.world, a.fleet) !== portLain(ctx.world, b.fleet) ? reject("NotTogether", "The fleets lie in different Ports of the province") : null;
}

function applyMerge(draft, order, ctx) {
  const { fleetId, intoFleetId } = order.payload;
  const from = draft.fleets[fleetId];
  const into = draft.fleets[intoFleetId];
  for (const k of ["ships", "lost"]) for (const [id, n] of Object.entries(from[k])) into[k][id] = (into[k][id] ?? 0) + n;
  for (const [victim, goods] of Object.entries(from.prizes?.by ?? {})) {
    into.prizes ??= { by: {}, reportedAt: from.prizes.reportedAt };
    const all = (into.prizes.by[victim] ??= {});
    for (const [r, n] of Object.entries(goods)) all[r] = (all[r] ?? 0) + n;
  }
  delete draft.fleets[fleetId];
  ctx.emit("FleetsMerged", { realm: into.owner, fleetId, intoFleetId });
}

function validateSplit(state, order, ctx) {
  const { fleetId, ships } = order.payload;
  const { fleet, error } = ownFleet(state, ctx, fleetId);
  if (error) return error;
  if (fleet.move) return reject("FleetMoving", "A fleet can't split while it sails");
  if (!Object.keys(ships).length) return reject("BadPayload", "Choose the ships that leave");
  for (const [id, n] of Object.entries(ships)) if ((fleet.ships[id] ?? 0) < n) return reject("NotEnoughShips", `${fleetId} doesn't have ${n} ${id}`);
  return shipCount(fleet.ships) - shipCount(ships) > 0.5 ? null : reject("NothingLeft", "At least one ship must stay");
}

function applySplit(draft, order, ctx) {
  const { fleetId, ships } = order.payload;
  const fleet = draft.fleets[fleetId];
  const out = newFleet(ctx, fleet.owner, fleet.at, fleet.port, {}, fleet.task);
  for (const [id, n] of Object.entries(ships)) {
    const part = n / fleet.ships[id];
    out.ships[id] = n;
    if (fleet.lost[id]) out.lost[id] = fleet.lost[id] * part;
    if (part > 1 - EPS) { delete fleet.ships[id]; delete fleet.lost[id]; }
    else {
      fleet.ships[id] -= n;
      if (fleet.lost[id]) fleet.lost[id] *= 1 - part;
    }
  }
  draft.fleets[out.id] = out;
  ctx.emit("FleetSplit", { realm: fleet.owner, fleetId, newFleetId: out.id });
}

function validateDisband(state, order, ctx) {
  const { fleet, error } = ownFleet(state, ctx, order.payload.fleetId);
  if (error) return error;
  return fleet.move || state.provinces[fleet.at]?.owner !== fleet.owner ? reject("NotInPort", "Ships are paid off only in one of your own Ports") : null;
}

function applyDisband(draft, order, ctx) {
  const { [order.payload.fleetId]: f } = draft.fleets;
  delete draft.fleets[f.id];
  ctx.emit("FleetDisbanded", { realm: f.owner, fleetId: f.id, provinceId: f.at });
}

// ---- Every hour ----

/** Economy-tick system: Ports that closed, repairs, fallen realms, and enemies in the same zone. */
export function fleetTick(draft, ctx) {
  const { rules, world } = ctx;
  if (!world) return;
  const hours = rules.time.economyTickMs / MS_PER_HOUR;
  for (const f of Object.values(draft.fleets)) {
    if (draft.realms[f.owner].status !== "active") {
      if (f.move) ctx.cancel(f.move.scheduleId);
      delete draft.fleets[f.id];
    } else if (!f.move && !isZone(world, f.at)) {
      if (!portOpen(rules, draft, f.owner, f.at)) {
        const from = f.at;
        const port = portLain(world, f), seas = world.seas.ofProvince[from];
        moor(world, f, seas.find((z) => port !== null && world.provinces[from].ports[z] === port) ?? seas[0], from);
        ctx.emit("FleetLeftPort", { realm: f.owner, fleetId: f.id, provinceId: from, zoneId: f.at });
      } else if (!draft.realms[f.owner].upkeepUnpaid) repair(rules, f, hours);
    }
  }
  const zones = new Set(Object.values(draft.fleets).filter((f) => !f.move && isZone(world, f.at)).map((f) => f.at));
  for (const z of [...zones].sort()) seaContact(draft, ctx, z);
}

function repair(rules, f, hours) {
  const share = ((rules.sea.fleet.repairPctPerDay / 100) * hours) / 24;
  for (const [id, lost] of Object.entries(f.lost)) {
    const back = Math.min(lost, ((f.ships[id] ?? 0) + lost) * share);
    f.ships[id] = (f.ships[id] ?? 0) + back;
    if (lost - back > EPS) f.lost[id] = lost - back;
    else delete f.lost[id];
  }
}

const ID = { type: "id" };
const TASK = { type: "enum", values: FLEET_TASKS };

export const FLEET_ORDERS = {
  BuildShip: { schema: { provinceId: ID, ship: ID, port: { ...ID, optional: true } }, validate: validateBuild, apply: applyBuild },
  CancelShip: { schema: { provinceId: ID, jobId: ID }, validate: validateCancel, apply: applyCancel },
  MoveFleet: { schema: { fleetId: ID, to: ID, task: { ...TASK, optional: true } }, validate: validateMove, apply: applyMove },
  SetFleetTask: { schema: { fleetId: ID, task: TASK }, validate: validateTask, apply: applyTask },
  MergeFleets: { schema: { fleetId: ID, intoFleetId: ID }, validate: validateMerge, apply: applyMerge },
  SplitFleet: { schema: { fleetId: ID, ships: { type: "counts" } }, validate: validateSplit, apply: applySplit },
  DisbandFleet: { schema: { fleetId: ID }, validate: validateDisband, apply: applyDisband },
};

export const FLEET_SCHEDULED = { ShipDone: shipDone, FleetArrived: fleetArrived };
