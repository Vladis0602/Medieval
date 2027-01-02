// Siege stances (M7, GDD §14, D-121): what siege engines do to a fort's walls, and the assault on them.
//
//   Blockade  the garrison eats its food and then starves (engine/capture.js). It goes on under
//             every stance.
//   Bombard   the besieging realm's siege engines (tag Siege) also wear the walls down, on every
//             economy tick. At 0 HP the walls are breached.
//   Assault   a battle against the garrison with the fort's bonuses (engine/orders/battles.js).
//             While the walls stand, engines hit them instead of the garrison; once they are breached,
//             before or during the assault, every fort bonus is gone.
//
//   Allies besiege together (D-123): the armies and engines of the leading realm and its allies count as
//   one force. The realm that began the siege leads: it picks the stance and gets the province. If it
//   leaves, an ally there leads on. An assault is each realm's own choice; allies can join one under way.
//   Sally     the garrison attacks every besieger in the open for one combat round, then returns behind
//             the walls (D-125). It is over at once, so the siege goes on without a pause.
// Pure functions: the ticks, the orders and the forecast (engine/forecast.js) all use these.

import { createBattle, fightRound, fortDamagePerHour } from "./combat.js";
import { wallHp } from "./forts.js";
import { sideOf } from "./battles.js";
import { bestEffect } from "./characters.js";
import { allied } from "./diplomacy.js";
import { siegeHunger } from "./blockades.js";
import { garrisonOf } from "./garrisons.js";
import { MS_PER_HOUR } from "./time.js";

/** Stances that last (an assault is a battle, not a stance). */
export const SIEGE_STANCES = Object.freeze(["blockade", "bombard"]);

/**
 * Damage per game hour that the siege engines among these companies do to a fort's walls.
 * @param {import("./rules.js").Rules} rules
 * @param {Record<string, number>} units
 * @param {number} level
 * @param {string} terrain
 * @param {Record<string, number>} [effects]  of the commanders there (sideOf): a Siege Engineer's engines hit harder
 */
export function engineDamagePerHour(rules, units, level, terrain, effects = {}) {
  if (level <= 0) return 0;
  let sum = 0;
  for (const [id, n] of Object.entries(units)) {
    if (n > 0 && rules.units[id].tags.includes("Siege")) sum += n * fortDamagePerHour(rules, id, level, terrain);
  }
  return sum * (1 + (effects.fortDamagePct ?? 0));
}

/** How much faster than a day per day a blockade eats the garrison's food and strength: faster with a Cruel commander, slower while the Port brings food (D-196). */
export function blockadeSpeed(rules, world, state, armies, pid) {
  return (1 + bestEffect(rules, state, armies, "blockadeSpeedPct")) * siegeHunger(rules, world, state, pid);
}

/**
 * The armies besieging or occupying a province's city on a realm's side: its own first, then its allies'.
 * Raiding armies take no part (D-099).
 * @returns {any[]}
 */
export function besiegers(state, pid, realm) {
  return Object.values(state.armies)
    .filter((a) => a.location === pid && a.role === "field" && !a.move && !a.road && !a.raiding && (a.owner === realm || allied(state, realm, a.owner)))
    .sort((x, y) => Number(y.owner === realm) - Number(x.owner === realm)); // stable: army order within each
}

/** The realms among these armies, in order, each once. */
export const realmsOf = (armies) => [...new Set(armies.map((a) => a.owner))];

/** Walls after `hours` of battering; what rounding leaves of the last stone counts as breached. */
export function batter(hp, perHour, hours) {
  const left = hp - perHour * hours;
  return left <= 1e-6 ? 0 : left;
}

/**
 * The siege of a province, or null: only while a garrison holds out against an occupier.
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state
 * @param {string} pid
 * @returns {null|{realm: string, realms: string[], stance: string, armies: string[], garrison: string, fortLevel: number, hp: number, fullHp: number, breached: boolean, perHour: number, speed: number, breachAt: number|null}}
 *   realm: the leader; realms: all who besiege it; perHour: what the besieger's engines could do; speed: how fast food and garrison dwindle (1 = normal); breachAt: when they breach the walls (null unless bombarding)
 */
export function siegeStatus(rules, world, state, pid) {
  const p = state.provinces[pid];
  const o = p?.occupation;
  const garrison = o && garrisonOf(state, pid, p.owner);
  if (!garrison || !(p.fortLevel > 0)) return null;
  const force = besiegers(state, pid, o.realm);
  const armies = force.map((a) => a.id);
  const { terrain } = world.provinces[pid];
  const side = sideOf(rules, state, armies, pid);
  const perHour = engineDamagePerHour(rules, side.units, p.fortLevel, terrain, side.effects);
  const breached = p.fortHp <= 0;
  return {
    realm: o.realm, realms: realmsOf(force), stance: o.stance, armies, garrison: garrison.id, fortLevel: p.fortLevel,
    hp: p.fortHp, fullHp: wallHp(rules, world, state, pid), breached, perHour, speed: blockadeSpeed(rules, world, state, force, pid),
    breachAt: o.stance === "bombard" && !breached && perHour > 0 ? state.time + (p.fortHp / perHour) * MS_PER_HOUR : null,
  };
}

/**
 * The battle an assault starts with. Breached walls give no bonus at all (GDD §14).
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state
 * @param {string} pid
 * @param {string[]} attackers  army ids
 * @param {string[]} defenders
 */
export function createAssault(rules, world, state, pid, attackers, defenders) {
  const geo = world.provinces[pid];
  const p = state.provinces[pid];
  const breached = p.fortHp <= 0;
  return createBattle(rules, {
    attacker: sideOf(rules, state, attackers, pid),
    defender: sideOf(rules, state, defenders, pid),
    terrain: geo.terrain,
    river: geo.features.includes("river"),
    fortLevel: breached ? 0 : p.fortLevel,
    breached,
  });
}

/** The garrison (side a) against every besieging army (side b), in the open. */
export function createSally(rules, world, state, pid, siege) {
  const geo = world.provinces[pid];
  return createBattle(rules, {
    attacker: sideOf(rules, state, [siege.garrison], pid),
    defender: sideOf(rules, state, siege.armies, pid),
    terrain: geo.terrain,
    river: geo.features.includes("river"),
    fortLevel: 0,
  });
}

/** Did the besiegers break in the sally's round? Then they retreat and the siege is over. */
export const besiegersBroke = (combat) => combat.over && combat.winner !== "b";

/** From when a besieged garrison may sally (again), in game ms. */
export function nextSallyAt(rules, prov) {
  const last = prov.occupation?.salliedAt ?? null;
  return last === null ? 0 : last + rules.buildings.fortifications.sallyCooldownHours * MS_PER_HOUR;
}

/**
 * One round of an assault: the fighting, then the engines' work on walls that still stand.
 * @param {import("./rules.js").Rules} rules
 * @param {any} combat
 * @param {number} hp  the walls before the round
 * @param {import("./combat.js").RandomSource} random
 * @returns {{combat: any, hp: number, breached: boolean}}  breached: the walls fell in this round
 */
export function assaultRound(rules, combat, hp, random) {
  const level = combat.fortLevel;
  const next = fightRound(rules, combat, random);
  if (!level) return { combat: next, hp, breached: false };
  const left = batter(hp, engineDamagePerHour(rules, combat.sides.a.units, level, combat.terrain, combat.sides.a.effects), rules.time.combatRoundMs / MS_PER_HOUR);
  if (left > 0) return { combat: next, hp: left, breached: false };
  return { combat: { ...next, fortLevel: 0, breached: true }, hp: 0, breached: true };
}
