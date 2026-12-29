// The orders for pack horses (D-298): PackHorses {armyId} and StopPackHorses {armyId}. The army keeps them until
// it is told otherwise, or the realm has none left. What they do: engine/pack.js; what they cost: engine/upkeep.js.

import { packHorsesPerDay } from "../pack.js";
import { MS_PER_HOUR } from "../time.js";
import { realmUpkeep } from "../upkeep.js";
import { allArmies } from "../voyages.js";
import { ownArmy, retimeMarch } from "./movement.js";
import { reject } from "./validate.js";

const SCHEMA = { armyId: { type: "id" } };

function validatePack(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (army.pack) return reject("AlreadyPacked", `${army.id} has pack horses already`);
  const need = Math.ceil(packHorsesPerDay(ctx.rules, army.units));
  return (state.realms[army.owner].resources.horses ?? 0) < need ? reject("NotEnoughResources", `Pack horses for this army cost ${need} horses a day: you don't have that many`) : null;
}

function validateStop(state, order, ctx) {
  const { army, error } = ownArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  return army.pack ? null : reject("NotPacked", `${army.id} has no pack horses`);
}

const setPack = (on) => (draft, order, ctx) => {
  const army = draft.armies[order.payload.armyId];
  army.pack = on;
  ctx.emit("ArmyPackHorses", { realm: army.owner, armyId: army.id, pack: on, provinceId: army.location });
  retimeMarch(draft, ctx, army);
};

/** Economy-tick system, before the upkeep is paid: a realm that can't replace its pack horses any more goes without. */
export function packTick(draft, ctx) {
  if (!ctx.world) return;
  const packed = allArmies(draft).filter((a) => a.pack);
  if (!packed.length) return;
  const hours = ctx.rules.time.economyTickMs / MS_PER_HOUR, upkeep = realmUpkeep(ctx.rules, ctx.world, draft);
  for (const realm of [...new Set(packed.map((a) => a.owner))].sort()) {
    if ((upkeep[realm]?.total.horses ?? 0) * hours <= (draft.realms[realm].resources.horses ?? 0)) continue;
    const mine = packed.filter((a) => a.owner === realm);
    for (const a of mine) {
      a.pack = false;
      if (draft.armies[a.id]) retimeMarch(draft, ctx, a);
    }
    ctx.emit("PackHorsesSpent", { realm, armies: mine.map((a) => a.id) });
  }
}

export const PACK_ORDERS = {
  PackHorses: { schema: SCHEMA, validate: validatePack, apply: setPack(true) },
  StopPackHorses: { schema: SCHEMA, validate: validateStop, apply: setPack(false) },
};
