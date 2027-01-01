// How a bot leads its armies (M11, GDD §18, D-148). Every hour, in this order:
//   1. Merge: armies standing in the same city become one.
//   2. Defend: march against an enemy in our land if the battle forecast (the real combat code) says
//      we win well enough, the capital and the besieged castles nearest to falling first; if no army
//      can alone, but several can together, they meet first; if nobody can and the capital is near,
//      fall back on it. A border or coastal fort is defended in the fort (D-222).
//      Then guards: land we have just taken by force keeps some companies until it is calm (bots/guards.js, D-289).
//   3. Forts: those who stand in one stay while it faces an enemy they can hold up. After a fight on a
//      shore or a road abroad the winner goes on to the city.
//   4. Leave: an army abroad goes home when the land wastes it, the harvest calls its levies, or
//      Winter would catch it before it is done (bots/campaign.js, D-153).
//      In the match's last Winter nobody goes home for the season, and only what can be done before the end is begun (D-331).
//   5. Attack: an army of some size at home takes the province that gains most for the time it takes,
//      with the companies that fight well on that land and no more than it feeds, if the season lets
//      it finish and no pass has to be crossed in Winter: the rest stay behind as guards, or open a
//      second front. With nothing in reach for anyone, war on the neighbour that is the best prize is an option (D-235).
//      Coasts out of reach by land count too, every few hours: it crosses the sea on hired ships (D-201).
//   6. Raid: a plunderer with nothing to take robs a province next door, without a siege (D-151).
//   7. Man: armies with nothing better to do go into the empty forts that face an enemy (bots/outposts.js).
//   8. Quarters: armies their city can't feed spread out over our own land (bots/quarters.js, D-153).
//   9. Gather: small armies at home march to the biggest one there, if that city feeds them too.
// An army on the march is left alone. Its sieges are the business of sieges.js.
// A behaviour of bots/index.js.

import { behind, sideOf } from "./ambition.js";
import { leaderAgainst } from "./coalition.js";
import { hasRoom, joined } from "../engine/armySize.js";
import { alliesOf, pairKey, relationStatus, warsOf } from "../engine/diplomacy.js";
import { battleOf, hostile } from "../engine/battles.js";
import { forecastBattle } from "../engine/forecast.js";
import { occupationStatus } from "../engine/capture.js";
import { baseProduction } from "../engine/economy.js";
import { raidLootFactor, recentlyRaided } from "../engine/raids.js";
import { seafarer } from "../engine/ashore.js";
import { terrainMultiplier } from "../engine/combat.js";
import { armyStarts, canEnter, nearestHome, planMove } from "../engine/movement.js";
import { fortPoint, fortsOnWay } from "../engine/borderForts.js";
import { heldShore, portName } from "../engine/coasts.js";
import { pointSide, samePoint } from "../engine/roads.js";
import { armyLosses, armyProvince, supplyWeight } from "../engine/supply.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { reachesFort, readyToLeave, trapOn, turnBack, turnShips, wayOut } from "./caution.js";
import { crossTo, hoursToTake, inTime, lastSeason, lossBetween, marchTo, nextRest, nextSeason, resting, seasonThen, warSeason } from "./campaign.js";
import { emptyPosts, holds, hoursToSite, postOf, unfit } from "./outposts.js";
import { guards } from "./guards.js";
import { engineers } from "./siegeTrain.js";
import { feeds, quarters } from "./quarters.js";
import { around, borderOf, isMinor, neighbours, ownArmies, power, powerGuess, seasonNow, sum, threatsTo, warOdds } from "./intel.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function general(bot) {
  const { rules, state } = bot;
  const armies = ownArmies(bot).filter((a) => !battleOf(state, a.id)).sort((a, b) => power(rules, b) - power(rules, a) || (a.id < b.id ? -1 : 1));
  const ships = turnShips(bot);
  if (!armies.length) return ships;
  const threats = threatsTo(bot).sort((a, b) => b.inside - a.inside || b.power - a.power);
  const orders = { bot, out: ships, busy: bot.busy };
  for (const a of armies) if (a.move || a.wait || state.embarks[a.id]) orders.busy.add(a.id);
  for (const a of armies) if (a.raiding && !a.move && !a.road && state.provinces[a.location].owner === bot.realmId) order(orders, a, "StopPillage", { armyId: a.id }, "Back home: no more raiding");
  orders.out.push(...turnBack(bot, armies));
  const watch = guards(bot, armies);
  merge(orders, armies, new Set(watch.map((g) => g.army.id)));
  defend(orders, armies, byNeed(bot, threats.filter((t) => t.inside || battleOf(state, t.id)?.fort)));
  keepGuard(orders, watch);
  const posted = armies.filter((a) => a.road && !a.move && !stepOff(orders, a, armies));
  for (const a of armies) leave(orders, a);
  const home = armies.filter((a) => !a.move && !a.road && state.provinces[a.location].owner === bot.realmId);
  attack(orders, [...home, ...posted].sort((a, b) => armies.indexOf(a) - armies.indexOf(b)), armies, threats);
  man(orders, home);
  settle(orders, home);
  gather(orders, home, posted);
  orders.out.push(...readyToLeave(bot, armies.filter((a) => !orders.busy.has(a.id))));
  return orders.out;
}

