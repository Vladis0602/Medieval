// Where a bot raises its forts (M11, GDD §18, D-148): one work at a time, on the border with other
// major realms and in the capital, as high as its castleFocus asks, one level higher where a pass
// or a strait leads into another realm (D-151). A province next to an enemy comes first, then the capital, then what is worth most.
// A behaviour of bots/index.js.

import { buildersBusy, realmCost } from "../engine/greatWorks.js";
import { atWar, allied } from "../engine/diplomacy.js";
import { FORT_ID, fortLevelCost, fortLevelDef, maxFortLevel } from "../engine/forts.js";
import { fortUpkeep } from "../engine/upkeep.js";
import { hungry, isMinor } from "./intel.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function castles(bot) {
  const { rules, world, state, realmId, weights, allowed, purse, self } = bot;
  const { levels, keepGold } = rules.data.bots.global.castles;
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  if (own.some((pid) => state.provinces[pid].construction.some((j) => j.building === FORT_ID))) return [];
  const wanted = Math.min(maxFortLevel(rules.buildings), 1 + Math.floor(weights.castleFocus * levels));
  const { capital } = state.realms[realmId];
  const facing = (pid) => world.provinces[pid].neighbors.map((n) => state.provinces[n.id].owner).filter((o) => o !== realmId && !isMinor(o) && !allied(state, realmId, o));
  // A narrow way in: few get past the castle that holds it.
  const narrow = new Set((self?.chokepoints ?? []).filter((c) => !isMinor(c.owner) && !allied(state, realmId, c.owner)).map((c) => c.pid));
  const choke = (pid) => narrow.has(pid);
  const top = (pid) => Math.min(maxFortLevel(rules.buildings), wanted + (choke(pid) ? 1 : 0));
  const plans = own.filter((pid) => state.provinces[pid].fortLevel < top(pid) && !buildersBusy(world, state, pid)).map((pid) => {
    const rivals = facing(pid);
    const enemy = rivals.find((o) => atWar(state, realmId, o));
    const rank = enemy ? 3 : pid === capital ? 2 : rivals.length ? 1 : 0;
    const level = state.provinces[pid].fortLevel + 1;
    return { pid, rank, choke: choke(pid), level, against: enemy ?? rivals[0], cost: realmCost(rules, world, state, realmId, "build", fortLevelCost(rules.buildings, rules.terrain, level, world.provinces[pid])) };
  }).filter((x) => x.rank > 0).sort((a, b) => b.rank - a.rank || b.choke - a.choke || a.level - b.level || world.provinces[b.pid].vp - world.provinces[a.pid].vp);
  const best = plans.find((x) => purse.covers(x.cost, keepGold) && allowed("Build", { provinceId: x.pid, building: FORT_ID }));
  if (!best) return [];
  // Its garrison eats: walls the realm can't feed are only for a province next to an enemy.
  const food = (level) => fortUpkeep(rules.buildings, level).grain ?? 0;
  if (best.rank < 3 && hungry(bot, food(best.level) - food(best.level - 1))) return [];
  purse.pay(best.cost);
  const reason = best.pid === capital && !best.against ? "it guards our capital" : `it ${best.choke ? "holds the way in from" : "faces"} ${world.realms[best.against].name}`;
  return [{ type: "Build", payload: { provinceId: best.pid, building: FORT_ID }, why: `${fortLevelDef(rules.buildings, best.level).name} in ${world.provinces[best.pid].name}: ${reason}` }];
}
