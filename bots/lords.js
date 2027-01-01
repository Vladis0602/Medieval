// What bot realms do about their lords (M8, D-131; M11, D-150). Every hour:
//   Ransoms   ask the usual price for captives, and buy our own back if the price is fair.
//   Command   the best free commander takes over the army in his city. A bigger army without one gets
//             a lord from elsewhere, idle or leading only a handful, if he can ride there soon.
//   Appoint   an army worth it that still has nobody: a new commander for gold, who rides there next.
//             It adds about as much to such an army as the soldiers the gold would buy, so they wait.
//             With every place taken, a Training Grounds is raised to the level that gives one more.
// The ruler stays home: his death would start a succession crisis. A behaviour of bots/index.js.

import { realmCost } from "../engine/greatWorks.js";
import { captivesFrom, captivesHeldBy, defaultRansom } from "../engine/captives.js";
import { commanderSlots, lordProvince, realmCharacters, rideTo } from "../engine/commanders.js";
import { battleOf } from "../engine/battles.js";
import { workCost } from "../engine/buildings.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { ownArmies, power, sum, valueOf } from "./intel.js";
import { castleAhead } from "./siegeTrain.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function lords(bot) {
  const { rules, state, realmId, purse } = bot;
  const { maxRansomMultiple, keepGold } = rules.data.bots.global.lords;
  const out = [];
  for (const c of captivesHeldBy(state, realmId)) {
    if (c.captivity.ransom === null) out.push({ type: "Ransom", payload: { characterId: c.id, gold: defaultRansom(rules, c) }, why: `${c.name} is our captive: ask the usual ransom` });
  }
  for (const c of captivesFrom(state, realmId)) {
    const price = c.captivity.ransom;
    if (price === null || price > defaultRansom(rules, c) * maxRansomMultiple || !purse.covers({ gold: price }, keepGold)) continue;
    purse.pay({ gold: price });
    out.push({ type: "Ransom", payload: { characterId: c.id, gold: price }, why: `Buy ${c.name} back: the price is fair and enough gold is left` });
  }
  return [...out, ...commands(bot)];
}

/** One army per city: those beside it are about to join it (general.js). */
function biggestInEachCity(rules, state, realmId) {
  const at = {};
  for (const a of ownArmies({ state, realmId })) if (!at[a.location] || power(rules, a) > power(rules, at[a.location])) at[a.location] = a;
  return Object.values(at);
}

