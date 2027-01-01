// What soldiers a bot trains (M11, GDD §18, D-148). Its army may cost a share of its gold income that
// grows over the first days (first the land, then the sword), with aggression and with war. The unit
// is the one that does best beside the soldiers it has against the enemies its scouts have seen,
// played out with the real combat code on the kinds of land where it expects to fight (D-153). The buildings it needs come first.
// A behaviour of bots/index.js.

import { realmCost } from "../engine/greatWorks.js";
import { atWar, warsOf } from "../engine/diplomacy.js";
import { simulateBattle } from "../engine/combat.js";
import { provinceSlots, workCost } from "../engine/buildings.js";
import { usedSlots } from "../engine/orders/construction.js";
import { missingBuilding, realmRoster, recruitCost, unitRequirement } from "../engine/recruitment.js";
import { armyUpkeep } from "../engine/upkeep.js";
import { MS_PER_DAY } from "../engine/time.js";
import { borderOf, hungry, neighbours, ownArmies, power, sum, threatsTo, valueOf } from "./intel.js";
import { incomeOf, upkeepOf } from "./ledger.js";
import { strongCastle } from "./siegeTrain.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function barracks(bot) {
  const { rules, world, state, realmId, purse } = bot;
  const B = rules.data.bots.global.barracks;
  if (state.realms[realmId].upkeepUnpaid) return [];
  const upkeep = upkeepOf(bot);
  const training = {};
  for (const p of Object.values(state.provinces)) if (p.owner === realmId) for (const j of p.recruitment) training[j.unit] = (training[j.unit] ?? 0) + 1;
  const pays = (upkeep.armies.gold ?? 0) + (armyUpkeep(rules, { units: training }).gold ?? 0);
  if (pays >= armyBudget(bot) * (incomeOf(bot).gold ?? 0)) return [];

  if (hungry(bot, armyUpkeep(rules, { units: training }).grain)) return [];

  const army = { ...training };
  for (const a of ownArmies(bot)) for (const [u, n] of Object.entries(a.units)) army[u] = (army[u] ?? 0) + n;
  const pick = scoutNeeded(bot, army) ?? crewNeeded(bot, army) ?? strongest(bot, army);
  if (!pick) return [];
  const { unit, why } = pick;
  const name = rules.units[unit].name;
  const cost = realmCost(rules, world, state, realmId, "force", recruitCost(rules.units, unit));
  const site = sites(bot).find((pid) => !missingBuilding(rules.buildings, unit, state.provinces[pid].buildings));
  if (!site) return outfit(bot, unit, name);
  if (state.provinces[site].recruitment.length >= B.queue) return [];
  if (!purse.covers(cost, B.keepGold)) {
    purse.saveFor(cost); // the builder leaves the price alone
    return [];
  }
  if (!bot.allowed("Recruit", { provinceId: site, unit })) return [];
  purse.pay(cost);
  return [{ type: "Recruit", payload: { provinceId: site, unit }, why: `${name}: ${why}` }];
}

/** The share of its gold income the realm lets its army cost now. */
function armyBudget({ rules, state, realmId, weights }) {
  const { shareBase, sharePerAggression, shareAtWar, rampDays } = rules.data.bots.global.barracks;
  const war = warsOf(state, realmId).length > 0;
  return (shareBase + sharePerAggression * weights.aggression + (war ? shareAtWar : 0)) * Math.min(1, (state.time / MS_PER_DAY + 1) / rampDays);
}

/** Provinces to train in: the capital first, then where most is built for soldiers. */
function sites({ rules, world, state, realmId }) {
  const military = (p) => Object.entries(p.buildings).reduce((s, [b, n]) => s + (rules.buildings.buildings[b].category === "military" ? n : 0), 0);
  const { capital } = state.realms[realmId];
  return world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId)
    .sort((a, b) => (b === capital) - (a === capital) || military(state.provinces[b]) - military(state.provinces[a]) || (a < b ? -1 : 1));
}

/** The units this realm can train at all: no engines (the sieges come later), none it has the most of. */
function trainable({ rules, world, realmId }, army) {
  return realmRoster(rules.units, world.realms[realmId].culture).filter((u) => !rules.units[u].tags.includes("Siege") && !((army[u] ?? 0) >= (rules.units[u].maxCount ?? Infinity)));
}

/** One company that sees far, once there is an army to lead: the bot fights by what it knows. */
function scoutNeeded(bot, army) {
  const { rules } = bot;
  if (sum(army) < rules.data.bots.global.barracks.scoutFrom || Object.keys(army).some((u) => rules.units[u].scout && army[u] >= 0.5)) return null;
  const unit = trainable(bot, army).filter((u) => rules.units[u].scout).sort((a, b) => rules.units[a].value - rules.units[b].value)[0];
  return unit ? { unit, why: "no company of ours sees beyond where it stands" } : null;
}

/** Somebody to build engines: at war, with a strong castle next to our land, when our strongest army has no commander and we have too few Men-at-Arms (D-338). */
function crewNeeded(bot, army) {
  const { rules } = bot;
  const { crewUnit, crewCompanies } = rules.terrain.siegeOnSite;
  if (!borderOf(bot).some((pid) => strongCastle(bot, pid))) return null;
  const [main] = ownArmies(bot).sort((a, b) => power(rules, b) - power(rules, a));
  if (!main || main.commanderId) return null;
  const isCrew = (u) => u === crewUnit || rules.units[u].replaces === crewUnit;
  if (sum(Object.fromEntries(Object.entries(army).filter(([u]) => isCrew(u)))) >= crewCompanies) return null;
  const unit = trainable(bot, army).find(isCrew);
  return unit ? { unit, why: "without a commander they are the ones who build engines at a strong castle" } : null;
}

