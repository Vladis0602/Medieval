// Putting an army on the road (M5, D-093, D-096, D-097): the step-by-step march shared by the
// Move, Redirect and Halt orders (engine/orders/movement.js) and by retreats after a battle
// (engine/orders/battles.js). Each step's time is fixed when the army starts it, from the season
// and roads at that moment; the scheduled ArmyArrived ends the step.
//
// army.move = {dest, path, point, via, leg, scheduleId, retreat?, passage?}: `via` the player's stops still ahead (engine/stops.js), `leg` is the stretch of road it is
// on now, `path` the cities to enter after it, and `point` (road targets only) the last stretch
// from the last city onto the road, {a, b, f}. A leg that ends between two cities halts the army
// there (army.road). Whenever an army's motion changes, the meetings with hostile armies on its
// road are scheduled again (RoadMeet).

import { armyLinkHours, armyStarts, canEnter, goesHome, nearestHome } from "../movement.js";
import { seasonAt } from "../seasons.js";
import { meetingsOf, motionSig, pointSide } from "../roads.js";
import { stopsAhead } from "../stops.js";
import { armyProvince } from "../supply.js";
import { MS_PER_HOUR } from "../time.js";
import { callOff, takeOff } from "./voyages.js";

/**
 * An army on the road starts or stops hurrying (army.forced, D-177): the rest of the stretch it is on
 * is timed anew from here, on the same way. Its later stretches are timed when it starts them.
 */
export function retimeLeg(draft, ctx, army) {
  const { leg, scheduleId } = army.move;
  const { f } = position(army, draft.time);
  ctx.cancel(scheduleId);
  startLeg(draft, ctx, army, leg.a, leg.b, f, leg.toFrac);
}

/** Give an army its current leg, schedule the leg's end and its meetings on that road. */
function setLeg(draft, ctx, army, leg) {
  army.move.leg = leg;
  army.move.scheduleId = ctx.schedule(leg.endAt, "ArmyArrived", { armyId: army.id });
  scheduleMeetings(draft, ctx, army);
}

/**
 * Put the army on the road a → b from share `from` to share `to`, timed now (season and roads at
 * this moment).
 */
function startLeg(draft, ctx, army, a, b, from = 0, to = 1) {
  const season = seasonAt(ctx.rules.terrain, draft.time, ctx.world.scenario.startSeason);
  const hours = armyLinkHours(ctx.rules, ctx.world, draft, army, a, b, season) * Math.abs(to - from);
  setLeg(draft, ctx, army, { a, b, fromFrac: from, toFrac: to, startAt: draft.time, endAt: Math.ceil(draft.time + hours * MS_PER_HOUR) });
}

/**
 * Start an army on a plan from engine/movement.js planMove, wherever it is now: in a city, halted
 * on a road, or moving (its old leg's arrival is cancelled first).
 * @param {any} draft
 * @param {any} ctx
 * @param {any} army
 * @param {{path: string[], arriveAt: number, startAt: number, point: {a: string, b: string, f: number}|null, direct: boolean}} plan
 * @param {import("../movement.js").MoveTarget} target
 * @param {object} [extra]  more fields for army.move (e.g. {retreat: true})
 */
export function depart(draft, ctx, army, plan, target, extra = {}) {
  const now = draft.time;
  const here = position(army, now);
  if (army.move?.scheduleId) ctx.cancel(army.move.scheduleId);
  stopWaiting(ctx, army);
  callOff(draft, ctx, army.id);
  // A way home out of closed land may cross any land (engine/movement.js homeward, D-139).
  const passage = goesHome(draft, army, targetProvince(target)) ? { passage: true } : {};
  if (extra.retreat) army.forced = false;
  army.road = null;
  army.move = { dest: targetProvince(target), path: [], point: null, via: extra.retreat ? [] : target.via ?? [], leg: null, scheduleId: null, ...passage, ...extra };
  if (plan.direct) {
    // Already on the target's road: walk straight along it to the point.
    const goal = here.a === target.province ? target.frac : 1 - target.frac;
    return setLeg(draft, ctx, army, { a: here.a, b: here.b, fromFrac: here.f, toFrac: goal, startAt: now, endAt: Math.ceil(plan.arriveAt) });
  }
  const [first, ...rest] = plan.path;
  army.move.path = rest;
  army.move.point = plan.point;
  if (here.city) army.move.via = stopsAhead(army.move.via, null, here.a);
  if (here.city) return startNext(draft, ctx, army, first);
  // On a road: walk to the end the route leaves from, at the speed it has there.
  setLeg(draft, ctx, army, { a: here.a, b: here.b, fromFrac: here.f, toFrac: first === here.b ? 1 : 0, startAt: now, endAt: Math.ceil(plan.startAt) });
}