const nameOf = (bot, pid) => bot.world.provinces[pid].name;
const ownerName = (bot, pid) => bot.world.realms[bot.state.provinces[pid].owner].name;
const hoursTo = (bot, army, pid) => {
  const plan = planMove(bot.rules, bot.world, bot.state, army, bot.state.time, { province: pid });
  return plan ? (plan.arriveAt - bot.state.time) / MS_PER_HOUR : Infinity;
};

/** Order an army to do something, once per think. */
function order({ bot, out, busy }, army, type, payload, why) {
  if (busy.has(army.id) || !bot.allowed(type, payload)) return false;
  busy.add(army.id);
  out.push({ type, payload, why });
  return true;
}

/** March, with an order to slip away home if a stronger enemy comes upon it abroad. */
function march(orders, army, pid, why) {
  const { bot, out } = orders;
  const way = planMove(bot.rules, bot.world, bot.state, army, bot.state.time, { province: pid });
  if (way && trapOn(bot, army, [...way.path, pid])) return false; // it would walk into a battle it loses (D-272)
  if (!order(orders, army, "Move", { armyId: army.id, provinceId: pid }, why)) return false;
  if (bot.state.provinces[pid].owner === bot.realmId) return true;
  const home = nearestHome(bot.rules, bot.world, bot.state, army, armyStarts(bot.rules, bot.world, bot.state, army, bot.state.time));
  const standing = home && { armyId: army.id, kind: "RetreatIfStronger", provinceId: home.dest };
  if (standing && bot.allowed("SetStandingOrder", standing)) out.push({ type: "SetStandingOrder", payload: standing, why: `Fall back to ${nameOf(bot, home.dest)} if a stronger enemy comes` });
  return true;
}

/** March to a fort and stand in it. */
function post(orders, army, { pid, to }, why) {
  const { f } = fortPoint(orders.bot.state, pid, to);
  return order(orders, army, "Move", { armyId: army.id, provinceId: pid, toward: to, frac: f }, why);
}

/** An army standing on a road: does it leave? In a fort of ours it stays while it is of use there. */
function stepOff(orders, army, armies) {
  const { bot } = orders;
  const { state, realmId } = bot;
  if (orders.busy.has(army.id)) return true;
  const here = nameOf(bot, army.location);
  const { owner } = state.provinces[army.location];
  if (owner === realmId) {
    const site = postOf(bot, army);
    const more = site && !site.near && armies.some((a) => a !== army && a.location === army.location && !a.road && !a.move && !orders.busy.has(a.id));
    const why = !site ? "No enemy comes this way any more" : unfit(bot, army, site, true) ?? (more ? "others wait there to join us" : null);
    if (why === null) return false;
    if (march(orders, army, army.location, `Back to ${here}: ${why}`)) return true;
    const out = wayOut(bot, army); // the enemy would beat us in the city too: past it, or stay behind these walls
    return out !== null && march(orders, army, out, `Away to ${nameOf(bot, out)}: ${why}`);
  }
  // Abroad: on to the city, if that is what we came for; else home.
  const f = forecastBattle(bot.rules, bot.world, state, army.id, { province: army.location });
  if (hostile(state, realmId, owner) && canEnter(state, realmId, army.location) && (f?.winner === undefined || wins(bot, army, army.location, f)) && march(orders, army, army.location, `The way is open: on to ${here}`)) return true;
  const home = nearestHome(bot.rules, bot.world, state, army, armyStarts(bot.rules, bot.world, state, army, state.time));
  if (home) march(orders, army, home.dest, `We can't take ${here}: go home`);
  else shipHome(orders, army, `We can't take ${here}`);
  return true;
}

/** Armies with nothing better to do go into the forts that face an enemy, the most pressing first. */
function man(orders, home) {
  const { bot } = orders;
  const { maxHours } = bot.rules.data.bots.global.outposts;
  const idle = () => home.filter((a) => !orders.busy.has(a.id));
  if (!idle().length) return;
  for (const site of emptyPosts(bot)) {
    const [best] = idle().filter((a) => !unfit(bot, a, site)).map((a) => ({ a, hours: hoursToSite(bot, a, site) })).filter((x) => x.hours <= maxHours && reachesFort(bot, x.a, site)).sort((x, y) => x.hours - y.hours);
    if (best) post(orders, best.a, site, `${bot.world.realms[site.enemy].name} ${site.near > 0 ? "is" : "could be"} coming this way: man the fort in ${nameOf(bot, site.pid)}`);
  }
}

/**
 * Enemies who land where we have a fort on the shore, or who storm a fort of ours: send those who are there in time.
 * True if it is held, or will be.
 */
