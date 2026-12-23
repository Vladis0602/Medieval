// What a bot knows of the armies around it (M11, D-148), shared by its behaviours. Everything comes
// from its own view: an army seen only roughly is guessed from its size, one out of sight isn't there.

import { atWar, allied } from "../engine/diplomacy.js";
import { seasonAt } from "../engine/seasons.js";
import { armyProvince } from "../engine/supply.js";
import { MINOR_PREFIX } from "../engine/world.js";

export const sum = (units) => Object.values(units ?? {}).reduce((s, n) => s + n, 0);
export const isMinor = (realmId) => realmId.startsWith(MINOR_PREFIX);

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
  return Object.values(state.armies)
    .filter((a) => a.role === "field" && atWar(state, realmId, a.owner))
    .map((a) => ({ id: a.id, at: armyProvince(a, state.time), owner: a.owner, power: power(rules, a), companies: a.units ? sum(a.units) : sizeGuess[a.size] }))
    .filter((t) => around(world, t.at).some(mine))
    .map((t) => ({ ...t, inside: mine(t.at) }));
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

/** Is the realm at war with a neighbour in a season for campaigns? Then it calls up levies for its own attacks too. */
export function campaigning(bot) {
  return !bot.rules.data.bots.global.levies.onlyIfInvaded.includes(seasonNow(bot)) && neighbours(bot).some((r) => atWar(bot.state, bot.realmId, r));
}
