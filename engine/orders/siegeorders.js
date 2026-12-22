// What an army does at a castle without being told again (M7, GDD §23 X2, D-126): a standing order
// kept in army.siegeOrder, next to RetreatIfStronger (engine/orders/standing.js).
//
//   "blockade"  starve the garrison out (every army's order at first)
//   "bombard"   also batter the walls, as soon as the siege has an engine
//   "assault"   bombard like that, and storm the castle once the forecast (engine/forecast.js, the real
//               combat code without luck) says the realm's armies there win with enough strength left
//
//   SetSiegeOrder {armyId, siegeOrder} works at any time, also on the march. Among allies only the
//   leader's armies decide the stance; each realm storms for itself (D-123). Choosing a stance by hand
//   (order SiegeStance) becomes the order of the realm's armies there, so nothing undoes it;
//   choosing Bombard keeps an order to storm.

import { reject } from "./validate.js";
import { ownFieldArmy } from "./standing.js";
import { startAssault } from "./battles.js";
import { battleIn } from "../battles.js";
import { forecastAssault } from "../forecast.js";
import { siegeStatus } from "../siege.js";
import { MS_PER_HOUR } from "../time.js";

export const SIEGE_ORDER_KINDS = Object.freeze(["blockade", "bombard", "assault"]);

function validateSet(state, order, ctx) {
  const { army, error } = ownFieldArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  return army.siegeOrder === order.payload.siegeOrder ? reject("AlreadySet", "This army already has that order") : null;
}

function applySet(draft, order, ctx) {
  const { armyId, siegeOrder } = order.payload;
  const army = draft.armies[armyId];
  army.siegeOrder = siegeOrder;
  ctx.emit("SiegeOrderSet", { realm: army.owner, armyId, siegeOrder });
}

export const SIEGE_ORDER_ORDERS = {
  SetSiegeOrder: { schema: { armyId: { type: "id" }, siegeOrder: { type: "enum", values: SIEGE_ORDER_KINDS } }, validate: validateSet, apply: applySet },
};

/** Economy-tick system, after captureTick: besieging armies carry out their orders. */
export function siegeOrderTick(draft, ctx) {
  if (!ctx.world) return;
  for (const pid of ctx.world.provinceIds) {
    const occ = draft.provinces[pid].occupation;
    if (!occ || battleIn(draft, pid)) continue;
    const siege = siegeStatus(ctx.rules, ctx.world, draft, pid);
    if (!siege) continue;
    const armies = siege.armies.map((id) => draft.armies[id]);
    bombardAsOrdered(draft, ctx, pid, siege, armies.filter((a) => a.owner === siege.realm));
    const S = ctx.rules.buildings.fortifications.stormOrder;
    if ((draft.time - occ.since) % (S.checkEveryHours * MS_PER_HOUR) !== 0) continue;
    const stormer = armies.find((a) => a.siegeOrder === "assault" && winsWell(ctx, draft, a.id, S.minStrengthLeft));
    if (stormer) startAssault(draft, ctx, pid, stormer.owner);
  }
}

function bombardAsOrdered(draft, ctx, pid, siege, armies) {
  if (siege.stance !== "blockade" || siege.breached || !(siege.perHour > 0)) return;
  if (!armies.some((a) => a.siegeOrder !== "blockade")) return;
  draft.provinces[pid].occupation.stance = "bombard";
  ctx.emit("SiegeStanceSet", { provinceId: pid, realm: siege.realm, owner: draft.provinces[pid].owner, stance: "bombard", standing: true });
}

function winsWell(ctx, draft, armyId, minStrength) {
  const f = forecastAssault(ctx.rules, ctx.world, draft, armyId);
  return f?.winner === "attacker" && f.attacker.strengthEnd >= minStrength;
}
