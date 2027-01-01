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
//
//   It doesn't wait for contact if it can help it (D-335): every hour the army looks at the enemies in
//   sight (engine/vision.js) who are coming for it. If they are fallBackBefore times as strong as it
//   and the friends who would fight beside it, it marches off in time, an ordinary march on which faster enemies may
//   still catch it. Of those too far off to count it assumes the fewest their size allows. In a
//   border fort it stays: there the walls count, and the forecast on contact decides.

import { hostile, lineUp, battleOf } from "../battles.js";
import { fortAt } from "../borderForts.js";
import { allied } from "../diplomacy.js";
import { isMinor } from "../world.js";
import { reject } from "./validate.js";
import { forecastBattle } from "../forecast.js";
import { armyStarts, findRoute } from "../movement.js";
import { meetingsOf } from "../roads.js";
import { armyProvince } from "../supply.js";
import { companiesOf } from "../units.js";
import { armyLook } from "../vision.js";
import { depart } from "./march.js";

const STANDING_KINDS = Object.freeze(["RetreatIfStronger"]);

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

/** The city a marching army reaches next, or null. */
const nextCity = ({ move }) => (move?.leg ? { 0: move.leg.a, 1: move.leg.b }[move.leg.toFrac] ?? null : null);

const standsIn = (a, pid) => a.location === pid && !a.move && !a.road;

/**
 * Who comes for an army, and who would fight them with it: on its road it meets them alone; in the city where it is
 * or which it reaches next also its and its allies' troops there, the garrison, and friends who get there in time.
 * @returns {{foes: any[], friends: any[]}[]}
 */
function comingFor(state, army) {
  const city = army.move ? nextCity(army) : army.road ? null : army.location;
  const all = Object.values(state.armies), foes = all.filter((a) => a.role === "field" && a.move && !a.move.retreat && hostile(state, army.owner, a.owner));
  const met = new Set(meetingsOf(state, army, state.time).map((m) => m.other.id));
  const onRoad = foes.filter((a) => met.has(a.id)), toCity = city === null ? [] : foes.filter((a) => nextCity(a) === city);
  const last = Math.max(0, ...toCity.map((a) => a.move.leg.endAt));
  const friends = city === null ? [] : all.filter((a) => a.id !== army.id && (a.owner === army.owner || allied(state, army.owner, a.owner))
    && (standsIn(a, city) || (a.role === "field" && !a.move?.retreat && nextCity(a) === city && a.move.leg.endAt <= last)));
  return [{ foes: onRoad, friends: [army] }, { foes: toCity, friends: [army, ...friends] }].filter((x) => x.foes.length);
}

const worth = (rules, units) => Object.entries(units).reduce((s, [id, n]) => s + n * rules.units[id].value, 0);

/** The least an army is worth that is known only by its size: so many companies like ours. */
function atLeast(rules, size, each) {
  const sizes = rules.terrain.vision.armySizes, i = sizes.findIndex((x) => x.size === size);
  return ((i > 0 ? sizes[i - 1].max : 0) + 1) * each;
}

/** Economy-tick system: armies told to retreat do so as soon as they see a much stronger enemy coming (D-335). */
export function lookoutTick(draft, ctx) {
  const { rules, world } = ctx;
  if (!world) return;
  for (const army of Object.values(draft.armies)) {
    if (army.standing?.type !== "RetreatIfStronger" || army.role !== "field" || army.move?.retreat || battleOf(draft, army.id) || fortAt(draft, army.road)) continue;
    if (!army.move && !army.road && army.location === army.standing.provinceId) continue; // it is where it would go
    const coming = comingFor(draft, army);
    if (!coming.length) continue;
    const look = armyLook(rules, world, draft, army.owner);
    const inSight = (armies) => armies.map((a) => ({ a, seen: look(a) })).filter((x) => x.seen);
    const threat = coming.map((x) => inSight(x.foes)).find((seen, i) => seen.length && tooStrong(rules, seen, coming[i].friends));
    if (!threat) continue;
    // Not towards them, nor to or through a town where others are or arrive next.
    const shun = new Set(threat.map(({ a }) => (nextCity(a) === a.move.leg.a ? a.move.leg.b : a.move.leg.a)));
    const others = Object.values(draft.armies).filter((a) => a.role === "field" && !a.move?.retreat && hostile(draft, army.owner, a.owner) && !isMinor(a.owner));
    for (const { a } of inSight(others)) shun.add(a.move ? nextCity(a) : a.location);
    withdraw(draft, ctx, army, { province: armyProvince(army, draft.time), road: army.road }, threat[0].a.owner, shun);
  }
}

/** Are these enemies, as far as they can be counted, so much stronger that one had better go? @param {{a: any, seen: any}[]} seen */
function tooStrong(rules, seen, friends) {
  const ours = friends.reduce((s, a) => s + worth(rules, a.units), 0), each = ours / Math.max(1, friends.reduce((s, a) => s + companiesOf(a.units), 0));
  return seen.reduce((s, x) => s + (x.seen.units ? worth(rules, x.seen.units) : atLeast(rules, x.seen.size, each)), 0) >= rules.terrain.vision.fallBackBefore * ours;
}

/**
 * March off to the order's province, or the realm's nearest one; false if there is no way out.
 * @param {Set<string>|null} [from]  in good time, before contact: towns it must not go to or through
 */
function withdraw(draft, ctx, army, place, enemy, from = null) {
  const starts = armyStarts(ctx.rules, ctx.world, draft, army, draft.time);
  const routeTo = (dest) => { const r = findRoute(ctx.rules, ctx.world, draft, army, starts, dest); return r && !(from && r.path.some((pid) => from.has(pid) && pid !== place.province)) ? r : null; };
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
  if (!plan || (from && army.move?.dest === dest)) return false; // on its way there already
  const startAt = starts.find((s) => s.province === plan.path[0]).at;
  depart(draft, ctx, army, { path: plan.path, arriveAt: plan.arriveAt, startAt, point: null, direct: false }, { province: dest }, from ? {} : { retreat: true });
  ctx.emit("ArmyWithdrew", {
    realm: army.owner, armyId: army.id, provinceId: place.province, road: place.road ? { ...place.road } : null,
    dest, wanted, route: plan.path, etaAt: plan.arriveAt, enemy, reason: from ? "StrongerInSight" : "RetreatIfStronger",
  });
  return true;
}