function holdFort(orders, armies, t) {
  const { bot } = orders;
  const { rules, world, state, realmId } = bot;
  const fight = t.landing ? null : battleOf(state, t.id);
  const site = t.landing ? { pid: t.at, to: portName(world.provinces[t.at], t.zone) } : fight?.fort ? { pid: fight.fort.provinceId, to: fight.fort.to } : null;
  if (!site || state.provinces[site.pid]?.owner !== realmId || !fortPoint(state, site.pid, site.to)) return false;
  const { level } = state.provinces[site.pid].borderForts[site.to];
  const until = t.landing ? t.arriveAt : fight.fort.stormAt ?? state.time;
  const point = fortPoint(state, site.pid, site.to);
  const there = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && ((a.road && !a.move && samePoint(a.road, point)) || (a.move?.point && samePoint(a.move.point, point))));
  let strength = there.reduce((s, a) => s + power(rules, a), 0);
  if (holds(bot, strength, level, t.power)) { for (const a of there) orders.busy.add(a.id); return true; }
  const coming = armies.filter((a) => !orders.busy.has(a.id) && !there.includes(a)).map((a) => ({ a, hours: hoursToSite(bot, a, site) }))
    .filter((x) => state.time + x.hours * MS_PER_HOUR < until).sort((x, y) => x.hours - y.hours);
  const going = [];
  for (const { a } of coming) {
    if (holds(bot, strength, level, t.power)) break;
    going.push(a);
    strength += power(rules, a);
  }
  if (!holds(bot, strength, level, t.power)) return false;
  const why = t.landing ? `${world.realms[t.owner].name} is about to land in ${nameOf(bot, site.pid)}: hold the fort on the shore` : `${world.realms[t.owner].name} storms our fort in ${nameOf(bot, site.pid)}: help it in time`;
  for (const a of going) post(orders, a, site, why);
  for (const a of there) orders.busy.add(a.id);
  return true;
}

/** Armies standing in the same city become one: the strongest keeps its commander. */
function merge(orders, armies, onGuard) {
  const { state, realmId } = orders.bot;
  const at = {}; // per city: the armies that stay, each with all that joins it now
  for (const a of armies) {
    if (a.move || a.road || orders.busy.has(a.id) || onGuard.has(a.id)) continue; // a busy one may be gone: disbanded
    const hosts = (at[a.location] ??= []);
    const host = hosts.find((h) => hasRoom(orders.bot.rules, h.all, a));
    if (!host) { hosts.push({ into: a, all: a }); continue; } // the first one here, or the others are full (D-269)
    // A city that can't feed them all: some will leave.
    if (state.provinces[a.location].owner === realmId && !feeds(orders.bot, a, a.location)) continue;
    order(orders, a, "Merge", { armyId: a.id, intoArmyId: host.into.id }, `One army is stronger than two in ${nameOf(orders.bot, a.location)}`);
    host.all = joined(host.all, a);
  }
}

/** Those not needed against an enemy in our land watch over people who may revolt (D-289): the rest of a big army goes on. */
function keepGuard(orders, watch) {
  const { bot } = orders;
  for (const { army, pid, units } of watch) {
    if (units) order(orders, army, "Split", { armyId: army.id, units }, `${sum(units)} companies keep guard in ${nameOf(bot, pid)}: its people would revolt without them`);
    else orders.busy.add(army.id);
  }
}

/** What to save first: the capital, then the castle that falls first, then the strongest enemy. */
function byNeed({ rules, world, state, realmId }, threats) {
  const falls = (pid) => occupationStatus(rules, world, state, pid)?.captureAt ?? Infinity;
  const { capital } = state.realms[realmId];
  return threats.map((t) => ({ ...t, falls: falls(t.at) })).sort((a, b) => (b.at === capital) - (a.at === capital) || (a.falls < b.falls ? -1 : a.falls > b.falls ? 1 : 0) || b.power - a.power);
}

/** No army beats them alone: do those who can be there in time together? Then the others march to the strongest. */
function meet(orders, t, free) {
  const { bot } = orders;
  const { state, realmId, world } = bot;
  const [lead, ...rest] = free.map((x) => x.a).filter((a) => !a.road && state.provinces[a.location].owner === realmId).sort((a, b) => power(bot.rules, b) - power(bot.rules, a));
  if (!rest.length) return false;
  let all = joined({}, lead); // as many as fit into one army (D-269), the strongest first
  const coming = rest.filter((a) => hasRoom(bot.rules, all, a) && (all = joined(all, a)));
  if (!coming.length) return false;
  const joint = { ...bot, state: { ...state, armies: { ...state.armies, [lead.id]: { ...lead, units: all.units } } } };
  if (!wins(joint, lead, t.at)) return false;
  for (const a of coming) if (a.location !== lead.location) march(orders, a, lead.location, `Together we beat ${world.realms[t.owner].name} in ${nameOf(bot, t.at)}: meet in ${nameOf(bot, lead.location)}`);
  orders.busy.add(lead.id);
  return true;
}

