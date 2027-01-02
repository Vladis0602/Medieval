// Orders for ships and fleets (stage 2 of the naval layer, D-189, D-190), and the hourly care for them.
//
//   BuildShip {provinceId, ship, port?}  in a province with a Port and a Shipyard; paid at once. Each yard
//     has its own list, `province.slipway`, like recruitment: one ship on it, the next ones wait. `port`: the port of
//     the province it will lie in, by the zone that names it; without it the one nearest to the city (D-294).
//   CancelShip {provinceId, jobId}     refunds as in recruitment.
//   MoveFleet {fleetId, to, toward?, frac?, task?}  to a sea zone, or an own or allied Port. Under way it may be sent elsewhere.
//     With `toward` and `frac` to that point of the way from the sea `to` to the sea or town next to it (D-301).
//   SetFleetTask {fleetId, task}       "guard", "raid" or "blockade".
//   MergeFleets {fleetId, intoFleetId} two fleets at the same place become one.
//   SplitFleet {fleetId, ships}        whole ships leave and form a fleet of their own there.
//   DisbandFleet {fleetId}             in an own Port only; nothing comes back.
// Finished ships join a fleet that lies in the Port, or form one. Every hour: fleets whose Port is no
// longer theirs put to sea, those in Port repair, those of fallen realms are gone, enemies meet.

