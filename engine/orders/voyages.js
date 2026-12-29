// Armies cross the sea (stage 4 of the naval layer, D-198 to D-201). Rules and state: engine/voyages.js.
//
//   Embark {armyId, provinceId, via?}  march to the Port from which it gets to that coast soonest, hire
//     ships there and cross. With stops (D-299) through them first; if the last one is a Port, from there. Paid when it has boarded. Any march order, or Halt, before that calls it off.
//   RedirectVoyage {armyId, provinceId}  an army at sea lands somewhere else.
// Boarded -> VoyageLeg from zone to zone -> the last leg includes the landing -> back in state.armies,
// where it fights whoever stands in the city, or whoever holds the coast road to that sea (D-222): then it
// stands at that point, in front of the fort if there is one.
//   Escorts: own fleets with the task "escort" that lie where the army leaves from sail with it.
//   Hostile fleets on guard, blockading or escorting sink part of an army that comes into their zone, or
//   lands from it, and turn it back to the nearest friendly coast, unless a friendly fleet is there to
//   fight them. While that battle lasts the army waits. An army turned back isn't attacked again.

import { comeAshore, isAshore } from "../ashore.js";
import { defendedFort, stormHours } from "../borderForts.js";
import { heldShore, isSea } from "../coasts.js";
import { atWar } from "../diplomacy.js";
import { commanderFate } from "../captives.js";
import { battleOf } from "../battles.js";
import { fleetRoute, fleetsIn, isZone, sailingTimes, seaBattleOf, coastHours } from "../fleets.js";
import { scaleHomes } from "../levies.js";
import { canEnter } from "../movement.js";
import { MS_PER_HOUR } from "../time.js";
import { boardingMs, canBoard, escortFights, hunters, landingHours, nearestShore, openShore, passage, planCrossing, planVoyage, seaWay, sunkShare } from "../voyages.js";
import { checkContact, dropSpentCompanies } from "./battles.js";
import { setSail, watch } from "./fleets.js";
import { depart, stopWaiting } from "./march.js";
import { VIA_FIELD, checkStops } from "./stops.js";
import { reject } from "./validate.js";

const SCHEMA = { armyId: { type: "id" }, provinceId: { type: "id" } };
const EMBARK_SCHEMA = { ...SCHEMA, via: VIA_FIELD };
const nameOf = (ctx, pid) => ctx.world.provinces[pid]?.name ?? pid;

function checkCoast(state, ctx, realm, pid) {
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  if (!ctx.world.seas.ofProvince[pid]) return reject("NoCoast", `${nameOf(ctx, pid)} has no coast`);
  if (!canEnter(state, realm, pid)) return reject("CannotEnter", `You are at peace with ${ctx.world.realms[state.provinces[pid].owner]?.name}: your armies can't land in ${nameOf(ctx, pid)}`);
  return null;
}

function validateEmbark(state, order, ctx) {
  const { armyId, provinceId: dest, via } = order.payload;
  if (Object.hasOwn(state.voyages, armyId)) return reject("AtSea", "This army is at sea already");
  if (!Object.hasOwn(state.armies, armyId)) return reject("UnknownArmy", `Unknown army "${armyId}"`);
  const army = state.armies[armyId];
  const realm = ctx.player.realmId;
  if (army.owner !== realm) return reject("NotOwner", `${armyId} is not your army`);
  if (army.role !== "field") return reject("NotFieldArmy", `${armyId} is a garrison`);
  if (battleOf(state, armyId)) return reject("InBattle", "This army is fighting a battle");
  if (army.move?.retreat) return reject("Retreating", "This army is retreating");
  const problem = checkCoast(state, ctx, realm, dest) ?? checkStops(state, ctx, realm, via);
  if (problem) return problem;
  if (!army.move && !army.road && army.location === dest && !via?.length) return reject("AlreadyThere", `${armyId} is already in ${nameOf(ctx, dest)}`);
  if (!planCrossing(ctx.rules, ctx.world, state, army, dest, { via })) return reject("NoPort", `No open Port of yours or your allies' from which this army could sail to ${nameOf(ctx, dest)}`);
  return tooPoor(state, ctx, army);
}

function tooPoor(state, ctx, army) {
  const cost = passage(ctx.rules, ctx.world, army);
  return (state.realms[army.owner].resources.gold ?? 0) < cost ? reject("NotEnoughResources", `Hiring ships costs ${cost} gold`) : null;
}