/** Drop a march that was to start later (army.wait, D-171). */
export function stopWaiting(ctx, army) {
  if (!army.wait) return;
  ctx.cancel(army.wait.scheduleId);
  army.wait = null;
}

/** The province a target belongs to: its city, or the side of the road point. */
export function targetProvince(target) {
  return target.toward === undefined ? target.province : pointSide({ a: target.province, b: target.toward, f: target.frac });
}

/**
 * Standing in city `here` with army.move.path/point set: start the next step (to the next city,
 * or onto the road to the point). Returns false if there is nothing left to do.
 */
export function startNext(draft, ctx, army, here) {
  const next = army.move.path.shift();
  if (next !== undefined) {
    startLeg(draft, ctx, army, here, next);
    return true;
  }
  const point = army.move.point;
  if (!point) return false;
  army.move.point = null;
  startLeg(draft, ctx, army, here, point.b, 0, point.f);
  return true;
}

/**
 * Where an army is now: in a city ({city, a: city}), or on a road a → b at share f.
 * @returns {{city: boolean, a: string, b?: string, f?: number}}
 */
export function position(army, time) {
  if (army.road) return { city: false, a: army.road.a, b: army.road.b, f: army.road.f };
  const leg = army.move?.leg;
  if (!leg) return { city: true, a: army.location };
  const span = leg.endAt - leg.startAt;
  const k = span > 0 ? Math.min(1, Math.max(0, (time - leg.startAt) / span)) : 1;
  return { city: false, a: leg.a, b: leg.b, f: leg.fromFrac + (leg.toFrac - leg.fromFrac) * k };
}

/**
 * Economy-tick system: no army stays in land closed to it (D-273), e.g. where a third realm has just taken the
 * province it stood in. Those who fight, and those on their way home already, are left alone.
 */
export function closedLandTick(draft, ctx) {
  if (!ctx.world) return;
  const fighting = new Set(Object.values(draft.battles).flatMap((b) => [...b.sides.a.armies, ...b.sides.b.armies]));
  for (const army of Object.values(draft.armies)) if (army.role === "field" && !army.move?.passage && !fighting.has(army.id)) sendHome(draft, ctx, army);
}

/** Schedule this army's meetings with hostile armies on its road (D-097); `only`: with some of them. */
export function scheduleMeetings(draft, ctx, army, only = () => true) {
  for (const m of meetingsOf(draft, army, draft.time)) {
    if (!only(m.other)) continue;
    ctx.schedule(Math.ceil(m.at), "RoadMeet", {
      x: army.id, y: m.other.id, sx: motionSig(army), sy: motionSig(m.other), point: m.point,
    });
  }
}

/** An army in land closed to it, or on the road into it, marches to its realm's nearest province; by ship if it would have to cross a third realm's land. */
export function sendHome(draft, ctx, army) {
  const leg = army.move?.leg;
  const heading = leg ? pointSide({ a: leg.a, b: leg.b, f: leg.toFrac }) : null;
  const here = armyProvince(army, draft.time);
  const open = (pid) => pid === null || canEnter(draft, army.owner, pid);
  if (open(here) && open(heading)) return;
  army.raiding = false;
  army.forced = false;
  const best = nearestHome(ctx.rules, ctx.world, draft, army, armyStarts(ctx.rules, ctx.world, draft, army, draft.time));
  if ((!best || best.trespass) && !army.move && !army.road && takeOff(draft, ctx, army)) return;
  if (!best) return;
  depart(draft, ctx, army, { ...best, point: null, direct: false }, { province: best.dest });
  ctx.emit("ArmySentHome", { realm: army.owner, armyId: army.id, from: here, dest: best.dest, route: best.path, etaAt: best.arriveAt });
}