/** Who leads what: first those on the spot, then those who can ride there, then somebody new. */
function commands(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const { maxRideHours, appointFrom } = rules.data.bots.global.lords;
  const { minCompanies } = rules.data.bots.global.general;
  const serving = realmCharacters(state, realmId).filter((c) => c.role === "commander" && c.status === "free").sort((a, b) => b.martial - a.martial);
  const free = serving.filter((c) => !c.armyId && !c.travel);
  const expected = new Set(serving.map((c) => c.travel?.armyId)); // somebody is riding there already
  const standing = biggestInEachCity(rules, state, realmId).filter((a) => !a.move && !a.road && !battleOf(state, a.id));
  const out = [];
  const waiting = [];
  for (const a of standing) {
    if (a.commanderId) continue;
    const i = free.findIndex((c) => lordProvince(state, c) === a.location);
    if (i < 0) { if (sum(a.units) >= minCompanies && !expected.has(a.id)) waiting.push(a); continue; }
    const [c] = free.splice(i, 1);
    out.push({ type: "AssignCommander", payload: { characterId: c.id, armyId: a.id }, why: `An army has no commander: ${c.name} (martial ${c.martial}) is the best lord there` });
  }
  const handful = serving.filter((c) => standing.some((a) => a.id === c.armyId && sum(a.units) < minCompanies));
  const riders = [...free, ...handful];
  // First where a strong castle is besieged: with him there, engines can be built (D-338).
  const siege = (a) => castleAhead(bot, a) !== null;
  for (const a of waiting.sort((x, y) => siege(y) - siege(x) || power(rules, y) - power(rules, x))) {
    const [ride] = riders.map((c) => ({ c, ride: rideTo(rules, world, state, c, a) })).filter((x) => x.ride)
      .map((x) => ({ c: x.c, hours: (x.ride.arriveAt - state.time) / MS_PER_HOUR }))
      .filter((x) => x.hours <= maxRideHours && allowed("AssignCommander", { characterId: x.c.id, armyId: a.id }))
      .sort((x, y) => y.c.martial - x.c.martial || x.hours - y.hours);
    if (!ride) continue;
    riders.splice(riders.indexOf(ride.c), 1);
    expected.add(a.id);
    out.push({ type: "AssignCommander", payload: { characterId: ride.c.id, armyId: a.id }, why: `${Math.round(sum(a.units))} companies in ${world.provinces[a.location].name} have no commander: ${ride.c.name} (martial ${ride.c.martial}) can be there in ${Math.ceil(ride.hours)} h` });
  }
  if (riders.some((c) => !c.armyId)) return out; // somebody is still to be had
  // A marching army counts too: the new man rides to it when it stands.
  const led = new Set(out.map((t) => t.payload.armyId));
  const needy = ownArmies(bot).filter((a) => !a.commanderId && !led.has(a.id) && !expected.has(a.id)).map((a) => ({ a, value: valueOf(rules, a.units) })).sort((x, y) => y.value - x.value)[0];
  return needy?.value >= appointFrom ? [...out, ...appoint(bot, needy.a)] : out;
}

/** A new commander for an army nobody can lead; without a free place, the building that gives one. */
function appoint(bot, army) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  const { keepGold, saveFromShare } = rules.data.bots.global.lords;
  const { cost } = rules.data.traits.appointment;
  const { used, limit, max } = commanderSlots(rules, state, realmId);
  const where = `our army in ${world.provinces[army.location].name} has nobody to lead it`;
  if (state.realms[realmId].upkeepUnpaid) return [];
  if (used < limit) {
    if (!purse.covers(cost, keepGold)) {
      if (purse.covers({ gold: cost.gold * saveFromShare })) purse.pay(cost); // the rest comes in soon: no soldiers before him
      return [];
    }
    if (!allowed("AppointCommander", {})) return [];
    purse.pay(cost);
    return [{ type: "AppointCommander", payload: {}, why: `Appoint a commander: ${where}` }];
  }
  return limit < max ? raiseSlot(bot, where) : [];
}

/** Raise the building that gives a place for a commander, where it is highest already; one work at a time. */
function raiseSlot({ rules, world, state, realmId, allowed, purse }, where) {
  const B = rules.buildings;
  const { keepGold } = rules.data.bots.global.lords;
  const plans = [];
  for (const [id, def] of Object.entries(B.buildings)) {
    const at = def.effects?.realmCommanderSlotAtLevel;
    if (!at) continue;
    for (const pid of world.provinceIds) {
      const p = state.provinces[pid];
      const level = p.owner === realmId ? p.buildings[id] ?? 0 : 0;
      if (level < 1 || level >= at) continue;
      if (p.construction.some((j) => j.building === id)) return [];
      plans.push({ pid, id, name: def.name, level: level + 1, cost: realmCost(rules, world, state, realmId, "build", workCost(rules, world.provinces[pid], p, id, level + 1)) });
    }
  }
  const best = plans.sort((a, b) => b.level - a.level).find((x) => purse.covers(x.cost, keepGold) && allowed("Build", { provinceId: x.pid, building: x.id }));
  if (!best) return [];
  purse.pay(best.cost);
  return [{ type: "Build", payload: { provinceId: best.pid, building: best.id }, why: `${best.name} ${best.level} in ${world.provinces[best.pid].name}, on the way to a place for one more commander: ${where}` }];
}
