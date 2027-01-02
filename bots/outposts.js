// Border and coastal forts (GDD §7, §18, D-208, D-222). A fort is worth nothing without an army in it, so a bot builds
// only where one of its armies stands ready to go in, and only towards realms it is at war with:
//   - outposts (a behaviour of bots/index.js) raises them, one work at a time. First where an enemy is coming, then
//     where a fort closes most: few other ways lead from that enemy into our land, and much lies behind.
//   - general.js mans them, with what this file tells it: which forts face whom, and which army is fit for one.

import { buildersBusy, realmCost } from "../engine/greatWorks.js";
import { atWar } from "../engine/diplomacy.js";
import { battleOf } from "../engine/battles.js";
import { BORDER_FORT_ID, borderFortCost, borderFortDef, fortPoint, fortSites } from "../engine/borderForts.js";
import { isSea, portSeas } from "../engine/coasts.js";
import { planMove } from "../engine/movement.js";
import { samePoint } from "../engine/roads.js";
import { armyProvince } from "../engine/supply.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { isMinor, ownArmies, power, sum } from "./intel.js";
import { feeds } from "./quarters.js";

/**
 * @typedef {object} Site  a place for a fort, and what threatens it
 * @property {string} pid
 * @property {string} to       the neighbour or the sea it faces
 * @property {string} enemy    the realm at war with us that could come this way
 * @property {number} near     the power of its armies that we see at the other end, or on their way ashore
 * @property {number} coming   the power of those among them that are on this very road, or about to land
 * @property {number} worth
 * @property {number} level    of the fort that stands there; 0 without one
 */

/** The end of the road an army is walking to. */
const headsFor = (leg) => leg && (leg.toFrac >= leg.fromFrac ? leg.b : leg.a);

/** The major realms at war with us. */
const enemies = ({ state, realmId }) => Object.keys(state.realms).filter((r) => r !== realmId && !isMinor(r) && atWar(state, realmId, r));

/** Every place where a fort would face an enemy, the most pressing first. @returns {Site[]} */
function frontSites(bot) {
  const { rules, world, state, realmId } = bot;
  const B = rules.data.bots.global.outposts;
  const foes = enemies(bot);
  if (!foes.length) return [];
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const { capital } = state.realms[realmId];
  const sites = [];
  for (const pid of own) {
    for (const to of fortSites(world.provinces[pid], rules.buildings)) {
      const sea = isSea(world, to);
      const enemy = sea ? landsFrom(bot, foes, pid, to) : foes.find((r) => r === state.provinces[to].owner);
      if (!enemy) continue;
      const might = (list) => list.reduce((s, a) => s + power(rules, a), 0);
      const there = sea ? landing(bot, pid, to).map((v) => v.army) : Object.values(state.armies).filter((a) => a.role === "field" && foes.includes(a.owner) && armyProvince(a, state.time) === to);
      const near = might(there), coming = sea ? near : might(there.filter((a) => headsFor(a.move?.leg) === pid));
      sites.push({ pid, to, enemy, near, coming, sea, level: state.provinces[pid].borderForts?.[to]?.level ?? 0 });
    }
  }
  const ways = (s) => sites.filter((x) => x.enemy === s.enemy && x.sea === s.sea).length;
  return sites.map((s) => ({ ...s, worth: ((world.provinces[s.pid].vp + B.landWorth) * (s.pid === capital ? B.capitalWorth : 1) * (s.sea ? B.seaWorth : 1)) / ways(s) }))
    .sort((a, b) => (b.near > 0) - (a.near > 0) || b.worth - a.worth || (`${a.pid}|${a.to}` < `${b.pid}|${b.to}` ? -1 : 1));
}

/** Hostile armies on their ships that are about to land at a province's port towards a sea. */
const landing = ({ world, state, realmId }, pid, zone) => Object.values(state.voyages ?? {}).filter((v) => atWar(state, realmId, v.owner) && v.leg?.to === pid && portSeas(world.provinces[pid], zone).includes(v.leg.from));

/** The enemy who could land at this port, from any of its seas: one on its way, or one with a coast on one. */
const landsFrom = (bot, foes, pid, zone) => landing(bot, pid, zone)[0]?.owner ?? foes.find((r) => portSeas(bot.world.provinces[pid], zone).some((z) => bot.world.seas.zones[z].coasts.some((c) => bot.state.provinces[c].owner === r)));

