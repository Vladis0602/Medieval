// What a bot knows of the armies around it (M11, D-148), shared by its behaviours. Everything comes
// from its own view: an army seen only roughly is guessed from its size, one out of sight isn't there.

import { atWar, allied } from "../engine/diplomacy.js";
import { seasonAt } from "../engine/seasons.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { armyProvince } from "../engine/supply.js";
import { isMinor } from "../engine/world.js";
import { companiesOf as sum } from "../engine/units.js";
import { resting } from "./campaign.js";
import { harvestIn, incomeOf, upkeepOf } from "./ledger.js";

export { isMinor, sum };

/** Is this the hour of the day when the realm looks at its diplomacy? Realms take turns, so that they don't all court each other at once. */
export function itsHour({ world, state, realmId }) {
  const majors = world.realmIds.filter((r) => !isMinor(r));
  return Math.floor(state.time / MS_PER_HOUR) % 24 === Math.floor((majors.indexOf(realmId) * 24) / majors.length);
}

/** When a matter with a realm last came to nothing, by an event type that names both; -Infinity if never. */
export function lastRefusal({ state, realmId }, type, other, kind) {
  const e = state.events.findLast((x) => x.type === type && x.payload.from === realmId && x.payload.to === other && (!kind || (x.payload.kind === kind && x.payload.reason !== "withdrawn")));
  return e ? e.time : -Infinity;
}

/** What the realm's trade contracts bring in of a resource per hour, less what they take. */
export function tradePerHour(state, realmId, r) {
  let sum = 0;
  for (const t of Object.values(state.trades)) {
    if (t.suspended !== null || (t.from !== realmId && t.to !== realmId)) continue;
    const [give, get] = t.from === realmId ? [t.give, t.get] : [t.get, t.give];
    sum += (get[r] ?? 0) * (1 - (t.route?.loss ?? 0)) - (give[r] ?? 0);
  }
  return sum;
}

/**
 * Would the grain in store run out within the barracks' grainHours, at the worse of today's harvest and the
 * one by then? Grain bought from allies doesn't count: it may be cut off.
 * @param {number} [more]  grain an hour that new soldiers or walls would eat
 */
export function hungry(bot, more = 0) {
  const { rules, state, realmId } = bot;
  const { grainHours } = rules.data.bots.global.barracks;
  const grown = Math.min(incomeOf(bot).grain ?? 0, harvestIn(bot, grainHours));
  const eaten = (upkeepOf(bot)?.total.grain ?? 0) + more;
  const net = grown + Math.min(0, tradePerHour(state, realmId, "grain")) - eaten;
  return state.realms[realmId].resources.grain < -net * grainHours;
}

/** How many times stronger than the enemy a bot must be to declare war: the bolder, the less, but never the weaker side (D-305). */
export const warOdds = (W, aggression) => Math.max(W.minOdds, W.odds - W.oddsPerAggression * aggression);

/** Provinces next to one, and itself. */
export const around = (world, pid) => [pid, ...world.provinces[pid].neighbors.map((n) => n.id)];

/** The fighting value of units: what they cost, or are worth (levies). */
export const valueOf = (rules, units) => Object.entries(units).reduce((s, [u, n]) => s + n * rules.units[u].value, 0);

/** The value of an army, guessed if only its size is known. */
export function power(rules, army) {
  if (army.units) return valueOf(rules, army.units);
  const { sizeGuess, companyValue } = rules.data.bots.global.intel;
  return sizeGuess[army.size] * companyValue;
}

/** The realm's own field armies. */
export const ownArmies = ({ state, realmId }) => Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && sum(a.units) > 0);

/** Field armies of realms at war with us, in or next to our land, as far as the bot can see. */
export function threatsTo({ rules, world, state, realmId }) {
  const { sizeGuess } = rules.data.bots.global.intel;
  const mine = (pid) => state.provinces[pid].owner === realmId;
  // Ships about to land on our coast count as an army that stands there already.
  const landing = Object.values(state.voyages ?? {}).filter((v) => atWar(state, realmId, v.owner) && state.provinces[v.leg?.to]?.owner === realmId)
    .map((v) => ({ id: v.id, at: v.leg.to, owner: v.owner, power: power(rules, v.army), companies: v.army.units ? sum(v.army.units) : sizeGuess[v.army.size], inside: true, landing: true, zone: v.leg.from, arriveAt: v.leg.arriveAt }));
  return Object.values(state.armies)
    .filter((a) => a.role === "field" && atWar(state, realmId, a.owner))
    .map((a) => ({ id: a.id, at: armyProvince(a, state.time), owner: a.owner, power: power(rules, a), companies: a.units ? sum(a.units) : sizeGuess[a.size] }))
    .filter((t) => around(world, t.at).some(mine))
    .map((t) => ({ ...t, inside: mine(t.at) })).concat(landing);
}

export const seasonNow = ({ rules, world, state }) => seasonAt(rules.terrain, state.time, world.scenario.startSeason);

/** Provinces of others next to the realm's land. */
export function borderOf({ world, state, realmId }) {
  const out = new Set();
  for (const pid of world.provinceIds) {
    if (state.provinces[pid].owner !== realmId) continue;
    for (const n of world.provinces[pid].neighbors) if (state.provinces[n.id].owner !== realmId) out.add(n.id);
  }
  return [...out].sort();
}

/** The other major realms next to the realm's land, allies left out. */
export function neighbours(bot) {
  const owners = new Set(borderOf(bot).map((pid) => bot.state.provinces[pid].owner));
  return [...owners].filter((r) => !isMinor(r) && !allied(bot.state, bot.realmId, r)).sort();
}

/**
 * How strong a realm may be: as many soldiers per province as we have, or what we see if that is
 * more. For the bot's own realm, what it has.
 */
export function powerGuess(bot, realmId) {
  const { rules, world, state } = bot;
  const land = (r) => world.provinceIds.filter((pid) => state.provinces[pid].owner === r).length;
  const own = ownArmies(bot).reduce((s, a) => s + power(rules, a), 0);
  if (realmId === bot.realmId) return own;
  return Math.max((own / Math.max(1, land(bot.realmId))) * land(realmId), Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field").reduce((s, a) => s + power(rules, a), 0));
}

/** Is the realm at war with a neighbour in a season for campaigns (the match's last season is one, D-331)? Then it calls up levies for its own attacks too. */
export function campaigning(bot) {
  return !resting(bot, bot.rules.data.bots.global.levies.onlyIfInvaded) && neighbours(bot).some((r) => atWar(bot.state, bot.realmId, r));
}
