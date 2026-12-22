// Siege orders (M7, GDD §14, D-121), given through any army taking part in the siege; they hold for the
// realm's whole siege of that castle.
//
//   SiegeStance {armyId, stance}: "blockade" (the start of every siege) or "bombard", which needs a
//               siege engine in one of the besieging armies.
//   Assault {armyId}: every besieging army of the realm storms the walls. It ends like any battle: beaten
//               attackers retreat, a beaten garrison is destroyed (engine/orders/battles.js).

import { reject } from "./validate.js";
import { ownArmy } from "./armies.js";
import { startAssault } from "./battles.js";
import { SIEGE_STANCES, siegeStatus } from "../siege.js";

/** The siege an own army takes part in, or a rejection. */
function siegeOf(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return { error };
  const siege = siegeStatus(ctx.rules, ctx.world, state, army.location);
  if (!siege?.armies.includes(army.id)) return { error: reject("NotBesieging", "This army isn't besieging a castle") };
  return { siege };
}

function validateStance(state, order, ctx) {
  const { siege, error } = siegeOf(state, order, ctx);
  if (error) return error;
  const { stance } = order.payload;
  if (siege.stance === stance) return reject("SameStance", `The siege is already a ${stance}`);
  if (stance !== "bombard") return null;
  if (siege.breached) return reject("AlreadyBreached", "The walls are already breached");
  if (!(siege.perHour > 0)) return reject("NoSiegeEngines", "Bombarding needs a battering ram or a trebuchet");
  return null;
}

function applyStance(draft, order, ctx) {
  const { location, owner } = draft.armies[order.payload.armyId];
  draft.provinces[location].occupation.stance = order.payload.stance;
  ctx.emit("SiegeStanceSet", { provinceId: location, realm: owner, owner: draft.provinces[location].owner, stance: order.payload.stance });
}

const validateAssault = (state, order, ctx) => siegeOf(state, order, ctx).error ?? null;

function applyAssault(draft, order, ctx) {
  startAssault(draft, ctx, draft.armies[order.payload.armyId].location);
}

export const SIEGE_ORDERS = {
  SiegeStance: { schema: { armyId: { type: "id" }, stance: { type: "enum", values: SIEGE_STANCES } }, validate: validateStance, apply: applyStance },
  Assault: { schema: { armyId: { type: "id" } }, validate: validateAssault, apply: applyAssault },
};
