// The realm's Great Work (D-310): a bot begins the next stage as soon as it can pay for it and keep
// something for its soldiers, unless too little of the match is left to enjoy it.
// A behaviour of bots/index.js.

import { greatWorkCost, greatWorkState } from "../engine/greatWorks.js";
import { paceOf } from "../engine/pace.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { matchEnd } from "../engine/victory.js";
import { incomeOf, upkeepOf } from "./ledger.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function greatWork(bot) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  const { fromDay, keepGold, minDaysAfter } = rules.data.bots.global.greatWork;
  const G = rules.data.greatWorks;
  const { stage, job } = greatWorkState(state, realmId);
  if (!world.realms[realmId].greatWork || job || stage >= G.stages || state.time < fromDay * MS_PER_DAY || state.realms[realmId].upkeepUnpaid) return [];
  const work = (G.stages - stage) * G.stageHours * paceOf(rules, state).buildTime * MS_PER_HOUR;
  if (state.time + work + minDaysAfter * MS_PER_DAY > matchEnd(rules, state)) return [];
  const { cost } = greatWorkCost(rules, world, state, realmId);
  const eaten = Math.max(0, (upkeepOf(bot)?.total.grain ?? 0) - (incomeOf(bot).grain ?? 0)) * rules.data.bots.global.barracks.grainHours;
  if (!purse.covers({ ...cost, grain: (cost.grain ?? 0) + eaten }, keepGold) || !allowed("BuildGreatWork", {})) return [];
  purse.pay(cost);
  const { name, kind } = world.realms[realmId].greatWork;
  return [{ type: "BuildGreatWork", payload: {}, why: `Stage ${stage + 1} of ${name}: ${G.kinds[kind].benefit}` }];
}