/** Enemies in our land: the nearest army that beats them goes; if none does, the nearest shuts itself up in the capital. */
function defend(orders, armies, threats) {
  const { bot } = orders;
  const { rules, world, state, realmId } = bot;
  const { capital } = state.realms[realmId];
  const { maxDefendHours } = rules.data.bots.global.general;
  for (const t of threats) {
    if (holdFort(orders, armies, t) || !t.inside) continue;
    // The free armies that can be in a place in time, the first there first.
    const free = (pid) => armies.filter((a) => !orders.busy.has(a.id) && (a.road || (a.location !== t.at && a.location !== pid)))
      .map((a) => ({ a, hours: hoursTo(bot, a, pid) })).filter((x) => x.hours <= maxDefendHours).sort((x, y) => x.hours - y.hours);
    // Those who still land can't be tried out: but they come off their ships in disorder.
    // Half the damage they deal is made good by a smaller army: strength counts squared.
    const beats = (a) => (t.landing ? power(rules, a) >= t.power * Math.sqrt(rules.sea.transport.ashoreDamage) : wins(bot, a, t.at));
    if (t.landing && armies.some((a) => (a.move?.dest ?? a.location) === t.at && beats(a))) continue;
    const hero = free(t.at).find(({ a }) => beats(a));
    if (hero) {
      march(orders, hero.a, t.at, t.landing ? `${world.realms[t.owner].name} lands in ${nameOf(bot, t.at)}: throw them back into the sea` : `${world.realms[t.owner].name} is in ${nameOf(bot, t.at)}: the forecast says we beat them`);
    } else if (!t.landing && meet(orders, t, free(t.at))) {
      continue;
    } else if (capital && t.at !== capital && around(world, capital).includes(t.at) && state.provinces[capital].fortLevel > 0) {
      const [guard] = free(capital);
      if (guard) march(orders, guard.a, capital, `${world.realms[t.owner].name} is near our capital and too strong to attack: stand beside its garrison`);
    }
  }
}

/** Does the forecast say an army wins there with enough left? Bold bots accept worse. */
function wins(bot, army, pid, f = forecastBattle(bot.rules, bot.world, bot.state, army.id, { province: pid })) {
  const { minLeft, perRisk } = bot.rules.data.bots.global.general;
  return Boolean(f?.winner) && f.winner === f.mine && f[f.mine].strengthEnd >= minLeft - perRisk * bot.weights.riskTolerance;
}

/** The sea a crossing lands from. */
const lastSea = (way) => way.sea.path.at(-1);

/** Is an army that lands a match for the enemies we see next door, who can be there before its ships are (D-331)? Half the damage is made good by a smaller army. */
function beatsNearby({ rules, world, state, realmId }, going, way, pid) {
  const near = Object.values(state.armies).filter((a) => a.role === "field" && !isMinor(a.owner) && hostile(state, realmId, a.owner) && around(world, pid).includes(armyProvince(a, state.time)));
  const order = way.sea.shore ? Math.sqrt(rules.sea.transport.ashoreDamage) : 1;
  return power(rules, going) * order >= near.reduce((s, a) => s + power(rules, a), 0);
}

/** Can it take every manned border fort on its way (D-208), and the shore it lands on? */
function passes(bot, going, way, pid) {
  const { rules, world, state } = bot;
  const view = { ...state, armies: { ...state.armies, [going.id]: going } };
  if (trapOn({ ...bot, state: view }, going, [...(way.sea ? [] : way.path ?? []), pid])) return false;
  if (way.sea) { // somebody holds the shore: that battle comes first (D-222)
    const zone = lastSea(way);
    if (!beatsNearby(bot, going, way, pid)) return false;
    if (!heldShore(world, state, bot.realmId, pid, zone)) return true;
    const f = forecastBattle(rules, world, view, going.id, { province: pid, landing: way.sea.shore, sea: zone });
    return f?.winner === undefined || wins(bot, going, pid, f);
  }
  if (!way.path) return true;
  return fortsOnWay(state, going, way.path, null, (a, b) => hostile(state, a, b)).every(({ point, provinceId }) => {
    const f = forecastBattle(rules, world, view, going.id, { province: pointSide(point), road: point });
    return f?.winner === undefined || wins(bot, going, provinceId, f);
  });
}

/** An army abroad goes home when the land wastes it, the harvest calls for its levies, or there is nothing to take. */
function leave(orders, army) {
  const { bot } = orders;
  const { rules, world, state, realmId } = bot;
  const p = state.provinces[army.location];
  if (army.move || army.road || p.owner === realmId) return;
  const G = rules.data.bots.global.general;
  const ourSiege = p.occupation?.realm === realmId;
  const robbing = army.raiding && (p.raid?.realm ?? realmId) === realmId; // also beside another realm's siege
  const useless = !hostile(state, realmId, p.owner) || (p.occupation && !ourSiege && !robbing);
  const ends = ourSiege && lastSeason(bot) ? occupationStatus(rules, world, state, army.location)?.captureAt ?? Infinity : Infinity;
  const nearlyDone = ourSiege && ((p.food !== null && p.food <= G.nearlyStarvedDays) || inTime(bot, (ends - state.time) / MS_PER_HOUR));
  const loss = armyLosses(rules, world, state, army, army.location, seasonNow(bot)).pctPerHour;
  const harvest = sum(army.homes) > 0 && resting(bot, rules.data.bots.global.levies.onlyIfInvaded);
  if (robbing && p.raid && state.time - p.raid.since >= G.raidHours * MS_PER_HOUR) {
    const back = nearestHome(rules, world, state, army, armyStarts(rules, world, state, army, state.time));
    const why = `${nameOf(bot, army.location)} is robbed bare: bring the loot home`;
    if (seafarer(rules, world, realmId) && shipHome(orders, army, why, back ? hoursTo(bot, army, back.dest) : Infinity)) return;
    if (back) march(orders, army, back.dest, why);
    else shipHome(orders, army, why);
    return;
  }
  const home = nearestHome(rules, world, state, army, armyStarts(rules, world, state, army, state.time));
  if (!home && useless) { shipHome(orders, army); return; }
  const snow = !useless && winterComes(bot, army, home);
  if (!useless && (nearlyDone || (!harvest && !snow && loss <= G.leaveLossPctPerHour))) return;
  if (home) march(orders, army, home.dest, useless ? "Nothing is left to do here" : harvest ? "The levies are needed for the harvest" : snow ? `Winter would catch us in ${nameOf(bot, army.location)} before it falls: go home while the roads are good` : `${nameOf(bot, army.location)} wastes our army: ${loss.toFixed(2)}% an hour`);
}

