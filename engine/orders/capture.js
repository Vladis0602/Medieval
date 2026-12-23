// CaptureChoice (M5, GDD §7, D-098): within capture.choiceHours of taking a province, its new
// owner may Pillage or Raze it (buildings.json capture.options); Occupy, the default, only closes
// the choice. The capture itself, and blockades, are an economy-tick system (engine/capture.js).

import { reject } from "./validate.js";
import { applyCaptureOption } from "../capture.js";
import { changeTrust } from "../trust.js";

const CHOICE_SCHEMA = { provinceId: { type: "id" }, option: { type: "id" } };

function validateChoice(state, order, ctx) {
  const { provinceId: pid, option } = order.payload;
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  const prov = state.provinces[pid];
  const realm = ctx.player.realmId;
  if (prov.owner !== realm) return reject("NotOwner", `${pid} does not belong to your realm`);
  const c = prov.captureChoice;
  if (!c || c.realm !== realm || c.until <= ctx.time) return reject("NoCaptureChoice", `There is no capture choice to make in ${pid}`);
  if (!Object.hasOwn(ctx.rules.buildings.capture.options, option)) return reject("UnknownOption", `Unknown capture option "${option}"`);
  return null;
}

function applyChoice(draft, order, ctx) {
  const { provinceId: pid, option } = order.payload;
  const realm = draft.provinces[pid].owner;
  const out = applyCaptureOption(draft, ctx, pid, option);
  ctx.emit("CaptureChoiceMade", {
    realm, provinceId: pid, option, loot: out.loot, buildings: { ...out.buildings }, fortLevel: out.fortLevel,
    morale: out.morale, penaltyPct: out.penaltyPct, penaltyHours: out.penaltyHours, trustChange: out.trustChange,
  });
  if (out.trustChange) changeTrust(draft, ctx, realm, option, out.trustChange);
}

export const CAPTURE_ORDERS = {
  CaptureChoice: { schema: CHOICE_SCHEMA, validate: validateChoice, apply: applyChoice },
};