function applyEmbark(draft, order, ctx) {
  const { armyId, provinceId: dest, via } = order.payload;
  const army = draft.armies[armyId];
  const plan = planCrossing(ctx.rules, ctx.world, draft, army, dest, { via });
  callOff(draft, ctx, armyId);
  stopWaiting(ctx, army);
  if (plan.march) depart(draft, ctx, army, plan.march, { province: plan.port, via: plan.stops });
  draft.embarks[armyId] = { port: plan.port, dest, boardedAt: null, scheduleId: null };
  ctx.emit("ArmyEmbarkOrdered", { realm: army.owner, armyId, provinceId: army.location, port: plan.port, dest, etaAt: Math.ceil(plan.arriveAt) });
  if (!plan.march) startBoarding(draft, ctx, army);
}

/** Drop a crossing that hasn't sailed. True if there was one. */
export function callOff(draft, ctx, armyId) {
  const e = draft.embarks?.[armyId];
  if (!e) return false;
  if (e.scheduleId) ctx.cancel(e.scheduleId);
  delete draft.embarks[armyId];
  return true;
}

/** An army stands in a city at the end of its march: if ships were ordered here, it boards. */
export function startBoarding(draft, ctx, army) {
  const e = draft.embarks[army.id];
  if (!e) return;
  if (army.location !== e.port || army.move || army.road) { callOff(draft, ctx, army.id); return; }
  if (e.scheduleId || battleOf(draft, army.id)) return;
  e.boardedAt = Math.ceil(draft.time + boardingMs(ctx.rules, draft));
  e.scheduleId = ctx.schedule(e.boardedAt, "ArmyBoarded", { armyId: army.id });
}

/** Scheduled: everyone is on board, the ships are paid and leave. */
function armyBoarded(draft, item, ctx) {
  const { armyId } = item.payload;
  const e = draft.embarks[armyId];
  if (!e || e.scheduleId !== item.id) return;
  delete draft.embarks[armyId];
  const army = draft.armies[armyId];
  if (!army || army.move || army.road || army.location !== e.port) return;
  const { rules, world } = ctx;
  const way = canBoard(rules, world, draft, army.owner, e.port, true) && canEnter(draft, army.owner, e.dest) ? seaWay(rules, world, draft, army, e.port, e.dest) : null;
  const cost = passage(rules, world, army);
  const why = battleOf(draft, armyId) ? "battle" : !way ? "closed" : tooPoor(draft, ctx, army) ? "gold" : null;
  if (why) { ctx.emit("ArmyEmbarkFailed", { realm: army.owner, armyId, provinceId: e.port, dest: e.dest, reason: why }); return; }
  draft.realms[army.owner].resources.gold -= cost;
  delete draft.armies[armyId];
  army.forced = false;
  army.standing = null;
  const v = { id: armyId, owner: army.owner, army, from: e.port, dest: e.dest, at: e.port, path: way.path, leg: null, retreat: false, scheduleId: null };
  draft.voyages[armyId] = v;
  sailOn(draft, ctx, v);
  ctx.emit("ArmyEmbarked", { realm: v.owner, armyId, provinceId: v.from, dest: v.dest, cost, etaAt: Math.ceil(draft.time + (way.hours + way.land) * MS_PER_HOUR) });
}

/** The next stretch: to the next zone with its escort, or onto the coast. */
function sailOn(draft, ctx, v) {
  const { rules, world } = ctx;
  const speed = rules.sea.transport.speedKmh;
  const to = v.path.shift() ?? v.dest;
  const coast = isZone(world, to) ? (isZone(world, v.at) ? null : [to, v.at]) : [v.at, to];
  const sail = coast ? coastHours(rules, world, draft, speed, ...coast) : sailingTimes(rules, world, draft, v.owner, speed, v.at)[to].hours;
  const hours = sail + (isZone(world, to) ? 0 : landingHours(rules, world, draft, v.army, to, v.at));
  const leg = { from: v.at, to, startedAt: draft.time, arriveAt: Math.ceil(draft.time + hours * MS_PER_HOUR) };
  if (isZone(world, to) && !v.retreat) {
    for (const f of fleetsIn(draft, v.at).filter((x) => x.owner === v.owner && x.task === "escort" && !seaBattleOf(draft, x.id))) {
      if (f.spot) { // it lies on a way of this sea, not beside the army: it follows at its own speed
        const way = fleetRoute(rules, world, draft, f, to);
        if (way) setSail(draft, ctx, f, way.path, { escorting: true });
        continue;
      }
      f.move = { path: [], leg: { ...leg, stopAt: null }, stop: null, retreat: false, escorting: true, scheduleId: ctx.schedule(leg.arriveAt, "FleetArrived", { fleetId: f.id }) }; // it gets there first
      watch(draft, ctx, f);
    }
  }
  v.leg = leg;
  v.scheduleId = ctx.schedule(leg.arriveAt, "VoyageLeg", { armyId: v.id });
}