import { realmCost, realmHours } from "../greatWorks.js";
import { FLEET_TASKS, fleetRoute, fleetSpeed, isZone, laneHours, moor, portLain, portOpen, seaBattleOf, shipCount, willFight } from "../fleets.js";
import { joinMen, leaveMen, settle } from "../veterans.js";
import { lanePoint, lyingAt, meetingAt, nextTo, sameSpot, shareFrom, sideBySide } from "../lanes.js";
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
  const cost = realmCost(rules, world, state, realmId, "force", shipCost(rules, ship));
  const res = state.realms[realmId].resources;
  const short = Object.keys(cost).filter((r) => (res[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} for ${name}`) : null;
}

function startNext(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const job = prov.slipway[0];
  if (!job || job.startedAt !== null) return;
  job.startedAt = draft.time;
  job.finishAt = draft.time + Math.round(realmHours(ctx.rules, ctx.world, draft, prov.owner, "force", shipHours(ctx.rules, job.ship, prov.buildings)) * MS_PER_HOUR);
  job.scheduleId = ctx.schedule(job.finishAt, "ShipDone", { provinceId: pid, jobId: job.id });
}

function applyBuild(draft, order, ctx) {
  const { provinceId: pid, ship, port } = order.payload;
  const prov = draft.provinces[pid];
  const cost = realmCost(ctx.rules, ctx.world, draft, prov.owner, "force", shipCost(ctx.rules, ship));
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

const newFleet = (ctx, owner, at, port, ships, task = "guard") => ({ id: ctx.nextId("fleet"), owner, at, port, ships, spot: null, lost: {}, task, move: null, prizes: null });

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
  const { fleetId, to, toward, frac } = order.payload;
  const { fleet, error } = ownFleet(state, ctx, fleetId);
  if (error) return error;
  if (!isZone(ctx.world, to) && !Object.hasOwn(state.provinces, to)) return reject("UnknownPlace", `Unknown place "${to}"`);
  if ((toward === undefined) !== (frac === undefined)) return reject("BadPayload", "A point of a sea route needs both toward and frac");
  if (toward !== undefined) {
    if (!(frac > 0 && frac < 1)) return reject("BadPayload", "frac must lie between 0 and 1");
    if (!nextTo(ctx.world, to, toward)) return reject("NoRoute", "There is no such sea route");
    const goal = lanePoint(ctx.world, { at: to, to: toward, f: frac }), here = lyingAt(fleet);
    if (here && Math.abs((shareFrom(here, goal.at, goal.to) ?? 9) - goal.f) < 1e-6) return reject("AlreadyThere", "The fleet is already there");
    return fleetRoute(ctx.rules, ctx.world, state, fleet, goal) ? null : reject("NoRoute", "No sea lane leads there");
  }
  if (!isZone(ctx.world, to) && !portOpen(ctx.rules, state, fleet.owner, to)) return reject("NoPort", "Fleets can only enter your own Ports and your allies'");
  if (!fleet.move && !fleet.spot && fleet.at === to) return reject("AlreadyThere", "The fleet is already there");
  return fleetRoute(ctx.rules, ctx.world, state, fleet, to) ? null : reject("NoRoute", "No sea lane leads there");
}

/** Start or change a voyage: the places still to come, the first of them now, and the point of a way after them where it ends, if any. */
export function setSail(draft, ctx, fleet, path, { retreat = false, stop = null, escorting = false } = {}) {
  fleet.move = { path: [...path], leg: null, stop, retreat, ...(escorting && { escorting }), scheduleId: null };
  nextLeg(draft, ctx, fleet);
}

/** The next stretch, from a place or from a point between two. */
function nextLeg(draft, ctx, fleet) {
  const { rules, world } = ctx;
  const { move, spot } = fleet;
  const from = { at: fleet.at, to: spot?.to ?? null, f: spot?.f ?? 0 };
  // The place it sails towards now. For the last stretch to a point: the end of that way beyond it.
  const to = move.path.length ? move.path[0]
    : from.to === null ? (move.stop.at === from.at ? move.stop.to : move.stop.at)
      : shareFrom(move.stop, from.at, from.to) > from.f ? from.to : from.at;
  // The Port may have closed, or fallen, since the voyage was planned.
  if (move.path.length && !isZone(world, to) && !portOpen(rules, draft, fleet.owner, to)) { fleet.move = null; if (spot) watch(draft, ctx, fleet); return; }
  move.path.shift();
  const start = from.to === null ? from.at : to === from.at ? from.to : from.at;
  const done = from.to === null ? 0 : to === from.at ? 1 - from.f : from.f;
  const ms = laneHours(rules, world, draft, fleetSpeed(rules, fleet.ships), start, to) * MS_PER_HOUR;
  if (start !== fleet.at) fleet.at = start;
  fleet.port = isZone(world, start) ? null : fleet.port ?? world.provinces[start].ports[to] ?? null;
  fleet.spot = null;
  begin(draft, ctx, fleet, { from: start, to, startedAt: done ? draft.time - done * ms : draft.time, arriveAt: Math.ceil(draft.time + (1 - done) * ms) });
}

function begin(draft, ctx, fleet, { from, to, startedAt, arriveAt }) {
  const { move } = fleet;
  const share = move.path.length ? null : shareFrom(move.stop, from, to);
  const stopAt = share === null ? null : Math.max(draft.time, Math.ceil(startedAt + share * (arriveAt - startedAt)));
  move.leg = { from, to, startedAt, arriveAt, stopAt };
  move.scheduleId = ctx.schedule(stopAt ?? arriveAt, "FleetArrived", { fleetId: fleet.id });
  watch(draft, ctx, fleet);
}

/** Look ahead: whom it will meet on the way it is on. Whether they fight is seen when they do (fleetsMeet). */
export function watch(draft, ctx, fleet) {
  for (const other of Object.values(draft.fleets)) {
    if (other.id === fleet.id || other.owner === fleet.owner) continue;
    const at = meetingAt(fleet, other, draft.time);
    if (at !== null) ctx.schedule(at, "FleetsMeet", { fleetId: fleet.id, otherId: other.id });
  }
}

/** Two fleets side by side between two places (D-301): if they are enemies who seek battle, they stop there and fight. */
function fleetsMeet(draft, item, ctx) {
  const pair = [draft.fleets[item.payload.fleetId], draft.fleets[item.payload.otherId]];
  const [a, b] = pair;
  if (!a || !b || !willFight(draft, a, b) || pair.some((f) => f.move?.retreat) || pair.every((f) => seaBattleOf(draft, f.id))) return;
  const point = sideBySide(ctx.world, a, b, draft.time);
  if (!point) return;
  const moves = pair.map((f) => f.move);
  pair.forEach((f, i) => {
    if (!moves[i]) return;
    ctx.cancel(moves[i].scheduleId);
    Object.assign(f, { at: point.at, port: null, spot: { to: point.to, f: point.f }, move: null });
  });
  seaContact(draft, ctx, point.at, a.move === null && moves[0] ? a.id : b.id);
  // Who was not held up sails on.
  pair.forEach((f, i) => {
    if (!moves[i] || !draft.fleets[f.id] || f.move || seaBattleOf(draft, f.id)) return;
    setSail(draft, ctx, f, moves[i].leg.stopAt === null ? [moves[i].leg.to, ...moves[i].path] : [], { stop: moves[i].stop });
  });
}

/** Where a MoveFleet order sends a fleet: a place, or a point of a way. */
const goalOf = (world, { to, toward, frac }) => (toward === undefined ? to : lanePoint(world, { at: to, to: toward, f: frac }));

function applyMove(draft, order, ctx) {
  const { fleetId, to, task } = order.payload;
  const fleet = draft.fleets[fleetId];
  if (task) fleet.task = task;
  const goal = goalOf(ctx.world, order.payload);
  const way = fleetRoute(ctx.rules, ctx.world, draft, fleet, goal);
  if (!fleet.move) setSail(draft, ctx, fleet, way.path, { stop: way.stop });
  else {
    const { leg } = fleet.move;
    const known = fleet.move.leg.stopAt === null && !way.back && (way.path.length || !way.stop || shareFrom(way.stop, leg.from, leg.to) === null);
    Object.assign(fleet.move, { path: way.path, stop: way.stop });
    if (!known) {
      ctx.cancel(fleet.move.scheduleId);
      if (way.back) {
        // About turn: the way back takes as long as it has sailed. A way begun from a point between two places began at no whole ms.
        fleet.at = leg.to;
        const arriveAt = Math.ceil(draft.time + (draft.time - leg.startedAt));
        begin(draft, ctx, fleet, { from: leg.to, to: leg.from, startedAt: arriveAt - (leg.arriveAt - leg.startedAt), arriveAt });
      } else begin(draft, ctx, fleet, leg);
    }
  }
  ctx.emit("FleetSailed", { realm: fleet.owner, fleetId, to: way.stop?.at ?? to, arriveAt: Math.ceil(draft.time + way.hours * MS_PER_HOUR) });
}

function fleetArrived(draft, item, ctx) {
  const fleet = draft.fleets[item.payload.fleetId];
  if (!fleet?.move || fleet.move.scheduleId !== item.id) return;
  const { leg, path, stop, retreat } = fleet.move;
  if (leg.stopAt !== null) Object.assign(fleet, { at: stop.at, port: null, spot: { to: stop.to, f: stop.f } });
  // A Port that closed on the way in: the fleet stays at sea.
  else if (isZone(ctx.world, leg.to) || portOpen(ctx.rules, draft, fleet.owner, leg.to)) moor(ctx.world, fleet, leg.to, leg.from);
  const { move } = fleet;
  fleet.move = null;
  if (isZone(ctx.world, fleet.at) && !retreat) {
    seaContact(draft, ctx, fleet.at, fleet.id);
    if (!draft.fleets[fleet.id] || fleet.move || seaBattleOf(draft, fleet.id)) return;
  }
  if (path.length || (stop && !fleet.spot)) {
    fleet.move = move;
    nextLeg(draft, ctx, fleet);
  } else if (fleet.spot) watch(draft, ctx, fleet);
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
  return !sameSpot(a.fleet, b.fleet) ? reject("NotTogether", "The fleets must lie at the same place")
    : portLain(ctx.world, a.fleet) !== portLain(ctx.world, b.fleet) ? reject("NotTogether", "The fleets lie in different Ports of the province") : null;
}

function applyMerge(draft, order, ctx) {
  const { fleetId, intoFleetId } = order.payload;
  const from = draft.fleets[fleetId];
  const into = draft.fleets[intoFleetId];
  joinMen(into, from);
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
  settle(fleet);
  for (const [id, n] of Object.entries(ships)) {
    const part = n / fleet.ships[id];
    const lost = part > 1 - EPS ? fleet.lost[id] ?? 0 : leaveMen(fleet, id, n, out) ?? (fleet.lost[id] ?? 0) * part;
    if (part > 1 - EPS && fleet.men?.[id]) (out.men ??= {})[id] = fleet.men[id];
    out.ships[id] = n;
    if (lost) out.lost[id] = lost;
    if (part > 1 - EPS) { delete fleet.ships[id]; delete fleet.lost[id]; }
    else {
      fleet.ships[id] -= n;
      if (fleet.lost[id]) fleet.lost[id] -= lost;
    }
  }
  settle(fleet);
  out.spot = fleet.spot && { ...fleet.spot };
  draft.fleets[out.id] = out;
  if (out.spot) watch(draft, ctx, out);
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
    settle(f);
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
  MoveFleet: { schema: { fleetId: ID, to: ID, toward: { ...ID, optional: true }, frac: { type: "number", optional: true }, task: { ...TASK, optional: true } }, validate: validateMove, apply: applyMove },
  SetFleetTask: { schema: { fleetId: ID, task: TASK }, validate: validateTask, apply: applyTask },
  MergeFleets: { schema: { fleetId: ID, intoFleetId: ID }, validate: validateMerge, apply: applyMerge },
  SplitFleet: { schema: { fleetId: ID, ships: { type: "counts" } }, validate: validateSplit, apply: applySplit },
  DisbandFleet: { schema: { fleetId: ID }, validate: validateDisband, apply: applyDisband },
};

export const FLEET_SCHEDULED = { ShipDone: shipDone, FleetArrived: fleetArrived, FleetsMeet: fleetsMeet };
