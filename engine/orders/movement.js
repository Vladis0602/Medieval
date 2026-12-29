// Movement orders (M5, GDD §9, D-093, D-097): Move, Redirect and Halt, the scheduled
// ArmyArrived that moves an army along its route, and RoadMeet, when hostile armies on the same
// road reach each other.
//
// ForceMarch and StopForceMarch (D-177) set army.forced: it hurries where it can (engine/forced.js) until
// this march ends: it arrives, halts, meets an enemy or has to retreat. Given to a standing army, it is
// for its next march.
//
// Move and Redirect may carry `arriveAt`: the army then waits where it is (a marching one halts) and
// leaves just in time (D-171). `army.wait = {target, route, leaveAt, arriveAt, scheduleId}` is that
// plan; the scheduled DepartureDue starts the march. While it waits it is an army like any other that
// stands there; any new march (an order, a retreat) replaces the plan and Halt drops it.
//
// A moving army has `army.move = {dest, path, point, leg}` (engine/orders/march.js). The leg is
// the stretch of road it is on: from province `a` to province `b`, its position going from
// fromFrac to toFrac (0 = at a, 1 = at b) between startAt and endAt. `army.location` stays the
// province it left until it reaches a city or halts. A halted army has `army.road = {a, b, f}` and
// counts as in the province on its side of the border (D-097).
//   Each step's time is fixed when the army starts it, from the season and roads at that moment
//   (developer's choice); the route itself is chosen by the fastest total time when ordered.
//   If the next province can no longer be entered when the army gets there, it stops.

import { reject } from "./validate.js";
import { straitClosed } from "../blockades.js";
import { isSea, portName, roadBetween } from "../coasts.js";
import { canEnter, planDeparture, planMove, standingAt } from "../movement.js";
import { battleOf } from "../battles.js";
import { placeName } from "../fleets.js";
import { armyProvince } from "../supply.js";
import { ROAD_EPS, legFraction, samePoint, pointSide, canonPoint, motionSig } from "../roads.js";
import { depart, startNext, stopWaiting, targetProvince, scheduleMeetings, retimeLeg } from "./march.js";
import { checkContact } from "./battles.js";
import { callOff, startBoarding } from "./voyages.js";

export { legFraction };

/** Most stops a player can set on the way (D-275): it only keeps orders short. */
const MAX_STOPS = 20;
const MOVE_SCHEMA = {
  armyId: { type: "id" },
  provinceId: { type: "id" },
  toward: { type: "id", optional: true },
  frac: { type: "number", min: 0, max: 1, optional: true },
  arriveAt: { type: "number", min: 0, optional: true },
  via: { type: "ids", maxItems: MAX_STOPS, optional: true },
};
const ARMY_SCHEMA = { armyId: { type: "id" } };