function voyageLeg(draft, item, ctx) {
  const v = draft.voyages[item.payload.armyId];
  if (!v || v.scheduleId !== item.id) return;
  const { to } = v.leg;
  v.leg = null;
  v.scheduleId = null;
  if (!isZone(ctx.world, to)) { land(draft, ctx, v); return; }
  v.at = to;
  if (!meetsHostiles(draft, ctx, v)) sailOn(draft, ctx, v);
}

/**
 * A province changes hands while ships are on their last stretch to it: a landing timed for a friendly Port
 * takes at least as long as one on an open shore now, through land that has become hostile, and the other way round (D-292). What is left of the walk to the
 * city grows or shrinks with it, so nobody jumps on the map.
 * @param {() => void} change  gives the province its new owner
 */
export function retimeLandings(draft, ctx, pid, change) {
  const msFor = (v) => landingHours(ctx.rules, ctx.world, draft, v.army, pid, v.leg.from, v.leg.startedAt) * MS_PER_HOUR;
  const coming = Object.values(draft.voyages).filter((v) => v.leg?.to === pid).map((v) => ({ v, was: msFor(v) }));
  change();
  for (const { v, was } of coming) {
    const now = msFor(v), left = v.leg.arriveAt - draft.time;
    if (now === was) continue;
    ctx.cancel(v.scheduleId);
    v.leg.arriveAt = Math.ceil(draft.time + (left > was ? left - was + now : (left * now) / was));
    v.scheduleId = ctx.schedule(v.leg.arriveAt, "VoyageLeg", { armyId: v.id });
  }
}

/** In a zone: does it have to wait for its escort's battle, or is it attacked? */
function meetsHostiles(draft, ctx, v) {
  if (v.retreat) return false;
  const foes = hunters(draft, v.at, v.owner);
  if (foes.length) { attacked(draft, ctx, v, foes); return true; }
  if (!escortFights(draft, v.at, v.owner)) return false;
  stop(ctx, v);
  return true;
}

function stop(ctx, v) {
  if (v.scheduleId) ctx.cancel(v.scheduleId);
  v.scheduleId = null;
  v.leg = null;
}

/** Hostile ships sink part of an army and turn the rest back. */
function attacked(draft, ctx, v, foes) {
  const share = sunkShare(ctx.rules, foes);
  const by = foes[0].owner;
  stop(ctx, v);
  for (const u of Object.keys(v.army.units)) {
    v.army.units[u] *= 1 - share;
    scaleHomes(v.army, u, 1 - share);
  }
  dropSpentCompanies(ctx.rules, v.army);
  const alive = Object.keys(v.army.units).length > 0;
  const to = alive ? turnBack(draft, ctx, v) : null;
  ctx.emit("ArmyIntercepted", { realm: v.owner, armyId: v.id, zoneId: v.at, by, fleets: foes.map((f) => f.id), sharePct: Math.round(share * 100), to });
  if (!to) lost(draft, ctx, v, { id: `${v.id}/sea_${draft.time}`, realm: by });
}

/** Sail to the nearest friendly coast; its id, or null if there is none. */
function turnBack(draft, ctx, v) {
  const shore = nearestShore(ctx.rules, ctx.world, draft, v.army, v.at);
  if (!shore) return null;
  Object.assign(v, { retreat: true, dest: shore.dest, path: shore.path });
  sailOn(draft, ctx, v);
  return shore.dest;
}

/**
 * An army on a coast with no way home by land is taken off by ship: beaten there, or its land closed by peace.
 * @returns {boolean} false if there is no friendly coast to go to
 */
export function takeOff(draft, ctx, army) {
  const pid = army.location;
  const beach = army.road && [army.road.a, army.road.b].find((id) => isSea(ctx.world, id));
  if (army.road && !beach) return false;
  let best = null;
  for (const z of beach ? [beach] : ctx.world.seas.ofProvince[pid] ?? []) {
    const shore = nearestShore(ctx.rules, ctx.world, draft, army, z, pid);
    if (shore && (!best || shore.hours < best.hours)) best = { ...shore, path: [z, ...shore.path] };
  }
  if (!best) return false;
  stopWaiting(ctx, army);
  callOff(draft, ctx, army.id);
  delete draft.armies[army.id];
  Object.assign(army, { move: null, road: null, raiding: false, forced: false, standing: null });
  const v = { id: army.id, owner: army.owner, army, from: pid, dest: best.dest, at: pid, path: best.path, leg: null, retreat: true, scheduleId: null };
  draft.voyages[army.id] = v;
  sailOn(draft, ctx, v);
  ctx.emit("ArmyTakenOff", { realm: army.owner, armyId: army.id, provinceId: pid, to: best.dest });
  return true;
}

