// Taxes (M12.7, D-176). Once a day a bot asks how long its gold lasts and how its people feel: high taxes
// when it is running out of gold or needs it for a war with a major realm, low ones when it has gold to
// spare or its people are close to revolt, else normal.
// A behaviour of bots/index.js.

import { crisisOf } from "../engine/deeds.js";
import { atWar } from "../engine/diplomacy.js";
import { realmIncome } from "../engine/economy.js";
import { realmUpkeep } from "../engine/upkeep.js";
import { isMinor, itsHour, tradePerHour } from "./intel.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function treasurer(bot) {
  const { state, realmId, allowed } = bot;
  if (!itsHour(bot)) return [];
  const [level, why] = wanted(bot);
  if (state.realms[realmId].taxes.level === level || !allowed("SetTaxes", { level })) return [];
  return [{ type: "SetTaxes", payload: { level }, why: `${level[0].toUpperCase()}${level.slice(1)} taxes: ${why}` }];
}

/** @returns {[string, string]} the level, and why */
function wanted({ rules, world, state, realmId }) {
  const T = rules.data.bots.global.taxes;
  const { resources: { gold }, upkeepUnpaid } = state.realms[realmId];
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const morale = mine.reduce((s, pid) => s + state.provinces[pid].morale, 0) / mine.length;
  const net = (realmIncome(rules, world, state)[realmId]?.gold ?? 0) - (realmUpkeep(rules, world, state)[realmId]?.total.gold ?? 0) + tradePerHour(state, realmId, "gold");
  const poor = (upkeepUnpaid && gold < 1) || (net < 0 && gold / -net < T.poorHours);
  const angry = morale < T.highFromMorale || crisisOf(state, realmId);
  if (poor) return angry ? ["normal", "we are short of gold, but the people would not bear more"] : ["high", "our gold is running out"];
  if (morale < T.lowBelowMorale) return ["low", "the people are close to revolt"];
  if (gold > T.richGold && net > 0) return ["low", "we have gold to spare"];
  const war = world.realmIds.some((r) => !isMinor(r) && atWar(state, realmId, r));
  return war && !angry && gold < T.warGold ? ["high", "the war needs gold"] : ["normal", "nothing presses us"];
}