/** The order's own field army, or a rejection. */
export function ownArmy(state, ctx, id) {
  if (Object.hasOwn(state.voyages ?? {}, id)) return { error: reject("AtSea", "This army is at sea") };
  if (!Object.hasOwn(state.armies, id)) return { error: reject("UnknownArmy", `Unknown army "${id}"`) };
  const army = state.armies[id];
  if (army.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your army`) };
  if (army.role !== "field") return { error: reject("NotFieldArmy", `${id} is a garrison`) };
  if (battleOf(state, id)) return { error: reject("InBattle", "This army is fighting a battle: it can't leave until the battle ends (it retreats on its own if it breaks)") };
  return { army };
}

/** The order's target: a city, or a point on the road from provinceId toward a neighbour. */
function targetOf(payload) {
  const { provinceId, toward, frac, via } = payload;
  return { province: provinceId, ...((toward !== undefined || frac !== undefined) && { toward, frac }), ...(via?.length && { via }) };
}

const provName = (ctx, pid) => placeName(ctx.world, pid);

function checkTarget(state, ctx, army, target) {
  const pid = target.province;
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  if (target.toward === undefined && target.frac !== undefined) return reject("BadOrder", "frac needs toward");
  if (target.toward !== undefined || target.frac !== undefined) {
    if (target.frac === undefined) return reject("BadOrder", "toward needs frac");
    if (!roadBetween(ctx.world, pid, target.toward) || portName(ctx.world.provinces[pid], target.toward) !== target.toward) {
      return reject("NoRoad", `No road from ${provName(ctx, pid)} to ${provName(ctx, target.toward)}`);
    }
    if (isSea(ctx.world, target.toward) && target.frac >= 0.5) return reject("AtSea", `The road from ${provName(ctx, pid)} ends at the shore`);
    if (target.frac <= ROAD_EPS || target.frac >= 1 - ROAD_EPS) return reject("BadOrder", "frac must be between the two cities");
    if (army.road && !army.move && samePoint(army.road, { a: pid, b: target.toward, f: target.frac })) {
      return reject("AlreadyThere", `${army.id} is already there`);
    }
  } else if (!army.move && !army.road && pid === army.location && !target.via) {
    return reject("AlreadyThere", `${army.id} is already in ${provName(ctx, pid)}`);
  }
  const dest = targetProvince(target);
  for (const stop of [...(target.via ?? []), dest]) {
    if (!Object.hasOwn(state.provinces, stop)) return reject("UnknownProvince", `Unknown province "${stop}"`);
    if (canEnter(state, army.owner, stop)) continue;
    const owner = state.provinces[stop].owner;
    return reject("CannotEnter", `You are at peace with ${ctx.world.realms[owner]?.name ?? owner}: your armies can't enter ${provName(ctx, stop)}`);
  }
  if (!planMove(ctx.rules, ctx.world, state, army, state.time, target)) {
    if (planMove(ctx.rules, ctx.world, { ...state, fleets: {} }, army, state.time, target)) return reject("StraitClosed", `Hostile ships close the strait on the way to ${provName(ctx, dest)}. Beat them at sea first`);
    return reject("NoRoute", `No way to ${provName(ctx, dest)}: every route crosses the land of a realm you are at peace with`);
  }
  return null;
}

function validateMove(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (army.move) return reject("AlreadyMoving", `${army.id} is already moving; redirect it instead`);
  return checkTarget(state, ctx, army, targetOf(order.payload));
}

function validateRedirect(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (!army.move) return reject("NotMoving", `${army.id} is not moving; give it a Move order`);
  return checkTarget(state, ctx, army, targetOf(order.payload));
}

/** With `arriveAt` in the order: wait here until it is time to go. False: it has to go at once. */
function waited(draft, order, ctx, army, target) {
  const { arriveAt } = order.payload;
  return arriveAt !== undefined && waitToArrive(draft, ctx, army, target, arriveAt);
}

/** Wait here and leave just in time to arrive at `arriveAt`. False: it has to go at once. */
function waitToArrive(draft, ctx, army, target, arriveAt) {
  const { forced } = army;
  const planned = () => planDeparture(ctx.rules, ctx.world, draft, army, draft.time, target, arriveAt);
  if (planned().leaveAt <= draft.time) return false;
  stopWaiting(ctx, army);
  callOff(draft, ctx, army.id);
  if (army.move) halt(draft, ctx, army);
  if (battleOf(draft, army.id)) return true; // it halted beside an enemy
  army.forced = forced; // the halt is part of the plan
  const { leaveAt, plan } = planned(); // from where it stands now
  army.wait = { target, route: plan.path, leaveAt, arriveAt, scheduleId: ctx.schedule(leaveAt, "DepartureDue", { armyId: army.id }) };
  ctx.emit("ArmyWaiting", { realm: army.owner, armyId: army.id, provinceId: army.location, dest: targetProvince(target), leaveAt, etaAt: arriveAt, ...roadField(target) });
  return true;
}

/** Scheduled: a waiting army leaves now, if it still can. */
function departureDue(draft, item, ctx) {
  const army = draft.armies[item.payload.armyId];
  if (army?.wait?.scheduleId !== item.id) return; // new orders, merged or gone
  const { target } = army.wait;
  army.wait = null;
  const dest = targetProvince(target);
  const fighting = Boolean(battleOf(draft, army.id));
  if (fighting || checkTarget(draft, ctx, army, target)) {
    army.forced = false;
    ctx.emit("ArmyMoveBlocked", { realm: army.owner, armyId: army.id, provinceId: army.location, blockedAt: dest, dest, ...(fighting && { reason: "battle" }) });
    return;
  }
  setOut(draft, ctx, army, target);
}

function applyMove(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const target = targetOf(order.payload);
  if (!waited(draft, order, ctx, army, target)) setOut(draft, ctx, army, target);
}

