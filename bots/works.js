// What a bot builds to hold its land rather than to earn (M11, GDD §18, D-151): a Granary in the
// castles that face an enemy, so that they hold out longer, and Roads where they bring its
// armies to the border soonest. Now and then, one work at a time. Forts are in castles.js.
// A behaviour of bots/index.js.

import { buildersBusy, realmCost } from "../engine/greatWorks.js";
import { atWar, allied } from "../engine/diplomacy.js";
import { provinceSlots, workCost } from "../engine/buildings.js";
import { armyLinkHours, findRoute } from "../engine/movement.js";
import { usedSlots } from "../engine/orders/construction.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { isMinor, seasonNow } from "./intel.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function works(bot) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  const W = rules.data.bots.global.works;
  const { capital, upkeepUnpaid } = state.realms[realmId];
  if (!capital || upkeepUnpaid || state.time < W.fromDay * MS_PER_DAY || Math.floor(state.time / MS_PER_HOUR) % W.everyHours !== 0) return [];
  const front = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).map((pid) => {
    const rivals = world.provinces[pid].neighbors.map((n) => state.provinces[n.id].owner).filter((o) => o !== realmId && !isMinor(o) && !allied(state, realmId, o));
    return { pid, enemy: rivals.find((o) => atWar(state, realmId, o)) ?? rivals[0], war: rivals.some((o) => atWar(state, realmId, o)) };
  }).filter((f) => f.enemy);
  for (const w of [...granaries(bot, front), ...roads(bot, front)]) {
    const p = state.provinces[w.pid];
    const cost = realmCost(rules, world, state, realmId, "build", workCost(rules, world.provinces[w.pid], p, w.building, (p.buildings[w.building] ?? 0) + 1));
    const payload = { provinceId: w.pid, building: w.building };
    if (buildersBusy(world, state, w.pid) || !purse.covers(cost, W.keepGold) || !allowed("Build", payload)) continue;
    purse.pay(cost);
    return [{ type: "Build", payload, why: w.why }];
  }
  return [];
}

/** Castles facing an enemy without a Granary, the strongest first. */
function granaries({ rules, world, state, realmId }, front) {
  const { granaryFromFort } = rules.data.bots.global.works;
  const { capital } = state.realms[realmId];
  return front.filter(({ pid, war }) => {
    const p = state.provinces[pid];
    return war && p.fortLevel >= granaryFromFort && !p.buildings.granary && provinceSlots(rules.buildings, world.provinces[pid], pid === capital) > usedSlots(rules.buildings, p);
  }).sort((a, b) => state.provinces[b.pid].fortLevel - state.provinces[a.pid].fortLevel)
    .map(({ pid, enemy }) => ({ pid, building: "granary", why: `Granary in ${world.provinces[pid].name}: its castle faces ${world.realms[enemy].name} and must hold out longer` }));
}

/** The own provinces where a better road shortens the marches from the capital to the border most. */
function roads({ rules, world, state, realmId }, front) {
  const { roadUnit, minRoadHours } = rules.data.bots.global.works;
  const { capital } = state.realms[realmId];
  const maxLevel = rules.buildings.buildings.road.maxLevel;
  const season = seasonNow({ rules, world, state });
  const army = { owner: realmId, commanderId: null, units: { [roadUnit]: 1 }, location: capital, move: null, road: null };
  const saved = {};
  for (const f of front) {
    const path = f.pid === capital ? null : findRoute(rules, world, state, army, [{ province: capital, at: state.time }], f.pid)?.path;
    if (!path) continue;
    const link = (s, i) => (path[i] && path[i + 1] ? armyLinkHours(rules, world, s, army, path[i], path[i + 1], season) : 0);
    path.forEach((pid, i) => {
      const p = state.provinces[pid];
      if (p.owner !== realmId) return;
      const level = p.buildings.road ?? 0;
      if (level >= maxLevel) return;
      const better = { ...state, provinces: { ...state.provinces, [pid]: { ...p, buildings: { ...p.buildings, road: level + 1 } } } };
      saved[pid] = (saved[pid] ?? 0) + link(state, i - 1) + link(state, i) - link(better, i - 1) - link(better, i);
    });
  }
  return Object.entries(saved).filter(([, h]) => h >= minRoadHours).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([pid, h]) => ({ pid, building: "road", why: `Road in ${world.provinces[pid].name}: it saves our marches from the capital to the border ${h.toFixed(0)} h in all` }));
}