/** Take ship to the nearest own coast, if it gets there in less than `within` hours. True if ordered. */
function shipHome(orders, army, why = "Nothing is left to do here", within = Infinity) {
  const { bot } = orders;
  const { world, state, realmId } = bot;
  const known = {};
  const [best] = Object.keys(world.seas.ofProvince).filter((pid) => state.provinces[pid].owner === realmId)
    .map((pid) => ({ pid, way: crossTo(known)(bot, army, pid) })).filter((x) => x.way).sort((a, b) => a.way.hours - b.way.hours);
  return Boolean(best) && best.way.hours < within && order(orders, army, "Embark", { armyId: army.id, provinceId: best.pid }, `${why}, by ship to ${nameOf(bot, best.pid)}`);
}

/** Is it time to go because Winter, which would waste the army here, begins before the castle falls? */
function winterComes(bot, army, home) {
  const { rules, world, state } = bot;
  const G = rules.data.bots.global.general;
  const winterAt = nextSeason(bot, "winter");
  if (!home || winterAt <= state.time) return false;
  const back = marchTo(bot, army, home.dest);
  if (!back || winterAt - state.time > (back.hours + G.winterMarginHours) * MS_PER_HOUR) return false;
  const doneAt = occupationStatus(rules, world, state, army.location)?.captureAt ?? Infinity;
  if (lastSeason(bot, winterAt) && inTime(bot, (doneAt - state.time) / MS_PER_HOUR)) return false; // there is no next year to go home for
  return doneAt > winterAt + G.winterMarginHours * MS_PER_HOUR && armyLosses(rules, world, state, army, army.location, "winter").pctPerHour > G.leaveLossPctPerHour;
}

/** Armies too big for their city: some go where the land feeds them. */
function settle(orders, home) {
  const { bot } = orders;
  for (const { army, dest, units } of quarters(bot, home)) {
    if (dest) march(orders, army, dest, `${nameOf(bot, army.location)} can't feed all our companies: quarter in ${nameOf(bot, dest)}`);
    else order(orders, army, "Split", { armyId: army.id, units }, `${nameOf(bot, army.location)} can't feed all our companies: ${sum(units)} get ready to leave`);
  }
}

/** Small armies at home march to the biggest one there. */
function gather(orders, home, posted) {
  const { bot } = orders;
  const { minCompanies } = bot.rules.data.bots.global.general;
  // The biggest may stand in a fort: it comes back to its city to take them in.
  const [main] = [...home, ...posted].filter((a) => !orders.busy.has(a.id)).sort((a, b) => power(bot.rules, b) - power(bot.rules, a));
  for (const a of home) {
    if (a !== main && !orders.busy.has(a.id) && sum(a.units) < minCompanies && a.location !== main.location && feeds(bot, a, main.location) && !marchTo(bot, a, main.location)?.winterPass) march(orders, a, main.location, `Join our army in ${nameOf(bot, main.location)}`);
  }
}

