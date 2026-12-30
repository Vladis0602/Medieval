// Standing orders of a whole realm (M12, GDD §23 X2, D-056, D-167): what a player wants done without
// being asked again. They are kept in player.realmOrders as plain data; engine/orders/realmorders.js
// sets them and carries them out. Here is what others need to know of them. Numbers:
// economy.json realmOrders. While a steward rules, they rest: only he gives orders.

import { MS_PER_DAY } from "./time.js";
import { provinceProductionNow } from "./economy.js";
import { realmUpkeep, armyUpkeep } from "./upkeep.js";
import { seasonInfo } from "./seasons.js";
import { matchEnd } from "./victory.js";

/** The kinds, and the fields each one takes. */
export const REALM_ORDER_FIELDS = Object.freeze({
  SendLeviesHome: Object.freeze(["season"]),
  RaiseLevies: Object.freeze(["season", "unit", "provinceId"]),
  LimitRecruiting: Object.freeze(["maxPct"]),
});

/** The standing orders in force for a realm. */
export function realmOrdersOf(state, realmId) {
  const player = Object.values(state.players).find((p) => p.realmId === realmId);
  return player && !player.steward ? player.realmOrders : [];
}

/**
 * When a season begins next, or null if the match is over by then.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {{time: number, years: number}} state
 * @param {string} season
 */
export function nextStartOf(rules, world, state, season) {
  const { lengthDays } = rules.terrain.seasons;
  const end = matchEnd(rules, state);
  let at = seasonInfo(rules.terrain, state.time, world.scenario.startSeason).endsAt;
  for (; at < end; at += lengthDays * MS_PER_DAY) if (seasonInfo(rules.terrain, at, world.scenario.startSeason).season === season) return at;
  return null;
}

/**
 * The realm's upkeep in gold as a percentage of the gold its provinces make: buildings, forts,
 * armies, the companies in training, and `unit` on top if given.
 * @param {string|null} [unit]
 */
export function upkeepPct(rules, world, state, realmId, unit = null) {
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const income = mine.reduce((s, pid) => s + (provinceProductionNow(rules, world, state, pid).gold ?? 0), 0);
  const units = {};
  const add = (u) => { units[u] = (units[u] ?? 0) + 1; };
  for (const pid of mine) for (const j of state.provinces[pid].recruitment) if (j.startedAt !== null) add(j.unit);
  if (unit) add(unit);
  const cost = (realmUpkeep(rules, world, state)[realmId]?.total.gold ?? 0) + (armyUpkeep(rules, { units }).gold ?? 0);
  return income > 0 ? (cost / income) * 100 : cost > 0 ? Infinity : 0;
}

/**
 * Must a company wait to be trained, because the realm's upkeep would pass the player's limit?
 * @returns {{maxPct: number, pct: number}|null}  the limit, and the share with this company
 */
export function trainingHeld(rules, world, state, realmId, unit) {
  const limit = world && realmOrdersOf(state, realmId).find((o) => o.kind === "LimitRecruiting");
  if (!limit) return null;
  const pct = upkeepPct(rules, world, state, realmId, unit);
  return pct > limit.maxPct ? { maxPct: limit.maxPct, pct } : null;
}
