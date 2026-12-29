// Army orders on armies standing in a province (M5, GDD §9, D-092): Merge and Split. Moving
// armies can't merge or split (Move and Redirect are in engine/orders/movement.js, D-093).
//
//   Merge {armyId, intoArmyId}: every company of armyId joins intoArmyId, which must be the same
//         realm's field army in the same province; armyId is removed. If both have a commander,
//         the target keeps its own and the other becomes free in the province.
//   Split {armyId, units}: the listed companies leave armyId and form a new field army in the
//         same province, without a commander but with the same siege order. At least one company must stay behind.

import { companyPlaces, hasRoom, joined, maxCompanies } from "../armySize.js";
import { mergeAshore } from "../ashore.js";
import { samePoint } from "../roads.js";
import { reject } from "./validate.js";
import { battleOf } from "../battles.js";
import { followMerge } from "./commanders.js";
import { mergeHomes, moveHomes } from "../levies.js";
import { mergeLost, shareLost } from "../recovery.js";
import { joinMen, leaveMen, settle } from "../veterans.js";
import { newArmy } from "../state.js";
import { companiesOf } from "../units.js";
import { callOff } from "./voyages.js";

const MERGE_SCHEMA = { armyId: { type: "id" }, intoArmyId: { type: "id" } };
const SPLIT_SCHEMA = { armyId: { type: "id" }, units: { type: "counts" } };

/** The order's own field army, or a rejection. */
export function ownArmy(state, ctx, id) {
  if (Object.hasOwn(state.voyages ?? {}, id)) return { error: reject("AtSea", "This army is at sea") };
  if (!Object.hasOwn(state.armies, id)) return { error: reject("UnknownArmy", `Unknown army "${id}"`) };
  const army = state.armies[id];
  if (army.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your army`) };
  if (army.role !== "field") return { error: reject("NotFieldArmy", `${id} is a garrison`) };
  if (army.move) return { error: reject("ArmyMoving", `${id} is on the move`) };
  if (battleOf(state, id)) return { error: reject("InBattle", "This army is fighting a battle") };
  return { army };
}


function validateMerge(state, order, ctx) {
  const { armyId, intoArmyId } = order.payload;
  if (armyId === intoArmyId) return reject("SameArmy", "An army can't merge into itself");
  const a = ownArmy(state, ctx, armyId);
  if (a.error) return a.error;
  const b = ownArmy(state, ctx, intoArmyId);
  if (b.error) return b.error;
  const together = a.army.road || b.army.road ? samePoint(a.army.road, b.army.road) : a.army.location === b.army.location;
  if (!together) return reject("NotTogether", `${armyId} and ${intoArmyId} are not in the same place`);
  if (!hasRoom(ctx.rules, b.army, a.army)) {
    const max = maxCompanies(ctx.rules);
    return reject("ArmyTooLarge", `An army holds at most ${max} companies: together they have ${companyPlaces(joined(b.army, a.army))}`);
  }
  return null;
}

function applyMerge(draft, order, ctx) {
  const { armyId, intoArmyId } = order.payload;
  const from = draft.armies[armyId];
  const into = draft.armies[intoArmyId];
  joinMen(into, from);
  for (const [u, n] of Object.entries(from.units)) into.units[u] = (into.units[u] ?? 0) + n;
  mergeHomes(into, from);
  mergeLost(into, from);
  mergeAshore(draft, into, from);
  let freed = null;
  if (from.commanderId) {
    const c = draft.characters[from.commanderId];
    if (!into.commanderId) {
      into.commanderId = from.commanderId;
      if (c) c.armyId = intoArmyId;
    } else if (c) {
      c.armyId = null;
      c.location = from.location;
      freed = c.id;
    }
  }
  followMerge(draft, armyId, intoArmyId);
  callOff(draft, ctx, armyId);
  delete draft.armies[armyId];
  ctx.emit("ArmiesMerged", { realm: into.owner, provinceId: into.location, armyId, intoArmyId, units: { ...into.units }, freedCommander: freed });
}

function validateSplit(state, order, ctx) {
  const { armyId, units } = order.payload;
  const { army, error } = ownArmy(state, ctx, armyId);
  if (error) return error;
  for (const [u, n] of Object.entries(units)) {
    if ((army.units[u] ?? 0) < n) return reject("NotEnoughCompanies", `${armyId} has ${army.units[u] ?? 0} ${u}, not ${n}`);
  }
  if (companiesOf(units) >= companiesOf(army.units)) return reject("WouldEmpty", "At least one company must stay in the army");
  return null;
}

function applySplit(draft, order, ctx) {
  const { armyId, units } = order.payload;
  const from = draft.armies[armyId];
  settle(from);
  const men = {}, lost = {};
  for (const [u, n] of Object.entries(units)) lost[u] = leaveMen(from, u, n, men);
  for (const [u, n] of Object.entries(units)) {
    from.units[u] -= n;
    if (from.units[u] === 0) delete from.units[u];
  }
  const id = ctx.nextId("army");
  draft.armies[id] = {
    ...newArmy(id, from.owner, from.location, { ...units }),
    road: from.road ? { ...from.road } : null, siegeOrder: from.siegeOrder, pack: from.pack, ...(from.ashore && { ashore: { ...from.ashore } }), ...men,
  };
  for (const [u, n] of Object.entries(units)) {
    moveHomes(from, draft.armies[id], u, n);
    shareLost(from, u, n, (from.units[u] ?? 0) + n, draft.armies[id], lost[u]);
  }
  ctx.emit("ArmySplit", { realm: from.owner, provinceId: from.location, armyId, newArmyId: id, units: { ...units } });
}

export const ARMY_ORDERS = {
  Merge: { schema: MERGE_SCHEMA, validate: validateMerge, apply: applyMerge },
  Split: { schema: SPLIT_SCHEMA, validate: validateSplit, apply: applySplit },
};
