// Winter quarters (M11, GDD §18, D-153): an army at home that its city can't feed spreads out over the
// realm's own provinces that can, instead of starving in one place. Used by general.js; one step per
// city and think: split off what the city can't feed, then send it where there is room.

import { armyLosses, supplyWeight } from "../engine/supply.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { marchTo, seasonThen } from "./campaign.js";
import { sum } from "./intel.js";

/** Does this city, now and in the hours to come, feed the realm's armies there together with this one? */
export function feeds(bot, army, pid) {
  const G = bot.rules.data.bots.global.general;
  const { season } = seasonThen(bot, bot.state.time + G.winterMarginHours * MS_PER_HOUR);
  return armyLosses(bot.rules, bot.world, bot.state, army, pid, season).pctPerHour <= G.homeLossPctPerHour;
}

/**
 * @param {import("./index.js").Bot} bot
 * @param {any[]} home  armies standing in cities of our own, the strongest first
 * @returns {({army: any, dest: string}|{army: any, units: Record<string, number>})[]}  who marches where, or splits what off
 */
export function quarters(bot, home) {
  const { world, state, realmId } = bot;
  const bound = new Set(Object.values(state.armies).filter((a) => a.owner === realmId && a.move).map((a) => a.move.dest));
  const out = [];
  for (const pid of new Set(home.map((a) => a.location))) {
    const here = home.filter((a) => a.location === pid && !bot.busy.has(a.id));
    if (!here.length || feeds(bot, here[0], pid)) continue;
    const last = here.at(-1);
    const dest = here.length > 1 && nearestRoom(bot, last, bound);
    if (dest) {
      bound.add(dest);
      out.push({ army: last, dest });
    } else {
      const units = here.length > 1 ? half(last) : tooMany(bot, last, pid);
      if (sum(units) > 0 && sum(units) < sum(last.units)) out.push({ army: last, units });
    }
  }
  return out;

  function nearestRoom(b, army, taken) {
    const { maxQuartersHours } = b.rules.data.bots.global.general;
    return world.provinceIds.filter((p) => state.provinces[p].owner === realmId && p !== army.location && !taken.has(p) && feeds(b, army, p))
      .map((p) => ({ p, way: marchTo(b, army, p) })).filter((x) => x.way && !x.way.winterPass && x.way.hours <= maxQuartersHours)
      .sort((x, y) => x.way.hours - y.way.hours)[0]?.p;
  }
}

/** The whole companies a city can't feed, those who eat most for their worth first. */
function tooMany(bot, army, pid) {
  const { rules, world, state } = bot;
  const T = rules.terrain;
  const { season } = seasonThen(bot, state.time);
  const perSlot = (u) => rules.units[u].value / supplyWeight(T, rules.units[u], world.provinces[pid].terrain, season);
  const order = Object.keys(army.units).sort((a, b) => perSlot(a) - perSlot(b));
  const stay = { ...army.units };
  const go = {};
  while (!feeds(bot, { ...army, units: stay }, pid)) {
    const u = order.find((x) => stay[x] >= 1);
    if (!u || sum(stay) - 1 < 1) break;
    stay[u] -= 1;
    go[u] = (go[u] ?? 0) + 1;
  }
  return go;
}

/** Half the whole companies of an army. */
function half(army) {
  const go = {};
  let left = Math.floor(sum(army.units) / 2);
  for (const [u, n] of Object.entries(army.units)) {
    const k = Math.min(left, Math.floor(n));
    if (k > 0) { go[u] = k; left -= k; }
  }
  return go;
}
