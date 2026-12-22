// What war and peace do on the map (M10, GDD §18a, D-139), shared by the diplomacy orders.
//   War: realms whose troops already stand at the same place, or are about to meet on a road, fight.
//   Peace: a truce; their battles stop, and armies in the other's land, or about to enter it, march
//   home, across any land (engine/movement.js homeward). Sieges and raids end by themselves at the
//   next economy tick, once nobody hostile stands there (engine/capture.js, engine/raids.js).

import { hostile, battleOf } from "../battles.js";
import { pairKey } from "../diplomacy.js";
import { armyStarts, canEnter, nearestHome } from "../movement.js";
import { pointSide } from "../roads.js";
import { armyProvince } from "../supply.js";
import { MS_PER_HOUR } from "../time.js";
import { checkContact, stopBattle } from "./battles.js";
import { depart, scheduleMeetings } from "./march.js";

/**
 * Two realms are at war from now on.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} attacker
 * @param {string} defender
 * @param {object} why  more facts for the event: {cause: "declared"} or {cause: "callToArms", caller, joins}
 */
export function startWar(draft, ctx, attacker, defender, why) {
  draft.relations[pairKey(attacker, defender)] = { status: "war", since: draft.time, attacker };
  ctx.emit("WarDeclared", { a: attacker, b: defender, ...why });
  const field = (realm) => Object.values(draft.armies).filter((a) => a.owner === realm && a.role === "field");
  const contact = (army, newcomer) => checkContact(draft, ctx, { province: army.location, road: army.road }, newcomer);
  for (const army of field(attacker)) if (!army.move && !battleOf(draft, army.id)) contact(army, army.id);
  for (const army of field(defender)) if (!army.move && !battleOf(draft, army.id)) contact(army, null);
  // Each pair on a road once: from the attacker's side, or the defender's if only he is moving.
  const meet = (army, only) => { if (!battleOf(draft, army.id)) scheduleMeetings(draft, ctx, army, only); };
  for (const army of field(attacker)) if (army.move) meet(army, (other) => other.owner === defender);
  for (const army of field(defender)) if (army.move) meet(army, (other) => other.owner === attacker && !other.move);
}

/** Peace between pairs of realms: a truce for each, then what follows on the map. */
export function makePeace(draft, ctx, pairs, separate = []) {
  const until = draft.time + ctx.rules.data.diplomacy.truceHours * MS_PER_HOUR;
  for (const [a, b] of pairs) {
    draft.relations[pairKey(a, b)] = { status: "truce", since: draft.time, until };
    ctx.emit("PeaceMade", { a, b, until, separate });
  }
  const over = Object.values(draft.battles).filter((b) => b.sides.a.armies.some((id) => !hostile(draft, draft.armies[id].owner, b.sides.b.realm)));
  for (const b of over) stopBattle(draft, ctx, b, "peace");
  const realms = new Set(pairs.flat());
  for (const army of Object.values(draft.armies)) if (realms.has(army.owner) && army.role === "field" && !battleOf(draft, army.id)) sendHome(draft, ctx, army);
  for (const b of over) checkContact(draft, ctx, { province: b.provinceId, road: b.road });
}

/** An army in land closed to it, or on the road into it, marches to its realm's nearest province. */
function sendHome(draft, ctx, army) {
  const leg = army.move?.leg;
  const heading = leg ? pointSide({ a: leg.a, b: leg.b, f: leg.toFrac }) : null;
  const here = armyProvince(army, draft.time);
  const open = (pid) => pid === null || canEnter(draft, army.owner, pid);
  if (open(here) && open(heading)) return;
  army.raiding = false;
  const best = nearestHome(ctx.rules, ctx.world, draft, army, armyStarts(ctx.rules, ctx.world, draft, army, draft.time));
  if (!best) return;
  depart(draft, ctx, army, { ...best, point: null, direct: false }, { province: best.dest });
  ctx.emit("ArmySentHome", { realm: army.owner, armyId: army.id, from: here, dest: best.dest, route: best.path, etaAt: best.arriveAt });
}