/** Companies to the nearest half, so that an hour's losses don't call for new trial battles. */
const halves = (units) => Object.fromEntries(Object.keys(units).sort().map((u) => [u, Math.round(units[u] * 2) / 2]).filter(([, n]) => n > 0));

/** Trial battles already fought, per rules: always the same outcome for the same question, so this is no memory of the game. */
const trials = new WeakMap();
const MAX_TRIALS = 5000;

/** How much better the attacker comes out of a battle to the end: the share of its value left, less the defender's. */
function trial(rules, mine, theirs, terrain) {
  let known = trials.get(rules);
  if (!known || known.size >= MAX_TRIALS) trials.set(rules, (known = new Map()));
  const key = JSON.stringify([mine, theirs, terrain]);
  if (!known.has(key)) {
    const end = simulateBattle(rules, { attacker: { units: mine }, defender: { units: theirs }, terrain }, { maxRounds: rules.combat.maxRounds });
    const left = (k, start) => valueOf(rules, end.sides[k].units) / valueOf(rules, start);
    known.set(key, left("a", mine) - left("b", theirs));
  }
  return known.get(key);
}

/** The unit whose purchase leaves our army best off in a battle of equal value against what we expect to meet. */
function strongest(bot, army) {
  const { rules, world, state } = bot;
  const { investValue, expected } = rules.data.bots.global.barracks;
  const seen = scouted(bot);
  const enemy = halves(seen ?? expected);
  const own = halves(army);
  const grounds = battlegrounds(bot);
  let best = null;
  for (const unit of trainable(bot, army)) {
    const mine = { ...own, [unit]: (own[unit] ?? 0) + investValue / rules.units[unit].value };
    const scale = valueOf(rules, mine) / valueOf(rules, enemy);
    const theirs = Object.fromEntries(Object.entries(enemy).map(([u, n]) => [u, n * scale]));
    let score = 0;
    for (const { terrain, share } of grounds) score += share * trial(rules, mine, theirs, terrain);
    if (!best || score > best.score) best = { unit, score };
  }
  return best && { unit: best.unit, why: `the best addition to our army ${seen ? "against the enemies we have seen" : "against a usual army"}, in ${grounds.map(({ terrain }) => rules.terrain.names?.[terrain] ?? terrain).join(" and ")}` };
}

/** The companies of enemies (at war, or else our neighbours) the bot can count, or null. */
function scouted(bot) {
  const { state, realmId } = bot;
  const rivals = neighbours(bot);
  const foes = rivals.filter((r) => atWar(state, realmId, r));
  const units = {};
  for (const a of Object.values(state.armies)) {
    if (a.role === "field" && a.units && (foes.length ? foes : rivals).includes(a.owner)) for (const [u, n] of Object.entries(a.units)) units[u] = (units[u] ?? 0) + n;
  }
  return sum(halves(units)) >= 1 ? units : null;
}

/** The commonest kinds of land where our battles will be, with the share of each: across our border, enemies' land for more, and where an enemy stands in ours. */
function battlegrounds(bot) {
  const { grounds } = bot.rules.data.bots.global.barracks;
  const count = {};
  for (const t of threatsTo(bot)) if (t.inside) { const { terrain } = bot.world.provinces[t.at]; count[terrain] = (count[terrain] ?? 0) + 2; }
  for (const pid of borderOf(bot)) {
    const { terrain } = bot.world.provinces[pid];
    count[terrain] = (count[terrain] ?? 0) + (atWar(bot.state, bot.realmId, bot.state.provinces[pid].owner) ? 2 : 1);
  }
  const top = Object.keys(count).sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1)).slice(0, grounds);
  if (!top.length) return [{ terrain: "plains", share: 1 }];
  const all = top.reduce((s, t) => s + count[t], 0);
  return top.map((terrain) => ({ terrain, share: count[terrain] / all }));
}

/** Nowhere to train the unit: build what it needs, one level at a time. */
export function outfit({ rules, world, state, realmId, allowed, purse }, unit, name) {
  const B = rules.buildings;
  const { capital } = state.realms[realmId];
  const { capitalOnly } = unitRequirement(B, unit);
  const roomFor = (pid, id) => (state.provinces[pid].buildings[id] ?? 0) > 0 || provinceSlots(B, world.provinces[pid], pid === capital) > usedSlots(B, state.provinces[pid]);
  for (const pid of sites({ rules, world, state, realmId })) {
    if (capitalOnly && pid !== capital) break;
    const need = missingBuilding(B, unit, state.provinces[pid].buildings);
    if (!roomFor(pid, need.building)) continue;
    if (state.provinces[pid].construction.some((j) => j.building === need.building)) return [];
    const level = (state.provinces[pid].buildings[need.building] ?? 0) + 1;
    const cost = realmCost(rules, world, state, realmId, "build", workCost(rules, world.provinces[pid], state.provinces[pid], need.building, level));
    if (!purse.covers(cost)) { purse.saveFor(cost); return []; }
    if (!allowed("Build", { provinceId: pid, building: need.building })) continue;
    purse.pay(cost);
    return [{ type: "Build", payload: { provinceId: pid, building: need.building }, why: `${B.buildings[need.building].name} ${level} in ${world.provinces[pid].name}: needed for ${name}` }];
  }
  return [];
}