function lost(draft, ctx, v, foe) {
  stop(ctx, v);
  delete draft.voyages[v.id];
  ctx.emit("ArmyLostAtSea", { realm: v.owner, armyId: v.id, zoneId: v.at, by: foe?.realm ?? null });
  commanderFate(draft, ctx, v.army, "destroyed", foe);
}

/** Ashore. If the land is closed to it by now, it sails to the nearest friendly coast. */
function land(draft, ctx, v) {
  const { dest, army } = v;
  const held = heldShore(ctx.world, draft, v.owner, dest, v.at);
  if (!canEnter(draft, v.owner, dest)) {
    const to = turnBack(draft, ctx, v);
    if (to) ctx.emit("VoyageDiverted", { realm: v.owner, armyId: v.id, provinceId: dest, to });
    else lost(draft, ctx, v, null);
    return;
  }
  const shore = openShore(ctx.rules, draft, v.owner, dest);
  delete draft.voyages[v.id];
  army.location = dest;
  if (held) army.road = held;
  const fort = held && defendedFort(draft, held, draft.provinces[dest].owner);
  if (shore) army.ashore = comeAshore(ctx.rules, ctx.world, draft, v.owner, dest, fort ? stormHours(ctx.rules, draft, fort.level) * MS_PER_HOUR : 0);
  draft.armies[army.id] = army;
  ctx.emit("ArmyLanded", { realm: v.owner, armyId: v.id, provinceId: dest, owner: draft.provinces[dest].owner, shore, hostile: atWar(draft, v.owner, draft.provinces[dest].owner), ...(held && { road: { ...held } }) });
  checkContact(draft, ctx, held ? { province: dest, road: held } : { province: dest }, army.id);
}

function validateRedirect(state, order, ctx) {
  const { armyId, provinceId: dest } = order.payload;
  if (!Object.hasOwn(state.voyages, armyId)) return reject("NotAtSea", "This army is not at sea");
  const v = state.voyages[armyId];
  if (v.owner !== ctx.player.realmId) return reject("NotOwner", `${armyId} is not your army`);
  if (v.retreat) return reject("Retreating", "These ships are turning back");
  if (v.dest === dest) return reject("AlreadyThere", `The army is sailing to ${nameOf(ctx, dest)} already`);
  return checkCoast(state, ctx, v.owner, dest) ?? (planVoyage(ctx.rules, ctx.world, state, v, dest) ? null : reject("NoRoute", "No sea lane leads there"));
}

function applyRedirect(draft, order, ctx) {
  const { armyId, provinceId: dest } = order.payload;
  const v = draft.voyages[armyId];
  const plan = planVoyage(ctx.rules, ctx.world, draft, v, dest);
  Object.assign(v, { dest, path: plan.path });
  if (v.leg && !isZone(ctx.world, v.leg.to)) {
    // Back from the shore first: as long as it has been on its way there.
    ctx.cancel(v.scheduleId);
    v.leg = { from: v.leg.to, to: v.at, startedAt: draft.time, arriveAt: Math.ceil(draft.time + plan.back) };
    v.scheduleId = ctx.schedule(v.leg.arriveAt, "VoyageLeg", { armyId });
  }
  ctx.emit("VoyageRedirected", { realm: v.owner, armyId, dest, etaAt: Math.ceil(draft.time + plan.hours * MS_PER_HOUR) });
}

/** Economy-tick system, after the fleets have met: fallen realms, armies that waited, and those attacked while they land. */
export function voyageTick(draft, ctx) {
  if (!ctx.world) return;
  for (const a of Object.values(draft.armies)) if (a.ashore && !isAshore(draft, a)) delete a.ashore;
  for (const [id, e] of Object.entries(draft.embarks)) {
    const a = draft.armies[id];
    if (!a || (a.move ? a.move.dest !== e.port : a.location !== e.port)) callOff(draft, ctx, id);
    else if (!a.move) startBoarding(draft, ctx, a); // after a battle in the Port
  }
  for (const v of Object.values(draft.voyages)) {
    if (draft.realms[v.owner].status !== "active") { stop(ctx, v); delete draft.voyages[v.id]; continue; }
    const landing = v.leg && !isZone(ctx.world, v.leg.to);
    if (v.leg && !landing) continue;
    if (!meetsHostiles(draft, ctx, v) && !v.leg) sailOn(draft, ctx, v);
  }
}

export const VOYAGE_ORDERS = {
  Embark: { schema: EMBARK_SCHEMA, validate: validateEmbark, apply: applyEmbark },
  RedirectVoyage: { schema: SCHEMA, validate: validateRedirect, apply: applyRedirect },
};
export const VOYAGE_SCHEDULED = { ArmyBoarded: armyBoarded, VoyageLeg: voyageLeg };
