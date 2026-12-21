// Battle helpers (M5, GDD §10, D-096): who is hostile, which troops in a province fight, and which
// battle an army is in. Pure reads of the state; the battle orders and rounds are in
// engine/orders/battles.js, the fighting itself in engine/combat.js.

import { atWar } from "./diplomacy.js";
import { MINOR_PREFIX } from "./world.js";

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
 * Troops in a province that take part in a field battle, in army order: field armies standing
 * there (not on the move), and garrisons where the province has no fort. A garrison behind walls
 * doesn't come out: taking a fort is a siege (M7).
 * @param {any} state
 * @param {string} pid
 * @returns {any[]} armies
 */
export function fighters(state, pid) {
  const fort = state.provinces[pid]?.fortLevel ?? 0;
  return Object.values(state.armies).filter((a) => a.location === pid && !a.move &&
    (a.role === "field" || (a.role === "garrison" && fort === 0)));
}

/** The battle an army is fighting, or null. */
export function battleOf(state, armyId) {
  for (const b of Object.values(state.battles ?? {})) {
    if (b.sides.a.armies.includes(armyId) || b.sides.b.armies.includes(armyId)) return b;
  }
  return null;
}

/** The battle under way in a province, or null. */
export function battleIn(state, pid) {
  for (const b of Object.values(state.battles ?? {})) if (b.provinceId === pid) return b;
  return null;
}

/**
 * Combat side of a group of armies: their companies added up, and the best martial among their
 * commanders (null = no commander, which fights at a penalty).
 * @param {any} state
 * @param {string[]} armyIds
 * @returns {{units: Record<string, number>, martial: number|null}}
 */
export function sideOf(state, armyIds) {
  const units = {};
  let martial = null;
  for (const id of armyIds) {
    const army = state.armies[id];
    for (const [u, n] of Object.entries(army.units)) units[u] = (units[u] ?? 0) + n;
    const m = army.commanderId ? state.characters[army.commanderId]?.martial : null;
    if (Number.isFinite(m) && (martial === null || m > martial)) martial = m;
  }
  return { units, martial };
}