/** Every army of some size at home looks for the best province it is strong enough for. */
function attack(orders, home, armies, threats) {
  const { bot } = orders;
  const { state, realmId, rules, world } = bot;
  const G = rules.data.bots.global.general;
  if (threats.some((t) => t.inside)) return;
  const taken = new Set(armies.map((a) => a.move?.dest ?? a.location));
  const targets = borderOf(bot).filter((pid) => canEnter(state, realmId, pid) && hostile(state, realmId, state.provinces[pid].owner));
  const overseas = coastsToTake(bot, targets);
  const known = {};
  const near = threats.reduce((s, t) => s + t.power, 0);
  const total = armies.reduce((s, a) => s + power(rules, a), 0);
  let idle = false;
  for (const army of home) {
    if (orders.busy.has(army.id) || sum(army.units) < G.minCompanies) continue;
    const free = (pid) => !taken.has(pid);
    const plans = [...targets.filter(free).map((pid) => appraise(bot, army, pid, near, total)), ...overseas.filter(free).map((pid) => appraise(bot, army, pid, near, total, crossTo(known)))]
      .filter(Boolean).sort((a, b) => b.score - a.score);
    const [best] = plans;
    if (!best) {
      if (!raid(orders, army, targets.filter(free), seafarer(rules, world, realmId) ? overseas.filter(free) : [], known)) idle = true;
      continue;
    }
    if (!split(orders, army, best)) continue;
    if (best.sea) {
      bot.purse.pay({ gold: best.sea.cost });
      order(orders, army, "Embark", { armyId: army.id, provinceId: best.pid }, `Land in ${nameOf(bot, best.pid)} (${world.realms[state.provinces[best.pid].owner].name}): about ${Math.round(best.hours)} h to take it, across the sea from ${nameOf(bot, best.sea.port)}`);
    } else march(orders, army, best.pid, `${nameOf(bot, best.pid)} (${world.realms[state.provinces[best.pid].owner].name}) gains us most for the time: about ${Math.round(best.hours)} h to take it, best of ${plans.length} we are strong enough for`);
    taken.add(best.pid);
  }
  if (idle && armies.every((a) => state.provinces[a.move?.dest ?? a.location].owner === realmId)) declare(orders, armies, total);
}

/** Hostile coasts that don't border on our land, looked at every few hours. */
function coastsToTake({ rules, world, state, realmId, purse }, border) {
  const G = rules.data.bots.global.general;
  if (Math.floor(state.time / MS_PER_HOUR) % G.landingEveryHours !== 0 || !(purse.left("gold") > G.landingKeepGold)) return [];
  return Object.keys(world.seas.ofProvince).filter((pid) => !border.includes(pid) && canEnter(state, realmId, pid) && hostile(state, realmId, state.provinces[pid].owner)).sort();
}

/** An army with nothing to take robs the richest province in reach, if its ruler is a plunderer. Seafarers rob coasts across the sea too (`overseas`, D-203). It keeps the stance until it is home. */
function raid(orders, army, targets, overseas, known) {
  const { bot } = orders;
  const { rules, world, state, weights } = bot;
  const G = rules.data.bots.global.general;
  if (weights.plunder < G.raidFrom || !bot.allowed("Pillage", { armyId: army.id })) return false;
  const { notes, ...price } = rules.data.economy.resourceValue;
  const { lootPctOfProductionPerHour: share } = rules.buildings.raiding;
  const sails = seafarer(rules, world, bot.realmId);
  const plans = [...targets, ...overseas].filter((pid) => !recentlyRaided({ penalties: state.provinces[pid].penalties ?? [] }, state.time)
    && !Object.values(state.armies).some((a) => a.role === "field" && armyProvince(a, state.time) === pid)).map((pid) => {
    const prize = Object.entries(baseProduction(rules.terrain, world.provinces[pid])).reduce((s, [r, v]) => s + v * (price[r] ?? 0), 0) * share * raidLootFactor(rules, world, bot.realmId, pid) * G.raidHours;
    const by = (wayTo) => {
      const force = party(bot, army, pid, wayTo);
      if (!force || sum(force.units) < G.minRaiders) return { perHour: 0 };
      const way = wayTo(bot, { ...army, units: force.units, raiding: true }, pid);
      if (!way || way.winterPass || !inTime(bot, way.hours + G.raidHours) || !passes(bot, { ...army, units: force.units }, way, pid) || (way.sea && (way.hours > G.landingMaxHours || bot.purse.left("gold") < way.sea.cost + G.landingKeepGold))) return { perHour: 0 };
      const order = way.sea?.shore ? sails.ashoreDamage : 1; // strength counts squared, damage once
      if (power(rules, force) * Math.sqrt(order) < G.margin * guardsOf(bot, pid)) return { perHour: 0 };
      const loot = prize - 2 * (way.sea?.cost ?? 0);
      return { pid, loot, sea: way.sea ?? null, rest: force.rest, stay: force.stay, perHour: loot / (2 * way.hours + G.raidHours) };
    };
    // Seafarers take whichever way pays better, also to a coast on their own border.
    const ways = [targets.includes(pid) && marchTo, sails && world.seas.ofProvince[pid] && crossTo(known)].filter(Boolean).map(by);
    return ways.reduce((a, b) => (b.perHour > a.perHour ? b : a), { perHour: 0 });
  }).filter((x) => x.perHour >= G.raidMinPerHour).sort((a, b) => b.perHour - a.perHour);
  const [best] = plans;
  if (!best) return false;
  if (!split(orders, army, best)) return false;
  orders.out.push({ type: "Pillage", payload: { armyId: army.id }, why: "Nothing we can take is in reach: live off our neighbours instead" });
  if (best.sea) {
    bot.purse.pay({ gold: best.sea.cost });
    return order(orders, army, "Embark", { armyId: army.id, provinceId: best.pid }, `Raid the coast of ${nameOf(bot, best.pid)} from the sea: about ${Math.round(best.loot)} gold worth of loot in ${G.raidHours} h`);
  }
  return march(orders, army, best.pid, `Raid ${nameOf(bot, best.pid)}: about ${Math.round(best.loot)} gold worth of loot in ${G.raidHours} h`);
}