/** A standing army starts its march. */
function setOut(draft, ctx, army, target) {
  const from = army.location;
  const plan = planMove(ctx.rules, ctx.world, draft, army, draft.time, target);
  depart(draft, ctx, army, plan, target);
  ctx.emit("ArmyMoveOrdered", { realm: army.owner, armyId: army.id, from, dest: army.move.dest, route: plan.path, etaAt: plan.arriveAt, ...roadField(target) });
}

function applyRedirect(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const target = targetOf(order.payload);
  if (waited(draft, order, ctx, army, target)) return;
  const before = army.move.leg;
  const plan = planMove(ctx.rules, ctx.world, draft, army, draft.time, target);
  depart(draft, ctx, army, plan, target);
  const leg = army.move?.leg;
  const turnedBack = Boolean(leg && before && leg.a === before.a && leg.toFrac < leg.fromFrac && before.toFrac > before.fromFrac);
  ctx.emit("ArmyRedirected", { realm: army.owner, armyId: army.id, dest: army.move.dest, route: plan.path, etaAt: plan.arriveAt, turnedBack, ...roadField(target) });
}

const roadField = (t) => (t.toward === undefined ? {} : { road: { a: t.province, b: t.toward, f: t.frac } });

function validateHalt(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (!army.move && !army.wait && !state.embarks?.[army.id]) return reject("NotMoving", `${army.id} is not moving`);
  if (army.move && !canEnter(state, army.owner, armyProvince(army, state.time))) return reject("ClosedLand", "This army is crossing land you are at peace with: it can't stop here");
  return null;
}

/** Halt: the army stops where it is; between two cities it holds the road there (D-097). */
function applyHalt(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  army.forced = false;
  callOff(draft, ctx, army.id);
  if (army.move) { halt(draft, ctx, army); return; }
  stopWaiting(ctx, army);
  ctx.emit("ArmyHalted", { realm: army.owner, armyId: army.id, provinceId: army.location, road: army.road && { ...army.road } });
}

function halt(draft, ctx, army) {
  const { road, location } = standingAt(army, draft.time);
  ctx.cancel(army.move.scheduleId);
  if (!road) {
    army.move = null;
    army.forced = false;
    army.location = location;
    ctx.emit("ArmyHalted", { realm: army.owner, armyId: army.id, provinceId: army.location, road: null });
    checkContact(draft, ctx, { province: army.location }, army.id);
    return;
  }
  haltOnRoad(draft, ctx, army, road);
  ctx.emit("ArmyHalted", { realm: army.owner, armyId: army.id, provinceId: army.location, road: { ...army.road } });
  settleOnRoad(draft, ctx, army);
}

/** Put an army at a road point, standing. */
function haltOnRoad(draft, ctx, army, point) {
  army.move = null;
  army.forced = false;
  army.road = { a: point.a, b: point.b, f: point.f };
  army.location = pointSide(point);
}

/** After an army stops on a road: fight anyone hostile already there, plan its meetings. */
function settleOnRoad(draft, ctx, army) {
  if (checkContact(draft, ctx, { province: army.location, road: army.road }, army.id)) return;
  scheduleMeetings(draft, ctx, army);
}

/**
 * Scheduled end of a leg. At a city the army enters the province: if it meets hostile troops
 * there (or its own realm's battle), it stops and fights (D-096); otherwise it starts its next
 * step or stops. A leg that ends between two cities halts the army on the road (D-097).
 */
function armyArrived(draft, item, ctx) {
  const army = draft.armies[item.payload.armyId];
  if (!army?.move || army.move.scheduleId !== item.id) return; // redirected, halted, merged or gone
  const { leg } = army.move;
  if (leg.toFrac > 0 && leg.toFrac < 1) {
    haltOnRoad(draft, ctx, army, { a: leg.a, b: leg.b, f: leg.toFrac });
    ctx.emit("ArmyArrived", { realm: army.owner, armyId: army.id, provinceId: army.location, final: true, road: { ...army.road } });
    settleOnRoad(draft, ctx, army);
    return;
  }
  const here = leg.toFrac === 1 ? leg.b : leg.a;
  army.location = here;
  const move = army.move;
  const final = !move.path.length && !move.point;
  ctx.emit("ArmyArrived", { realm: army.owner, armyId: army.id, provinceId: here, final });
  army.move = null; // standing in the city while contact is checked
  if (checkContact(draft, ctx, { province: here }, army.id)) {
    army.forced = false;
    if (!final) ctx.emit("ArmyStopped", { realm: army.owner, armyId: army.id, provinceId: here, dest: move.dest, reason: "battle" });
    return;
  }
  if (final) { army.forced = false; startBoarding(draft, ctx, army); return; }
  army.move = move;
  const next = move.path[0] ?? move.point.b;
  const nextSide = move.path.length ? next : pointSide(move.point);
  const strait = !move.passage && straitClosed(ctx.rules, ctx.world, draft, army.owner, here, next);
  if (strait || (!move.passage && !canEnter(draft, army.owner, nextSide))) {
    ctx.emit("ArmyMoveBlocked", { realm: army.owner, armyId: army.id, provinceId: here, blockedAt: nextSide, dest: move.dest, ...(strait && { strait }) });
    army.move = null;
    army.forced = false;
    return;
  }
  startNext(draft, ctx, army, here);
}

