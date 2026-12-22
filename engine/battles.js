// Battle helpers (M5, GDD §10, D-096): who is hostile, which troops in a province fight, and which
// battle an army is in. Pure reads of the state; the battle orders and rounds are in
// engine/orders/battles.js, the fighting itself in engine/combat.js.

import { atWar } from "./diplomacy.js";
import { MINOR_PREFIX } from "./world.js";
import { samePoint } from "./roads.js";
import { battleEffects, bestEffect } from "./characters.js";
import { deedEffect } from "./captives.js";

const isMinor = (id) => id.startsWith(MINOR_PREFIX);

/**
 * Two owners whose troops fight when they meet: realms at war, or a realm and an independent
 * minor (minors can be attacked at any time). Minors never fight each other.
 * @param {any} state
 * @param {string} a  realm or minor id
 * @param {string} b
 */
export function hostile(state, a, b) {
  if (a === b) return false;
  if (isMinor(a) && isMinor(b)) return false;
  return isMinor(a) || isMinor(b) || atWar(state, a, b);
}

/**
 * Where troops can fight: a province's city ({province}), or a point on a road ({province, road},
 * province = the side of the border the point is on) (D-097).
 * @typedef {{province: string, road?: {a: string, b: string, f: number}|null}} Place
 */

/**
 * Troops in a city that take part in a field battle, in army order: field armies standing there
 * (not on the move or out on a road), and the province's garrison if it has no fort or its own
 * realm's field army is there to fight beside (it sallies out, D-097). A garrison alone behind
 * walls doesn't come out: taking a fort is a siege (M7).
 * @param {any} state
 * @param {string} pid
 * @returns {any[]} armies
 */
export function fighters(state, pid) {
  const fort = state.provinces[pid]?.fortLevel ?? 0;
  const field = Object.values(state.armies).filter((a) => a.location === pid && a.role === "field" && !a.move && !a.road);
  return Object.values(state.armies).filter((a) => a.location === pid && !a.move && !a.road &&
    (a.role === "field" || (a.role === "garrison" && (fort === 0 || field.some((f) => f.owner === a.owner)))));
}

/**
 * Troops that fight at a place: a city's (fighters), or the field armies halted at a road point.
 * @param {any} state
 * @param {Place} place
 */
export function fightersAt(state, place) {
  if (!place.road) return fighters(state, place.province);
  return Object.values(state.armies).filter((a) => a.role === "field" && !a.move && samePoint(a.road, place.road));
}

/** Is a battle at this place? */
function battleIsAt(b, place) {
  return place.road ? Boolean(b.road) && samePoint(b.road, place.road) : !b.road && b.provinceId === place.province;
}

/** The battle under way at a place, or null. */
export function battleAt(state, place) {
  for (const b of Object.values(state.battles ?? {})) if (battleIsAt(b, place)) return b;
  return null;
}

/** Every battle in a province: at its city and on its side of its roads. */
export function battlesIn(state, pid) {
  return Object.values(state.battles ?? {}).filter((b) => b.provinceId === pid);
}

/** The battle an army is fighting, or null. */
export function battleOf(state, armyId) {
  for (const b of Object.values(state.battles ?? {})) {
    if (b.sides.a.armies.includes(armyId) || b.sides.b.armies.includes(armyId)) return b;
  }
  return null;
}

/** The battle under way at a province's city, or null (road battles: battleAt, battlesIn). */
export function battleIn(state, pid) {
  return battleAt(state, { province: pid });
}

/**
 * Combat side of a group of armies: their companies added up, led by the commander with the best
 * martial (the first of equals): his martial and his traits count for the whole side (D-130).
 * A realm whose captive was executed fights harder for a while (D-131).
 * No commander fights at a penalty. The best siege engineer's hand is felt whoever leads.
 * @param {import("./rules.js").Rules} rules
 * @param {any} state
 * @param {string[]} armyIds
 * @param {string} pid  where they fight, for effects on own land
 * @returns {import("./combat.js").SideSetup & {units: Record<string, number>, martial: number|null}}
 */
export function sideOf(rules, state, armyIds, pid) {
  const units = {};
  let lead = null;
  const armies = armyIds.map((id) => state.armies[id]);
  for (const army of armies) {
    for (const [u, n] of Object.entries(army.units)) units[u] = (units[u] ?? 0) + n;
    const c = army.commanderId ? state.characters[army.commanderId] : null;
    if (c && (!lead || c.martial > lead.martial)) lead = c;
  }
  const side = { units, martial: lead?.martial ?? null, ...battleEffects(rules, lead?.traits ?? [], state.provinces[pid]?.owner === lead?.realmId) };
  const fort = bestEffect(rules, state, armies, "fortDamagePct");
  if (fort) side.effects.fortDamagePct = fort;
  const anger = armies.length ? deedEffect(state, armies[0].owner, "damagePct") : 0;
  if (anger) side.effects.vengeancePct = anger;
  return side;
}