/** Those who don't go stay behind as an army of their own. False if that can't be done. */
function split({ bot, out }, army, { pid, rest, stay }) {
  if (!(sum(rest) > 0)) return true;
  const payload = { armyId: army.id, units: rest };
  if (!bot.allowed("Split", payload)) return false;
  out.push({ type: "Split", payload, why: `${sum(rest)} companies stay at home, not for ${nameOf(bot, pid)}: ${stay.join(", ")}` });
  return true;
}

/**
 * The companies that go: those worth most on that land for what they eat, as many as live off it when
 * they get there. Whole ones stay: slow engines (new ones are built at the siege), soldiers who fight
 * badly on such land, and levies the harvest would call back before the end. `stay`: why.
 */
function party(bot, army, pid, wayTo = marchTo) {
  const { rules, world, state } = bot;
  const G = rules.data.bots.global.general;
  const { terrain } = world.provinces[pid];
  const way = wayTo(bot, army, pid);
  if (!way) return null;
  const { season } = seasonThen(bot, way.arriveAt);
  const harvestAt = nextRest(bot, rules.data.bots.global.levies.onlyIfInvaded);
  const called = sum(army.homes) > 0 && way.arriveAt + hoursToTake(bot, pid) * MS_PER_HOUR > harvestAt;
  const worth = (u) => (rules.units[u].value * terrainMultiplier(rules, u, terrain)) / supplyWeight(rules.terrain, rules.units[u], terrain, season);
  const isLevy = (u) => rules.units[u].tags.includes("Levy");
  const stay = [];
  // In the last season nobody is saved for later: what counts is the loss of the whole campaign (appraise).
  const maxLoss = lastSeason(bot, way.arriveAt) ? G.leaveLossPctPerHour : G.maxLossPctPerHour * (season === "winter" ? 1 - bot.weights.winterCaution : 1);
  const order = Object.keys(army.units).sort((a, b) => (isLevy(a) - isLevy(b)) || worth(b) - worth(a));
  const units = { ...army.units };
  const rest = {};
  const crew = engineers(bot, army, pid); // somebody has to build the engines there (D-338)
  const spare = (u) => Math.floor((units[u] ?? 0) - (crew[u] ?? 0));
  const leaveOut = (list, why) => {
    for (const u of list) {
      if (!(spare(u) > 0)) continue;
      rest[u] = spare(u);
      units[u] -= rest[u];
      if (units[u] < 0.01) delete units[u];
      if (!stay.includes(why)) stay.push(why);
    }
  };
  leaveOut(order.filter((u) => rules.units[u].tags.includes("Siege")), "engines are too slow");
  if (called) leaveOut(order.filter(isLevy), "the harvest would call the levies back");
  // Those who see far come along anywhere.
  const poor = order.filter((u) => units[u] >= 1 && !rules.units[u].scout && terrainMultiplier(rules, u, terrain) < G.poorFit);
  if (sum(units) - poor.reduce((s, u) => s + spare(u), 0) >= G.minCompanies) leaveOut(poor, `they fight badly in ${rules.terrain.names?.[terrain] ?? terrain}`);
  const loss = () => armyLosses(rules, world, state, { ...army, units }, pid, season).pctPerHour;
  while (loss() > maxLoss) {
    const out = order.findLast((u) => spare(u) >= 1);
    if (!out || sum(units) - 1 < 1) return null;
    units[out] -= 1;
    if (units[out] < 0.01) delete units[out];
    rest[out] = (rest[out] ?? 0) + 1;
    if (!stay.includes("the land can't feed all of us")) stay.push("the land can't feed all of us");
  }
  return { units, rest, stay };
}

/** The garrison that fights in the open: behind walls it is starved out, or lets raiders pass. Unseen, it is a guess. */
function guardsOf({ rules, state }, pid) {
  const { owner, fortLevel } = state.provinces[pid];
  const garrison = Object.values(state.armies).find((a) => a.role === "garrison" && a.location === pid && a.owner === owner && a.units);
  if (fortLevel > 0) return 0;
  if (garrison) return power(rules, garrison);
  return isMinor(owner) ? rules.data.bots.global.general.minorGarrison * rules.data.bots.global.intel.companyValue : 0;
}

