// Siege orders (M7, GDD §14, D-121), given through any army taking part in the siege.
//
//   SiegeStance {armyId, stance}: "blockade" (the start of every siege) or "bombard", which needs a
//               siege engine in one of the besieging armies, allies' included. It holds for the whole siege;
//               among allies only the leader picks it (D-123).
//   Assault {armyId}: every besieging army of the realm storms the walls, or joins its ally's
//               assault under way. Allies who don't order it stay in camp. It ends like any battle: beaten
//               attackers retreat, a beaten garrison is destroyed (engine/orders/battles.js).
//   Sally {provinceId}: the owner's besieged garrison attacks all besiegers in the open for one combat
//               round and returns behind the walls (D-125), at most once per sallyCooldownHours.

import { reject } from "./validate.js";
import { ownArmy } from "./armies.js";
import { ownProvince } from "./recruitment.js";
import { MS_PER_HOUR } from "../time.js";
import { startAssault, fightSally } from "./battles.js";
import { battleIn } from "../battles.js";
import { SIEGE_STANCES, siegeStatus, nextSallyAt } from "../siege.js";

/** The siege an own army takes part in, or a rejection. */
export function siegeOf(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return { error };
  const siege = siegeStatus(ctx.rules, ctx.world, state, army.location);
  if (!siege?.armies.includes(army.id)) return { error: reject("NotBesieging", "This army isn't besieging a castle") };
  return { siege };
}

function validateStance(state, order, ctx) {
  const { siege, error } = siegeOf(state, order, ctx);
  if (error) return error;
  if (siege.realm !== ctx.player.realmId) return reject("NotSiegeLeader", `${ctx.world.realms[siege.realm]?.name ?? siege.realm} leads this siege and picks the stance`);
  const { stance } = order.payload;
  if (siege.stance === stance) return reject("SameStance", `The siege is already a ${stance}`);
  if (stance !== "bombard") return null;
  if (siege.breached) return reject("AlreadyBreached", "The walls are already breached");
  if (!(siege.perHour > 0)) return reject("NoSiegeEngines", "Bombarding needs a battering ram or a trebuchet");
  return null;
}

function applyStance(draft, order, ctx) {
  const { location, owner } = draft.armies[order.payload.armyId];
  const { stance } = order.payload;
  draft.provinces[location].occupation.stance = stance;
  // Chosen by hand: from now on that is what the realm's armies here are ordered to do (D-126).
  // An order to storm includes bombarding, so choosing Bombard leaves it alone.
  for (const id of siegeStatus(ctx.rules, ctx.world, draft, location).armies) {
    const army = draft.armies[id];
    if (army.owner === owner && !(stance === "bombard" && army.siegeOrder === "assault")) army.siegeOrder = stance;
  }
  ctx.emit("SiegeStanceSet", { provinceId: location, realm: owner, owner: draft.provinces[location].owner, stance });
}

function validateAssault(state, order, ctx) {
  const { error } = siegeOf(state, order, ctx);
  if (error) return error;
  const battle = battleIn(state, state.armies[order.payload.armyId].location);
  return battle && !battle.assault ? reject("BattleUnderWay", "A battle is being fought at the castle") : null;
}

function applyAssault(draft, order, ctx) {
  const { location, owner } = draft.armies[order.payload.armyId];
  startAssault(draft, ctx, location, owner);
}

function validateSally(state, order, ctx) {
  const { provinceId: pid } = order.payload;
  const { prov, error } = ownProvince(state, ctx, pid);
  if (error) return error;
  const siege = siegeStatus(ctx.rules, ctx.world, state, pid);
  if (!siege?.armies.length) return reject("NotBesieged", "No garrison of yours is under siege here");
  if (battleIn(state, pid)) return reject("BattleUnderWay", "A battle is being fought at the castle");
  const wait = nextSallyAt(ctx.rules, prov) - ctx.time;
  if (wait > 0) return reject("SallyTooSoon", `The garrison is recovering from its last sally: ready in ${Math.ceil(wait / MS_PER_HOUR)} h`);
  return null;
}

const applySally = (draft, order, ctx) => fightSally(draft, ctx, order.payload.provinceId);

export const SIEGE_ORDERS = {
  Sally: { schema: { provinceId: { type: "id" } }, validate: validateSally, apply: applySally },
  SiegeStance: { schema: { armyId: { type: "id" }, stance: { type: "enum", values: SIEGE_STANCES } }, validate: validateStance, apply: applyStance },
  Assault: { schema: { armyId: { type: "id" } }, validate: validateAssault, apply: applyAssault },
};
