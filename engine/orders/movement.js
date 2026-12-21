// Movement orders (M5, GDD §9, D-093): Move and Redirect, and the scheduled ArmyArrived that
// moves an army into the next province of its route.
//
// A moving army has `army.move = {dest, path, leg}`. The leg is the link it is on: from province
// `a` to province `b`, its position going from fromFrac to toFrac (0 = at a, 1 = at b) between
// startAt and endAt. A normal step is 0 → 1; a redirected army can turn back (f → 0) or go on
// (f → 1). `army.location` stays the province it left until the leg ends. `path` holds the
// provinces after the leg's end, in order.
//   Each step's time is fixed when the army starts it, from the season and roads at that moment
//   (developer's choice); the route itself is chosen by the fastest total time when ordered.
//   If the next province can no longer be entered when the army gets there, it stops.

import { reject } from "./validate.js";
import { findRoute, canEnter, armyLinkHours } from "../movement.js";
import { seasonAt } from "../economy.js";
import { MS_PER_HOUR } from "../time.js";

const MOVE_SCHEMA = { armyId: { type: "id" }, provinceId: { type: "id" } };

/** The order's own field army, or a rejection. */
function ownArmy(state, ctx, id) {
  if (!Object.hasOwn(state.armies, id)) return { error: reject("UnknownArmy", `Unknown army "${id}"`) };
  const army = state.armies[id];
  if (army.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your army`) };
  if (army.role !== "field") return { error: reject("NotFieldArmy", `${id} is a garrison`) };
  return { army };
}

/** Where a moving army is on its leg at `time`, as a fraction from a (0) to b (1). */
export function legFraction(leg, time) {
  const span = leg.endAt - leg.startAt;
  const k = span > 0 ? Math.min(1, Math.max(0, (time - leg.startAt) / span)) : 1;
  return leg.fromFrac + (leg.toFrac - leg.fromFrac) * k;
}

/**
 * Where an army can start a new route from at `time`: its province if it stands still, or both
 * ends of its current link if it is moving (back, or on), with the time to reach each.
 * @param {any} army
 * @param {number} time
 * @returns {{province: string, at: number}[]}
 */
export function routeStarts(army, time) {
  if (!army.move) return [{ province: army.location, at: time }];
  const { leg } = army.move;
  const f = legFraction(leg, time);
  const msPerFrac = (leg.endAt - leg.startAt) / Math.abs(leg.toFrac - leg.fromFrac || 1);
  return [{ province: leg.a, at: time + f * msPerFrac }, { province: leg.b, at: time + (1 - f) * msPerFrac }];
}

function checkDest(state, ctx, army, pid) {
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  const name = ctx.world.provinces[pid]?.name ?? pid;
  if (!canEnter(state, army.owner, pid)) {
    const owner = state.provinces[pid].owner;
    return reject("CannotEnter", `You are at peace with ${ctx.world.realms[owner]?.name ?? owner}: your armies can't enter ${name}`);
  }
  if (!findRoute(ctx.rules, ctx.world, state, army, routeStarts(army, state.time), pid)) {
    return reject("NoRoute", `No way to ${name}: every route crosses the land of a realm you are at peace with`);
  }
  return null;
}

function validateMove(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (army.move) return reject("AlreadyMoving", `${army.id} is already moving; redirect it instead`);
  if (order.payload.provinceId === army.location) return reject("AlreadyThere", `${army.id} is already in ${ctx.world.provinces[army.location]?.name ?? army.location}`);
  return checkDest(state, ctx, army, order.payload.provinceId);
}

function validateRedirect(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (!army.move) return reject("NotMoving", `${army.id} is not moving; give it a Move order`);
  return checkDest(state, ctx, army, order.payload.provinceId);
}

/** Put the army on the link a → b (a full step, timed now) and schedule its arrival. */
function startStep(draft, ctx, army, a, b) {
  const season = seasonAt(ctx.rules.terrain, draft.time, ctx.world.scenario.startSeason);
  const hours = armyLinkHours(ctx.rules, ctx.world, draft, army, a, b, season);
  setLeg(draft, ctx, army, { a, b, fromFrac: 0, toFrac: 1, startAt: draft.time, endAt: Math.ceil(draft.time + hours * MS_PER_HOUR) });
}

function setLeg(draft, ctx, army, leg) {
  army.move.leg = leg;
  army.move.scheduleId = ctx.schedule(leg.endAt, "ArmyArrived", { armyId: army.id });
}

function applyMove(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const dest = order.payload.provinceId;
  const route = findRoute(ctx.rules, ctx.world, draft, army, routeStarts(army, draft.time), dest);
  army.move = { dest, path: route.path.slice(2), leg: null, scheduleId: null };
  startStep(draft, ctx, army, route.path[0], route.path[1]);
  ctx.emit("ArmyMoveOrdered", { realm: army.owner, armyId: army.id, from: army.location, dest, route: route.path, etaAt: route.arriveAt });
}

function applyRedirect(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const dest = order.payload.provinceId;
  const now = draft.time;
  const route = findRoute(ctx.rules, ctx.world, draft, army, routeStarts(army, now), dest);
  const { leg, scheduleId } = army.move;
  ctx.cancel(scheduleId);
  const end = route.path[0]; // the end of the current link the new route starts from
  const f = legFraction(leg, now);
  const reach = routeStarts(army, now).find((s) => s.province === end).at;
  army.move = { dest, path: route.path.slice(1), leg: null, scheduleId: null };
  setLeg(draft, ctx, army, { a: leg.a, b: leg.b, fromFrac: f, toFrac: end === leg.b ? 1 : 0, startAt: now, endAt: Math.ceil(reach) });
  ctx.emit("ArmyRedirected", { realm: army.owner, armyId: army.id, dest, route: route.path, etaAt: route.arriveAt, turnedBack: end === leg.a });
}

/** Scheduled end of a leg: the army enters the province, then starts its next step or stops. */
function armyArrived(draft, item, ctx) {
  const army = draft.armies[item.payload.armyId];
  if (!army?.move || army.move.scheduleId !== item.id) return; // redirected, merged or gone
  const { leg } = army.move;
  const here = leg.toFrac === 1 ? leg.b : leg.a;
  army.location = here;
  const next = army.move.path.shift();
  const final = next === undefined;
  ctx.emit("ArmyArrived", { realm: army.owner, armyId: army.id, provinceId: here, final });
  if (final) { army.move = null; return; }
  if (!canEnter(draft, army.owner, next)) {
    ctx.emit("ArmyMoveBlocked", { realm: army.owner, armyId: army.id, provinceId: here, blockedAt: next, dest: army.move.dest });
    army.move = null;
    return;
  }
  startStep(draft, ctx, army, here, next);
}

export const MOVEMENT_ORDERS = {
  Move: { schema: MOVE_SCHEMA, validate: validateMove, apply: applyMove },
  Redirect: { schema: MOVE_SCHEMA, validate: validateRedirect, apply: applyRedirect },
};

export const MOVEMENT_SCHEDULED = { ArmyArrived: armyArrived };
