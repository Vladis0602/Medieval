// Standing orders (M5, GDD §23 X2, D-056, D-102): conditional orders stored on an army and checked
// by the engine as the game runs, so a player who checks in now and then isn't punished by bad
// timing. Core set so far: RetreatIfStronger, "retreat to province X if attacked by a stronger
// army". More kinds (levies around harvest and winter, recruitment pause
// above an upkeep share) join with M12. What an army does at a
// castle is a standing order of its own: engine/orders/siegeorders.js (D-126).
//
//   RetreatIfStronger fires on contact: when hostile troops arrive and a battle would start with
//   the army defending, and the battle forecast (engine/forecast.js: the real combat code,
//   randomness off) says its side loses, the army doesn't fight: it marches off to X at once
//   (or, if X is lost or out of reach, to its realm's nearest province, like a beaten army). The
//   rest of its side fights on without it; a garrison left alone behind walls doesn't come out.
//   The order stays until it is cleared or replaced.

import { lineUp } from "../battles.js";
import { reject } from "./validate.js";
import { forecastBattle } from "../forecast.js";
import { armyStarts, findRoute } from "../movement.js";
import { depart } from "./march.js";

export const STANDING_KINDS = Object.freeze(["RetreatIfStronger"]);

const SET_SCHEMA = { armyId: { type: "id" }, kind: { type: "enum", values: STANDING_KINDS }, provinceId: { type: "id" } };
const CLEAR_SCHEMA = { armyId: { type: "id" } };

export function ownFieldArmy(state, ctx, id) {
  if (!Object.hasOwn(state.armies, id)) return { error: reject("UnknownArmy", `Unknown army "${id}"`) };
  const army = state.armies[id];
  if (army.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your army`) };
  if (army.role !== "field") return { error: reject("NotFieldArmy", `${id} is a garrison`) };
  return { army };
}

function validateSet(state, order, ctx) {
  const { army, error } = ownFieldArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  const pid = order.payload.provinceId;
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  if (state.provinces[pid].owner !== army.owner) return reject("NotOwnProvince", "Fall back only to a province of your own");
  const s = army.standing;
  if (s && s.type === order.payload.kind && s.provinceId === pid) return reject("AlreadySet", "This army already has that standing order");
  return null;
}

function applySet(draft, order, ctx) {
  const { armyId, kind, provinceId } = order.payload;
  const army = draft.armies[armyId];
  army.standing = { type: kind, provinceId };
  ctx.emit("StandingOrderSet", { realm: army.owner, armyId, kind, provinceId });
}

function validateClear(state, order, ctx) {
  const { army, error } = ownFieldArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (!army.standing) return reject("NoStandingOrder", `${army.id} has no standing order`);
  return null;
}

function applyClear(draft, order, ctx) {
  const army = draft.armies[order.payload.armyId];
  const was = army.standing;
  army.standing = null;
  ctx.emit("StandingOrderCleared", { realm: army.owner, armyId: army.id, kind: was.type, provinceId: was.provinceId });
}

export const STANDING_ORDERS = {
  SetStandingOrder: { schema: SET_SCHEMA, validate: validateSet, apply: applySet },
  ClearStandingOrder: { schema: CLEAR_SCHEMA, validate: validateClear, apply: applyClear },
};

/**
 * Called when a battle is about to start at a place (engine/orders/battles.js checkContact):
 * defending field armies with a RetreatIfStronger order withdraw if the forecast says their side
 * loses. Returns true if any army left (the caller then looks again at who is there).
 * @param {any} draft
 * @param {any} ctx
 * @param {import("../battles.js").Place} place
 * @param {any[]} here       the troops at the place (fightersAt)
 * @param {{attacker: string, defender: string}} pair
 */
export function withdrawBeforeBattle(draft, ctx, place, here, pair) {
  const leaving = lineUp(draft, here, pair.attacker, pair.defender).b.filter((a) => a.role === "field" && a.standing?.type === "RetreatIfStronger");
  if (!leaving.length) return false;
  const lead = here.find((a) => a.owner === pair.attacker && a.role === "field") ?? here.find((a) => a.owner === pair.attacker);
  if (!lead) return false;
  const f = forecastBattle(ctx.rules, ctx.world, draft, lead.id, place);
  if (!f || f.kind !== "battle" || f.defender.realm !== pair.defender || f.winner !== "attacker") return false;
  let left = false;
  for (const army of leaving) left = withdraw(draft, ctx, army, place, pair.attacker) || left;
  return left;
}

/** March off to the order's province, or the realm's nearest one; false if there is no way out. */
function withdraw(draft, ctx, army, place, enemy) {
  const starts = armyStarts(ctx.rules, ctx.world, draft, army, draft.time);
  const routeTo = (dest) => findRoute(ctx.rules, ctx.world, draft, army, starts, dest);
  const wanted = army.standing.provinceId;
  let plan = null;
  let dest = null;
  if (wanted !== place.province && draft.provinces[wanted]?.owner === army.owner) {
    plan = routeTo(wanted);
    dest = wanted;
  }
  if (!plan) {
    for (const [pid, p] of Object.entries(draft.provinces)) {
      if (p.owner !== army.owner || pid === place.province) continue;
      const r = routeTo(pid);
      if (r && (!plan || r.arriveAt < plan.arriveAt || (r.arriveAt === plan.arriveAt && pid < dest))) { plan = r; dest = pid; }
    }
  }
  if (!plan) return false;
  const startAt = starts.find((s) => s.province === plan.path[0]).at;
  depart(draft, ctx, army, { path: plan.path, arriveAt: plan.arriveAt, startAt, point: null, direct: false }, { province: dest }, { retreat: true });
  ctx.emit("ArmyWithdrew", {
    realm: army.owner, armyId: army.id, provinceId: place.province, road: place.road ? { ...place.road } : null,
    dest, wanted, route: plan.path, etaAt: plan.arriveAt, enemy, reason: "RetreatIfStronger",
  });
  return true;
}
