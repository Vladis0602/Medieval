// Applying supply and weather losses (M6, D-117) and foraging (D-120); the rates are in engine/supply.js.

import { allied } from "../diplomacy.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../time.js";
import { seasonAt } from "../seasons.js";
import { battleOf } from "../battles.js";
import { scaleHomes } from "../levies.js";
import { noteLost } from "../recovery.js";
import { armyLosses, armyProvince, armySupplyUse } from "../supply.js";
import { destroyArmy, dropSpentCompanies } from "./battles.js";

/**
 * Economy tick system: every field army loses strength to weather and hunger where it is. All
 * armies are counted before any loses, so their order doesn't matter. Armies in a battle are spared
 * until it ends (the battle keeps its own count of the troops). Bare states are left alone.
 * @param {any} draft
 * @param {any} ctx
 */
export function supplyTick(draft, ctx) {
  const { rules, world } = ctx;
  if (!world) return;
  const season = seasonAt(rules.terrain, draft.time, world.scenario.startSeason);
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  const field = Object.values(draft.armies).filter((a) => a.role === "field").map((army) => ({ army, pid: armyProvince(army, draft.time) }));
  const used = {};
  for (const { army, pid } of field) {
    const uses = (used[pid] ??= {});
    uses[army.owner] = (uses[army.owner] ?? 0) + armySupplyUse(rules, army, world.provinces[pid].terrain, season);
  }
  for (const { army, pid } of field) {
    const loss = armyLosses(rules, world, draft, army, pid, season, used[pid]);
    if (!(loss.pctPerHour > 0) || battleOf(draft, army.id)) continue;
    for (const [unit, pct] of Object.entries(loss.byUnit)) {
      const kept = Math.max(0, 1 - (pct / 100) * tickHours);
      noteLost(army, unit, army.units[unit] * (1 - kept));
      army.units[unit] *= kept;
      scaleHomes(army, unit, kept);
    }
    dropSpentCompanies(rules, army);
    if (Object.keys(army.units).length) continue;
    if (army.move?.scheduleId) ctx.cancel(army.move.scheduleId);
    destroyArmy(draft, ctx, army, "attrition");
  }
  forage(draft, rules, field);
}

/**
 * The land armies stood on outside their own and their allies' (D-141) is eaten barer by a tick; where they are gone it
 * recovers. province.foraged[realm] is the time foraged, in game ms (whole numbers).
 */
function forage(draft, rules, field) {
  const F = rules.terrain.supply.foraging;
  const tick = rules.time.economyTickMs;
  const there = new Set();
  for (const { army, pid } of field) {
    const p = draft.provinces[pid];
    if (p.owner === army.owner || allied(draft, p.owner, army.owner)) continue;
    there.add(`${pid}/${army.owner}`);
    p.foraged[army.owner] ??= 0;
  }
  for (const [pid, p] of Object.entries(draft.provinces)) {
    for (const [realm, ms] of Object.entries(p.foraged)) {
      const next = there.has(`${pid}/${realm}`) ? Math.min(F.emptyDays * MS_PER_DAY, ms + tick) : ms - tick * F.recoverPerDay;
      if (next <= 0 || p.owner === realm) delete p.foraged[realm];
      else p.foraged[realm] = next;
    }
  }
}
