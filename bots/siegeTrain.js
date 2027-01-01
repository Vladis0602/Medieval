// What goes along against a strong castle (D-338): those who can build engines there, and the gold and timber for the first one.
// Small castles fall to hunger or a storm soon enough without.

import { hostile } from "../engine/battles.js";
import { realmCost } from "../engine/greatWorks.js";
import { missingKnowHow, siteCost, siteEngines, worksOf } from "../engine/siegeworks.js";
import { ownArmies, sum } from "./intel.js";
import { incomeOf, upkeepOf } from "./ledger.js";

/** Is this an enemy castle worth engines? */
export function strongCastle({ rules, state, realmId }, pid) {
  const p = state.provinces[pid];
  return Boolean(p) && p.fortLevel >= rules.data.bots.global.sieges.trainFromFort && hostile(state, realmId, p.owner);
}

/** The strong castle an army is at or marching to, or null. */
export function castleAhead(bot, army) {
  if (army.raiding || army.road) return null;
  const pid = army.move ? army.move.dest : army.location;
  return strongCastle(bot, pid) ? pid : null;
}

/** The companies of an army that must go along to build engines there, because no commander does: {} if there are too few. */
export function engineers({ rules, ...bot }, army, pid) {
  const { crewUnit, crewCompanies } = rules.terrain.siegeOnSite;
  if (army.commanderId || !strongCastle({ rules, ...bot }, pid)) return {};
  const out = {};
  let need = crewCompanies;
  for (const u of Object.keys(army.units).sort()) {
    if (u !== crewUnit && rules.units[u].replaces !== crewUnit) continue;
    const n = Math.min(need, Math.floor(army.units[u]));
    if (n > 0) out[u] = n;
    need -= n;
  }
  return need > 0 ? {} : out;
}

/** What a realm may keep back when it pays for an engine: nothing at a strong castle while more gold comes in than goes out. */
export function reserve(bot, pid) {
  const net = (incomeOf(bot).gold ?? 0) - (upkeepOf(bot)?.total.gold ?? 0);
  return strongCastle(bot, pid) && net > 0 ? 0 : bot.rules.data.bots.global.sieges.keepGold;
}

/** While an army marches to a strong castle, the price of its first engine is put aside, as far as it is there: nobody else gets to spend it. */
export function fillChest(bot) {
  const { rules, world, state, realmId, purse } = bot;
  if (state.realms[realmId].upkeepUnpaid) return;
  const { minCompanies } = rules.data.bots.global.general;
  const [pid] = ownArmies(bot).filter((a) => a.move && !a.move.retreat && sum(a.units) >= minCompanies).sort((a, b) => a.move.arriveAt - b.move.arriveAt || (a.id < b.id ? -1 : 1))
    .map((a) => castleAhead(bot, a)).filter((x) => x && !worksOf(state.provinces[x], realmId).length);
  if (!pid) return;
  const { terrain } = world.provinces[pid];
  const [unit] = siteEngines(rules.units, world.realms[realmId].culture).filter((u) => !missingKnowHow(rules, state, realmId, u)).sort((a, b) => rules.units[a].value - rules.units[b].value);
  if (!unit) return;
  const cost = realmCost(rules, world, state, realmId, "force", siteCost(rules, unit, terrain));
  purse.pay(Object.fromEntries(Object.entries(cost).map(([r, v]) => [r, Math.min(v, Math.max(0, purse.left(r)))])));
}