/**
 * Scheduled meeting of two hostile armies on a road (D-097): if neither has changed course since
 * it was planned, both stop where they meet and fight there. The one that was marching attacks;
 * if both were, the one that set out last.
 */
function roadMeet(draft, item, ctx) {
  const { x, y, sx, sy, point } = item.payload;
  const ax = draft.armies[x];
  const ay = draft.armies[y];
  if (!ax || !ay || motionSig(ax) !== sx || motionSig(ay) !== sy) return;
  const attacker = attackerOf(ax, ay);
  for (const army of [ax, ay]) {
    if (!army.move) continue;
    const dest = army.move.dest;
    ctx.cancel(army.move.scheduleId);
    haltOnRoad(draft, ctx, army, point);
    ctx.emit("ArmyStopped", { realm: army.owner, armyId: army.id, provinceId: army.location, dest, reason: "battle", road: { ...army.road } });
  }
  for (const army of [ax, ay]) if (!army.move && samePoint(army.road, point)) army.road = { ...canonPoint(point) };
  checkContact(draft, ctx, { province: pointSide(point), road: canonPoint(point) }, attacker.id);
  for (const army of [ax, ay]) if (draft.armies[army.id] && !battleOf(draft, army.id) && army.road) scheduleMeetings(draft, ctx, army);
}

function attackerOf(p, q) {
  if (Boolean(p.move) !== Boolean(q.move)) return p.move ? p : q;
  const sp = p.move?.leg.startAt ?? 0;
  const sq = q.move?.leg.startAt ?? 0;
  if (sp !== sq) return sp > sq ? p : q;
  return p.id > q.id ? p : q;
}

function validateForced(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  return army.forced ? reject("AlreadyForced", `${army.id} is on a forced march already`) : null;
}

function validateStopForced(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  return army.forced ? null : reject("NotForced", `${army.id} is not on a forced march`);
}

/** An army that is faster or slower from now on: its march under way, or planned for later, is timed anew. */
export function retimeMarch(draft, ctx, army) {
  if (army.move) retimeLeg(draft, ctx, army);
  else if (army.wait) {
    const { target, arriveAt } = army.wait;
    if (!waitToArrive(draft, ctx, army, target, arriveAt)) setOut(draft, ctx, army, target);
  }
}

/** The army hurries from now on, or stops hurrying: a march under way, or planned for later, is timed anew. */
function setForced(on) {
  return (draft, order, ctx) => {
    const army = draft.armies[order.payload.armyId];
    army.forced = on;
    ctx.emit("ArmyForcedMarch", { realm: army.owner, armyId: army.id, forced: on, provinceId: army.location });
    retimeMarch(draft, ctx, army);
  };
}

export const MOVEMENT_ORDERS = {
  ForceMarch: { schema: ARMY_SCHEMA, validate: validateForced, apply: setForced(true) },
  StopForceMarch: { schema: ARMY_SCHEMA, validate: validateStopForced, apply: setForced(false) },
  Move: { schema: MOVE_SCHEMA, validate: validateMove, apply: applyMove },
  Redirect: { schema: MOVE_SCHEMA, validate: validateRedirect, apply: applyRedirect },
  Halt: { schema: ARMY_SCHEMA, validate: validateHalt, apply: applyHalt },
};

export const MOVEMENT_SCHEDULED = { ArmyArrived: armyArrived, RoadMeet: roadMeet, DepartureDue: departureDue };