/** What a province is worth per hour it takes to win it, and who goes; null if it is too strong or too poor. */
function appraise(bot, army, pid, nearPower, total, wayTo = marchTo) {
  const { rules, world, state, realmId, weights } = bot;
  const G = rules.data.bots.global.general;
  const p = state.provinces[pid];
  const minor = isMinor(p.owner);
  const force = party(bot, army, pid, wayTo);
  if (!force || sum(force.units) < G.minCompanies) return null;
  const margin = G.margin - G.marginPerRisk * weights.riskTolerance;
  const strength = power(rules, force);
  const field = Object.values(state.armies).filter((a) => a.role === "field" && hostile(state, realmId, a.owner) && armyProvince(a, state.time) === pid).reduce((s, a) => s + power(rules, a), 0);
  const guards = guardsOf(bot, pid);
  // Enemy armies next to our land may come after us, or fall on it behind our back: all we have counts against them.
  if (strength < margin * (field + guards) || total < margin * (nearPower - field) * G.nearbyShare) return null;
  const going = { ...army, units: force.units };
  const way = wayTo(bot, going, pid);
  if (!way || way.winterPass) return null;
  if (way.sea && (way.hours > G.landingMaxHours || bot.purse.left("gold") < way.sea.cost + G.landingKeepGold)) return null;
  const seen = forecastBattle(rules, world, { ...state, armies: { ...state.armies, [army.id]: going } }, army.id, { province: pid, landing: Boolean(way.sea?.shore) });
  if (seen?.winner !== undefined && !wins(bot, army, pid, seen)) return null;
  if (!passes(bot, going, way, pid)) return null;
  const hours = way.hours + hoursToTake(bot, pid);
  if (!inTime(bot, hours)) return null;
  if (way.lossPct + lossBetween(bot, going, pid, way.arriveAt, state.time + hours * MS_PER_HOUR) > G.maxCampaignLossPct * (1 + weights.riskTolerance)) return null;
  const zeal = minor ? 0.5 + weights.expansionFocus : 0.5 + weights.aggression;
  return { pid, hours, rest: force.rest, stay: force.stay, sea: way.sea ?? null, score: (((world.provinces[pid].vp + G.landWorth) * zeal) / hours) * (way.sea ? G.landingWorth : 1) };
}

/** Our strength in a war of our own making against a neighbour: allies who border it may be called, and count for a part. */
function attackPower(bot, strength, r) {
  const { helpShare } = bot.rules.data.bots.global.war;
  const { state, realmId } = bot;
  const near = (x) => neighbours({ ...bot, realmId: x }).includes(r) && relationStatus(state, x, r) !== "truce";
  return strength + helpShare * alliesOf(state, realmId).filter(near).reduce((s, x) => s + powerGuess(bot, x), 0);
}

/** Is there a province of a realm one of our armies could set out for at once, were we at war with it (D-337)? */
function prey(bot, armies, r) {
  const { rules, state, realmId } = bot;
  const war = { ...bot, state: { ...state, relations: { ...state.relations, [pairKey(realmId, r)]: { status: "war", since: state.time, attacker: realmId } } } };
  const threats = threatsTo(war);
  if (threats.some((t) => t.inside)) return false;
  const near = threats.reduce((s, t) => s + t.power, 0), total = armies.reduce((s, a) => s + power(rules, a), 0);
  const ready = armies.filter((a) => !bot.busy.has(a.id) && sum(a.units) >= rules.data.bots.global.general.minCompanies);
  return borderOf(war).some((pid) => state.provinces[pid].owner === r && canEnter(war.state, realmId, pid) && ready.some((a) => appraise(war, a, pid, near, total)));
}

/** Nothing to take: every few hours, think of war against a neighbour we are strong enough for, the one whose land and place in the ranking make it the best prize. */
function declare(orders, armies, strength) {
  const { bot } = orders;
  const { rules, world, state, realmId, weights } = bot;
  const W = rules.data.bots.global.war;
  if (state.time < W.fromDay * MS_PER_DAY || Math.floor(state.time / MS_PER_HOUR) % W.everyHours !== 0) return;
  if (!warSeason(bot) || weights.aggression < W.minAggression) return;
  if (warsOf(state, realmId).length >= W.maxWars) return;
  // While one side is winning, the others are not our enemies: coalition.js decides on war with that one.
  if (weights.balanceOfPower >= rules.data.bots.global.balance.holdBackFrom && leaderAgainst(bot)) return;
  // Its allies will be called to its defence: they count too, if not in full.
  const guess = (r) => powerGuess(bot, r) + W.allyShare * alliesOf(state, r).reduce((s, x) => s + powerGuess(bot, x), 0);
  const odds = warOdds(W, weights.aggression);
  const { share: ours } = sideOf(world, state, realmId);
  const prize = (r) => { const { share } = sideOf(world, state, r); return share > ours ? 1 + W.rival : 1; };
  const best = neighbours(bot).filter((r) => relationStatus(state, realmId, r) === "peace").map((r) => ({ r, times: attackPower(bot, strength, r) / Math.max(1, guess(r)) }))
    .filter((x) => x.times >= odds && bot.allowed("DeclareWar", { realmId: x.r }))
    .sort((a, b) => Math.min(b.times, W.enoughOdds) * prize(b.r) - Math.min(a.times, W.enoughOdds) * prize(a.r) || b.times - a.times || (a.r < b.r ? -1 : 1))
    .find((x) => prey(bot, armies, x.r));
  if (!best) return;
  const catchUp = prize(best.r) > 1 ? ", and its side is ahead of ours" : behind(world, state, realmId) > 0 ? ", and we need its land to catch up" : ", and its land secures our lead";
  orders.out.push({ type: "DeclareWar", payload: { realmId: best.r }, why: `War on ${world.realms[best.r].name}${alliesOf(state, best.r).length ? ", even with its allies" : ""}: with those who would help us we are about ${best.times.toFixed(1)} times as strong${catchUp}` });
}
