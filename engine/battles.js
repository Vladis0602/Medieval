// Battle helpers (M5, GDD §10, D-096): who is hostile, which troops in a province fight, and which
// battle an army is in. Pure reads of the state; the battle orders and rounds are in
// engine/orders/battles.js, the fighting itself in engine/combat.js.

import { ashorePct } from "./ashore.js";
import { allied, atWar } from "./diplomacy.js";
import { isMinor } from "./world.js";
import { samePoint } from "./roads.js";
import { borderFortDef } from "./borderForts.js";
import { battleEffects, bestEffect } from "./characters.js";
import { deedEffect } from "./deeds.js";
import { veterans } from "./veterans.js";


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
 * walls doesn't come out: taking a fort is a siege (M7). It also comes out for an ally's army that
 * is at war with somebody there who is its own enemy (relief, D-141).
 * @param {any} state
 * @param {string} pid
 * @param {any} [arriving]  a field army about to enter, for forecasts: the garrison counts on it
 * @returns {any[]} armies
 */
export function fighters(state, pid, arriving = null) {
  const fort = state.provinces[pid]?.fortLevel ?? 0;
  const field = Object.values(state.armies).filter((a) => a.location === pid && a.role === "field" && !a.move && !a.road);
  if (arriving) field.push(arriving);
  const beside = (g) => field.some((f) => f.owner === g.owner ||
    (allied(state, f.owner, g.owner) && field.some((e) => hostile(state, e.owner, f.owner) && hostile(state, e.owner, g.owner))));
  return Object.values(state.armies).filter((a) => a.location === pid && !a.move && !a.road &&
    (a.role === "field" || (a.role === "garrison" && (fort === 0 || beside(a)))));
}

/** The realms fighting on a side of a battle, the leading one first. */
export const sideRealms = (state, side) => [...new Set([side.realm, ...side.armies.map((id) => state.armies[id]?.owner).filter(Boolean)])];

/** Would this realm fight for `lead` against these enemies: its ally, and at war with every one of them (D-141)? */
const standsBy = (state, realm, lead, enemies) => allied(state, realm, lead) && enemies.every((e) => hostile(state, realm, e));

/**
 * Who fights on which side when a battle starts: the two realms, and their allies there who are at
 * war with everyone on the other side. The defender's allies choose first.
 * @param {any} state
 * @param {any[]} here  the troops at the place
 * @param {string} attacker
 * @param {string} defender
 * @returns {{a: any[], b: any[]}}  armies, the leading realm's first
 */
export function lineUp(state, here, attacker, defender) {
  const realms = { a: [attacker], b: [defender] };
  for (const [k, o] of [["b", "a"], ["a", "b"]]) {
    for (const r of new Set(here.map((x) => x.owner))) if (!realms[k].includes(r) && standsBy(state, r, realms[k][0], realms[o])) realms[k].push(r);
  }
  const of = (k) => realms[k].flatMap((r) => here.filter((x) => x.owner === r));
  return { a: of("a"), b: of("b") };
}

/** The side of a battle under way an army at its place joins, or null. Storming a castle is each realm's own choice (D-123). */
export function sideToJoin(state, battle, army) {
  const realms = { a: sideRealms(state, battle.sides.a), b: sideRealms(state, battle.sides.b) };
  const mine = ["a", "b"].find((k) => realms[k].includes(army.owner));
  if (mine) return mine;
  return [["b", "a"], ["a", "b"]].find(([k, o]) => !(battle.assault && k === "a") && standsBy(state, army.owner, realms[k][0], realms[o]))?.[0] ?? null;
}

/** Does this army relieve a castle being stormed: its realm's, or an ally's against a common enemy? */
export const relieves = (state, battle, army) => Boolean(battle?.assault) && army.role === "field" && sideToJoin(state, battle, army) === "b";

/**
 * Troops that fight at a place: a city's (fighters), or the field armies halted at a road point.
 * @param {any} state
 * @param {Place} place
 * @param {any} [arriving]  see fighters
 */
export function fightersAt(state, place, arriving = null) {
  if (!place.road) return fighters(state, place.province, arriving);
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
 * @param {{level: number}|null} [held]  the border fort they defend (engine/borderForts.js)
 * @returns {import("./combat.js").SideSetup & {units: Record<string, number>, martial: number|null}}
 */
export function sideOf(rules, state, armyIds, pid, held = null) {
  const units = {};
  let lead = null;
  const armies = armyIds.map((id) => state.armies[id]);
  for (const army of armies) {
    for (const [u, n] of Object.entries(army.units)) units[u] = (units[u] ?? 0) + n;
    const c = army.commanderId ? state.characters[army.commanderId] : null;
    if (c && (!lead || c.martial > lead.martial)) lead = c;
  }
  const side = { units, martial: lead?.martial ?? null, ...battleEffects(rules, lead?.traits ?? [], state.provinces[pid]?.owner === lead?.realmId) };
  const skill = veterans(rules, armies);
  if (Object.keys(skill).length) side.veterans = skill;
  const fort = bestEffect(rules, state, armies, "fortDamagePct");
  if (fort) side.effects.fortDamagePct = fort;
  const anger = armies.length ? deedEffect(state, armies[0].owner, "damagePct") : 0;
  if (anger) side.effects.vengeancePct = anger;
  const ashore = ashorePct(rules, state, armies, pid);
  if (ashore) side.effects.ashorePct = ashore;
  if (held) side.effects.borderFortBonus = borderFortDef(rules.buildings, held.level).defenderBonus;
  return side;
}

/**
 * The owner's enemies among these armies who can act there: not those facing the owner's army, or
 * an ally's at war with them. A guest who isn't at war with them doesn't shield the place (D-141).
 */
export function againstOwner(state, owner, here) {
  const friends = here.filter((a) => !hostile(state, owner, a.owner));
  return here.filter((a) => hostile(state, owner, a.owner) && !friends.some((f) => f.owner === owner || hostile(state, f.owner, a.owner)));
}
