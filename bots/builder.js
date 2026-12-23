// What a bot builds (M11, GDD §18, D-147): one building an hour at most, the one that repays its
// cost soonest. The gain is worked out with the engine's own production rules, so morale (Church,
// Market Town), upkeep and the season count. Military buildings are the barracks' (barracks.js), forts castles.js.
// A behaviour of bots/index.js.

import { provinceProduction, realmIncome } from "../engine/economy.js";
import { provinceSlots, levelCost, levelHours, placementOk, slotExempt, winterTimeMultiplier } from "../engine/buildings.js";
import { usedSlots } from "../engine/orders/construction.js";
import { moraleTarget } from "../engine/morale.js";
import { buildingUpkeep, realmUpkeep } from "../engine/upkeep.js";
import { realmProfile } from "../engine/profile.js";
import { seasonInfo } from "../engine/seasons.js";
import { matchEnd } from "../engine/victory.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function builder(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const worth = resourceWorth(bot);
  const spend = spendable(bot);
  const seasons = seasonsAhead(bot);
  const hoursLeft = (matchEnd(rules, world) - state.time) / MS_PER_HOUR;
  const limit = Math.min(rules.data.bots.global.builder.maxPaybackHours, hoursLeft);
  const plans = [];
  for (const pid of world.provinceIds) {
    const p = state.provinces[pid];
    if (p.owner !== realmId || p.construction.length) continue;
    const payable = options(bot, pid).filter((o) => Object.entries(o.cost).every(([r, v]) => v <= spend[r]));
    if (payable.length) plans.push(...appraise(bot, pid, payable, worth, seasons).filter((x) => x.hours <= limit));
  }
  plans.sort((a, b) => a.hours - b.hours);
  const best = plans.find((x) => allowed("Build", { provinceId: x.pid, building: x.id }));
  if (!best) return [];
  const name = `${rules.buildings.buildings[best.id].name} ${best.level} in ${world.provinces[best.pid].name}`;
  return [{ type: "Build", payload: { provinceId: best.pid, building: best.id }, why: `${name} repays its cost in about ${Math.round(best.hours)} h, the soonest of ${plans.length} we can afford` }];
}

/** Buildings a province could get next, with what the next level costs: the kinds a bot builds for its economy, with a slot kept free for soldiers. */
function options({ rules, world, state }, pid) {
  const B = rules.buildings;
  const { categories, keepSlots } = rules.data.bots.global.builder;
  const p = state.provinces[pid];
  const geo = world.provinces[pid];
  const isCapital = state.realms[p.owner].capital === pid;
  const military = Object.keys(p.buildings).filter((b) => B.buildings[b].category === "military").length;
  const free = provinceSlots(B, geo, isCapital) - usedSlots(B, p) - Math.max(0, (isCapital ? keepSlots.capital : keepSlots.other) - military);
  return Object.keys(B.buildings).filter((id) => {
    const level = p.buildings[id] ?? 0;
    const def = B.buildings[id];
    return categories.includes(def.category) && !slotExempt(B, id) && level < def.maxLevel && (level > 0 || free > 0) && placementOk(B, rules.terrain, id, geo);
  }).map((id) => {
    const level = (p.buildings[id] ?? 0) + 1;
    return { pid, id, level, cost: levelCost(B, rules.terrain, id, level, geo) };
  });
}

/** How many hours until each of these has repaid its cost, the building time included. */
function appraise({ rules, world, state }, pid, list, worth, seasons) {
  const p = state.provinces[pid];
  const geo = world.provinces[pid];
  const value = (goods) => Object.entries(goods).reduce((s, [r, v]) => s + v * (worth[r] ?? 0), 0);
  const perHour = (buildings) => {
    const { target } = moraleTarget(rules, world, { ...state, provinces: { ...state.provinces, [pid]: { ...p, buildings } } }, pid);
    const upkeep = Object.entries(buildings).reduce((s, [b, n]) => s + value(buildingUpkeep(rules.buildings, b, n)), 0);
    return seasons.reduce((s, [season, share]) => s + share * value(provinceProduction(rules, geo, { season, buildings, morale: target })), 0) - upkeep;
  };
  const now = perHour(p.buildings);
  const winter = seasons[0][0] === "winter" ? winterTimeMultiplier(rules.buildings, rules.terrain, geo.climate) : 1;
  return list.map((o) => {
    const gain = perHour({ ...p.buildings, [o.id]: o.level }) - now;
    const work = levelHours(rules.buildings, rules.terrain, o.id, o.level, geo) * winter;
    return { ...o, hours: gain > 0 ? value(o.cost) / gain + work : Infinity };
  });
}

/** The seasons of the coming week, each with its share of it. */
function seasonsAhead({ rules, world, state }) {
  const now = seasonInfo(rules.terrain, state.time, world.scenario.startSeason);
  const share = Math.min(1, (now.endsAt - state.time) / (rules.data.bots.global.builder.lookAheadDays * MS_PER_DAY));
  return share < 1 ? [[now.season, share], [now.next, 1 - share]] : [[now.season, 1]];
}

/** What a unit of each resource is worth to this realm: more if its land lacks it, or it is being used up. */
function resourceWorth({ rules, world, state, realmId }) {
  const { deficitWorth } = rules.data.bots.global.builder;
  const { notes, ...value } = rules.data.economy.resourceValue;
  const lacks = realmProfile(rules, world, state, realmId)?.deficits ?? [];
  const income = realmIncome(rules, world, state)[realmId] ?? {};
  const upkeep = realmUpkeep(rules, world, state)[realmId]?.total ?? {};
  return Object.fromEntries(Object.entries(value).map(([r, v]) => [r, lacks.includes(r) || (upkeep[r] ?? 0) > (income[r] ?? 0) ? v * deficitWorth : v]));
}

/** What may be spent on buildings now. Warlike bots put more gold aside for soldiers. */
function spendable({ rules, state, realmId, weights, purse }) {
  const { keep, warChest } = rules.data.bots.global.builder;
  const kept = { ...keep, gold: keep.gold + warChest * weights.aggression };
  return Object.fromEntries(Object.keys(state.realms[realmId].resources).map((r) => [r, purse.left(r) - (kept[r] ?? 0)]));
}
