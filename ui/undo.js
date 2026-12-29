// Taking a march back (D-296): the orders that send armies and fleets back to what they were doing before
// the last one. Like any other order, the engine checks them. An army that stood goes home again, along the bit of road it has done.

import { standingAt } from "../engine/movement.js";
import { samePoint } from "../engine/roads.js";
import { sameSpot } from "../engine/lanes.js";
import { marchGoal } from "./panels/army.js";
import { goalOf, goalPayload } from "./panels/fleet.js";

/** Orders that can be taken back. */
export const MARCHES = new Set(["Move", "Redirect", "Embark", "RedirectVoyage", "MoveFleet"]);

/** A target as planMove names it, as an order says it. */
const payloadOf = ({ province, toward, frac, via }) => ({ provinceId: province, ...(toward !== undefined && { toward, frac }), ...(via?.length && { via }) });

/** @returns {{type: string, payload: any}|null} */
function backArmy(id, before, now) {
  const sailed = before.voyages?.[id], sails = now.voyages?.[id];
  if (sails) return sailed?.dest && sailed.dest !== sails.dest ? { type: "RedirectVoyage", payload: { armyId: id, provinceId: sailed.dest } } : null;
  const was = before.armies?.[id], is = now.armies?.[id];
  if (!was || !is) return null;
  const crossing = before.embarks?.[id];
  if (crossing) return { type: "Embark", payload: { armyId: id, provinceId: crossing.dest, via: [...(was.move?.via ?? []), crossing.port] } };
  const type = is.move ? "Redirect" : "Move";
  if (was.move) return { type, payload: { armyId: id, ...payloadOf({ ...marchGoal(was), via: was.move.via }) } };
  if (was.wait) return { type, payload: { armyId: id, ...payloadOf(was.wait.target), ...(was.wait.arriveAt > now.time && { arriveAt: was.wait.arriveAt }) } };
  if (!is.move && !is.wait && !now.embarks?.[id]) return null;
  const here = is.move ? standingAt(is, now.time) : is;
  if (was.road ? samePoint(was.road, here.road) : !here.road && here.location === was.location) return { type: "Halt", payload: { armyId: id } };
  return { type, payload: { armyId: id, ...(was.road ? { provinceId: was.road.a, toward: was.road.b, frac: was.road.f } : { provinceId: was.location }) } };
}

/** @returns {{type: string, payload: any}|null} */
function backFleet(id, before, now) {
  const was = before.fleets?.[id], is = now.fleets?.[id];
  if (!was || !is) return null;
  const [place, lane] = was.move ? goalOf(was.move) : [was.at, was.spot && { at: was.at, ...was.spot }];
  if (sameSpot(is, { at: place, spot: lane, move: null })) return null;
  return { type: "MoveFleet", payload: { fleetId: id, ...goalPayload({ place, lane }), ...(was.task !== is.task && { task: was.task }) } };
}

/**
 * @param {string[]} ids  armies and fleets
 * @param {any} before  the state when the order was given
 * @param {any} now
 * @returns {{type: string, payload: any}[]}
 */
export const undoOrders = (ids, before, now) => ids.map((id) => (before.fleets?.[id] ? backFleet(id, before, now) : backArmy(id, before, now))).filter(Boolean);
