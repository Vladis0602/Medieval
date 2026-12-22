// The season calendar (GDD §13, M6, D-116). Seasons last terrain.json seasons.lengthDays and follow
// seasons.order from the scenario's startSeason, so the season is always worked out from the game
// time and never stored. What a season does lives with each system: output (economy.js), marching
// and weather (movement.js), building (buildings.js), levies (levies.js, raised.js).

import { MS_PER_DAY } from "./time.js";

/**
 * The season at a game time and where it lies in the calendar.
 * @param {any} terrain  terrain.json
 * @param {number} time  game ms
 * @param {string} [startSeason]  default: the first in seasons.order
 * @returns {{season: string, next: string, year: number, startsAt: number, endsAt: number}}
 *   year: 1 for the match's first year; startsAt/endsAt: game ms (the next season starts at endsAt)
 */
export function seasonInfo(terrain, time, startSeason) {
  const { order, lengthDays } = terrain.seasons;
  const lengthMs = lengthDays * MS_PER_DAY;
  const start = Math.max(0, order.indexOf(startSeason ?? order[0]));
  const n = Math.floor(time / lengthMs); // seasons since the match began
  return {
    season: order[(start + n) % order.length],
    next: order[(start + n + 1) % order.length],
    year: Math.floor(n / order.length) + 1,
    startsAt: n * lengthMs,
    endsAt: (n + 1) * lengthMs,
  };
}

/** The season at a game time (seasonInfo). */
export function seasonAt(terrain, time, startSeason) {
  return seasonInfo(terrain, time, startSeason).season;
}

/**
 * The season (seasonInfo) that began in the tick that ends at `time`, or null. The match's first
 * season doesn't count.
 * @returns {(ReturnType<typeof seasonInfo> & {newYear: boolean})|null}  newYear: a year of the match is over
 */
export function seasonBegun(rules, world, time) {
  const now = seasonInfo(rules.terrain, time, world.scenario.startSeason);
  if (now.startsAt === 0 || time - rules.time.economyTickMs >= now.startsAt) return null;
  return { ...now, newYear: (now.startsAt / (now.endsAt - now.startsAt)) % rules.terrain.seasons.order.length === 0 };
}

/**
 * Economy tick system, first of the tick: logs SeasonChanged {season, previous, year} on the first
 * tick of a new season. Bare states (no world) have no calendar.
 * @param {any} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null, emit: Function}} ctx
 */
export function seasonTick(draft, { rules, world, emit }) {
  if (!world) return;
  const { startSeason } = world.scenario;
  const now = seasonBegun(rules, world, draft.time);
  if (!now) return;
  emit("SeasonChanged", { season: now.season, previous: seasonAt(rules.terrain, now.startsAt - 1, startSeason), year: now.year });
}