/** Does an army in this fort stand up to them? Its walls count as so many more men. */
export const holds = ({ rules }, strength, level, against) => strength * (1 + (level ? borderFortDef(rules.buildings, level).defenderBonus : 0)) >= against;

/** Hours to march to a fort, or to where one would stand. */
export function hoursToSite({ rules, world, state }, army, { pid, to }) {
  const plan = planMove(rules, world, state, army, state.time, { province: pid, toward: to, frac: fortPoint(state, pid, to)?.f ?? rules.buildings.borderForts.position });
  return plan ? (plan.arriveAt - state.time) / MS_PER_HOUR : Infinity;
}

/** The fort site an army stands at, or null. */
export const postOf = (bot, army) => (army.road && !army.move ? frontSites(bot).find((s) => s.level && samePoint(army.road, fortPoint(bot.state, s.pid, s.to))) ?? null : null);

/**
 * Why an army should not be in a fort, or null if it is fit for it. One that stands in it (`inside`) leaves only when
 * too many really come: they may be seen from the fort alone, and it would go in and out for ever.
 */
export function unfit(bot, army, site, inside = false) {
  const { rules, world, state } = bot;
  if (sum(army.units) < rules.data.bots.global.outposts.minCrew) return "too few of us are left to hold the fort";
  if (site.near > 0) return holds(bot, power(rules, army), site.level, inside ? site.coming : site.near) ? null : `${world.realms[site.enemy].name} comes with too many for the fort`;
  if (sum(army.homes) > 0) return "nobody is near, and our levies can't go home from the fort"; // engine/orders/levies.js: only from a city
  return feeds(bot, army, site.pid) ? null : `${world.provinces[site.pid].name} can't feed us`;
}

/** Forts of our own that face an enemy and that none of ours stands in or marches to. */
export function emptyPosts(bot) {
  const { state } = bot;
  const there = (a, p) => (a.road && !a.move && samePoint(a.road, p)) || (a.move?.point && samePoint(a.move.point, p));
  return frontSites(bot).filter((s) => s.level && !ownArmies(bot).some((a) => there(a, fortPoint(state, s.pid, s.to))));
}

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function outposts(bot) {
  const { rules, world, state, realmId, weights, allowed, purse } = bot;
  const { levels, keepGold, maxHours } = rules.data.bots.global.outposts;
  const sites = frontSites(bot);
  if (!sites.length) return [];
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  if (own.some((pid) => state.provinces[pid].construction.some((j) => j.building === BORDER_FORT_ID))) return [];
  // Those who stand idle at home, less those the empty forts wait for already.
  const idle = ownArmies(bot).filter((a) => !a.move && !a.wait && !a.road && !state.embarks[a.id] && state.provinces[a.location].owner === realmId && !battleOf(state, a.id));
  const empty = emptyPosts(bot);
  const crewFor = (s) => idle.filter((a) => !unfit(bot, a, { ...s, level: s.level + 1 }) && hoursToSite(bot, a, s) <= maxHours).length > empty.length;
  const top = Math.min(rules.buildings.borderForts.levels.length, 1 + Math.floor(weights.castleFocus * levels));
  // A new fort needs a crew at hand; one that stands is made stronger while somebody is in it.
  const best = sites.find((s) => {
    if (s.level >= top || buildersBusy(world, state, s.pid) || (s.level ? empty.some((x) => x.pid === s.pid && x.to === s.to) : !crewFor(s))) return false;
    const cost = realmCost(rules, world, state, realmId, "build", borderFortCost(rules.buildings, rules.terrain, s.level + 1, world.provinces[s.pid]));
    return purse.covers(cost, keepGold) && allowed("Build", { provinceId: s.pid, building: BORDER_FORT_ID, toward: s.to });
  });
  if (!best) return [];
  purse.pay(realmCost(rules, world, state, realmId, "build", borderFortCost(rules.buildings, rules.terrain, best.level + 1, world.provinces[best.pid])));
  const facing = best.sea ? `the ${portSeas(world.provinces[best.pid], best.to).map((z) => world.seas.zones[z].name).join(" and ")}` : world.provinces[best.to].name;
  return [{ type: "Build", payload: { provinceId: best.pid, building: BORDER_FORT_ID, toward: best.to }, why: `${borderFortDef(rules.buildings, best.level + 1).name} in ${world.provinces[best.pid].name} towards ${facing}: ${world.realms[best.enemy].name} ${best.near > 0 ? "is coming" : "could come"} this way` }];
}
