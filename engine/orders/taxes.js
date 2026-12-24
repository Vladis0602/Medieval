// SetTaxes {level} (M12.7, GDD §6, D-176): the player's realm raises low, normal or high taxes from now
// on. Not again within taxes.changeHours: a level is a decision, not a switch to flick every hour.

import { reject } from "./validate.js";
import { taxesFreeAt } from "../taxes.js";
import { MS_PER_HOUR } from "../time.js";
import { resumeTraining } from "./recruitment.js";

function validateTaxes(state, order, ctx) {
  const { level } = order.payload;
  const { realmId } = ctx.player;
  const realm = state.realms[realmId];
  if (!Object.hasOwn(ctx.rules.data.economy.taxes.levels, level)) return reject("UnknownTaxes", `Unknown tax level "${level}"`);
  if (realm.status !== "active") return reject("RealmFallen", "Your realm has fallen");
  if (realm.taxes.level === level) return reject("AlreadySet", "These are your taxes already");
  const wait = taxesFreeAt(ctx.rules, state, realmId) - state.time;
  return wait > 0 ? reject("TaxesFixed", `Taxes were changed lately: you can change them again in ${Math.ceil(wait / MS_PER_HOUR)} h`) : null;
}

function applyTaxes(draft, order, ctx) {
  const { realmId } = ctx.player;
  const { level: before } = draft.realms[realmId].taxes;
  draft.realms[realmId].taxes = { level: order.payload.level, since: draft.time };
  if (ctx.world) resumeTraining(draft, ctx, realmId); // more gold may lift the limit on upkeep (D-167)
  ctx.emit("TaxesChanged", { realm: realmId, level: order.payload.level, before });
}

export const TAX_ORDERS = { SetTaxes: { schema: { level: { type: "id" } }, validate: validateTaxes, apply: applyTaxes } };
