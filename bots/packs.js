// Pack horses (D-298): armies that march, besiege or go hungry take some along while the realm has horses to
// spare; at rest at home, with enough to eat, they send them back. Numbers: bot_personalities.json packs.
// A behaviour of bots/index.js.

import { packHorsesPerDay } from "../engine/pack.js";
import { armyLosses, armyProvince } from "../engine/supply.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { seasonThen } from "./campaign.js";
import { upkeepOf } from "./ledger.js";
import { sum } from "./intel.js";

/** Do pack horses help this army now? Why, or "". */
function useOf(bot, army) {
  const { rules, world, state, realmId } = bot;
  const pid = armyProvince(army, state.time);
  if (army.move) return army.move.retreat ? "" : "on the march";
  if (state.provinces[pid].owner !== realmId) return "in the field";
  return armyLosses(rules, world, state, { ...army, pack: false }, pid, seasonThen(bot, state.time).season).overPct > 0 ? "short of food" : "";
}

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function packs(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const { keep, days } = rules.data.bots.global.packs, { speed, supplyShare } = rules.terrain.packHorses;
  const pct = (x) => `${Math.round(Math.abs(1 - x) * 100)}%`;
  const armies = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && !bot.busy.has(a.id));
  const out = [];
  let daily = (upkeepOf(bot)?.total.horses ?? 0) * (MS_PER_DAY / MS_PER_HOUR);
  for (const a of armies.filter((x) => x.pack && !useOf(bot, x))) {
    if (!allowed("StopPackHorses", { armyId: a.id })) continue;
    daily -= packHorsesPerDay(rules, a.units);
    out.push({ type: "StopPackHorses", payload: { armyId: a.id }, why: `Our army in ${world.provinces[a.location].name} rests at home: no pack horses` });
  }
  const spare = state.realms[realmId].resources.horses - keep;
  for (const a of armies.filter((x) => !x.pack).sort((x, y) => sum(y.units) - sum(x.units))) {
    const use = useOf(bot, a), need = packHorsesPerDay(rules, a.units);
    if (!use || (daily + need) * days > spare || !allowed("PackHorses", { armyId: a.id })) continue;
    daily += need;
    out.push({ type: "PackHorses", payload: { armyId: a.id }, why: `Pack horses for our army ${use}: ${pct(speed)} faster, and it eats ${pct(supplyShare)} less` });
  }
  return out;
}
