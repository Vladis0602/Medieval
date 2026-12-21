// Pillage and StopPillage (M5, GDD §7, D-099): switch a field army's raiding stance. The raid
// itself (loot, penalties, lost buildings) is an economy-tick system (engine/raids.js). The
// stance stays on while the army marches: it raids every hostile province where it stands still.

import { reject } from "./validate.js";
import { battleOf } from "../battles.js";

const ARMY_SCHEMA = { armyId: { type: "id" } };

function fieldArmy(state, ctx, id) {
  if (!Object.hasOwn(state.armies, id)) return { error: reject("UnknownArmy", `Unknown army "${id}"`) };
  const army = state.armies[id];
  if (army.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${id} is not your army`) };
  if (army.role !== "field") return { error: reject("NotFieldArmy", `${id} is a garrison`) };
  return { army };
}

function validatePillage(state, order, ctx) {
  const { army, error } = fieldArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (army.raiding) return reject("AlreadyRaiding", `${army.id} is already raiding`);
  return null;
}

function validateStop(state, order, ctx) {
  const { army, error } = fieldArmy(state, ctx, order.payload.armyId);
  if (error) return error;
  if (!army.raiding) return reject("NotRaiding", `${army.id} is not raiding`);
  return null;
}

function setStance(on) {
  return (draft, order, ctx) => {
    const army = draft.armies[order.payload.armyId];
    army.raiding = on;
    ctx.emit("ArmyRaidStance", { realm: army.owner, armyId: army.id, raiding: on, provinceId: army.location, inBattle: Boolean(battleOf(draft, army.id)) });
  };
}

export const RAID_ORDERS = {
  Pillage: { schema: ARMY_SCHEMA, validate: validatePillage, apply: setStance(true) },
  StopPillage: { schema: ARMY_SCHEMA, validate: validateStop, apply: setStance(false) },
};
