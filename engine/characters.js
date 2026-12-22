// Rulers and commanders (M8, GDD §11, D-128): the characters a match starts with, and new ones made up
// from the names of a culture and the traits in traits.json. A generated character is rolled from
// its own id, so the same match always has the same people.
//
// What traits do (D-130) is read here, from traits.json: battleEffects and leadersOf for battles and
// sieges (engine/battles.js sideOf), armyEffects for the one army a commander leads (supply, marching).

import { nextId } from "./log.js";
import { seed } from "./rng.js";

/**
 * @typedef {object} CharacterSketch
 * @property {string} name
 * @property {number} age
 * @property {number} martial
 * @property {string[]} traits
 */

/** May a character with these traits also have this one? */
export function traitFits(rules, traits, id, role) {
  const { traits: defs, maxPerCharacter } = rules.data.traits;
  if (traits.length >= maxPerCharacter || traits.includes(id)) return false;
  if (defs[id].rulerOnly && role !== "ruler") return false;
  return !traits.some((t) => defs[t].excludes?.includes(id) || defs[id].excludes?.includes(t));
}

function rollTraits(rules, random, role) {
  const { traits: defs, generation } = rules.data.traits;
  const traits = [];
  const add = () => {
    const free = Object.keys(defs).filter((id) => traitFits(rules, traits, id, role));
    if (free.length) traits.push(random.pick(free));
  };
  add();
  if (random.chance(generation.secondTraitChance)) add();
  return traits;
}

/** A name of the culture that nobody in the match has yet, if there is one left. */
function rollName(rules, random, culture, taken) {
  const { given, bynames } = rules.data.names.cultures[culture];
  const all = given.flatMap((g) => bynames.map((b) => `${g} ${b}`));
  const free = all.filter((n) => !taken.has(n));
  return random.pick(free.length ? free : all);
}

/**
 * Make up a character.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./rng.js").Rng} random
 * @param {{culture: string, role: "ruler"|"commander", taken?: Set<string>}} who  taken: names already in use
 * @returns {CharacterSketch}
 */
export function rollCharacter(rules, random, { culture, role, taken = new Set() }) {
  const { age, martial } = rules.data.traits.generation;
  return {
    name: rollName(rules, random, culture, taken),
    age: random.int(age[0], age[1]),
    martial: random.int(martial[0], martial[1]),
    traits: rollTraits(rules, random, role),
  };
}

/** Names nobody new may get: everyone in the match, and everyone the scenario names. */
function namesTaken(state, world) {
  const scenario = world.scenario.realms.flatMap((r) => [r.ruler, ...r.commanders]).map((c) => c.name);
  return new Set([...scenario, ...Object.values(state.characters).map((c) => c.name)].filter(Boolean));
}

/**
 * Add a character to a realm, free at its capital. What `given` leaves open is made up.
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state  changed in place (a draft)
 * @param {string} realmId
 * @param {"ruler"|"commander"} role
 * @param {{generated?: boolean, culture?: string, name?: string, age?: number, martial?: number, traits?: string[]}} given
 * @returns {string} the character's id
 */
export function addCharacter(rules, world, state, realmId, role, given) {
  const id = nextId(state, "char");
  const culture = given.culture ?? world.realms[realmId].culture;
  const made = given.generated
    ? rollCharacter(rules, seed(state.gameSeed, `${id}/generate`), { culture, role, taken: namesTaken(state, world) })
    : { name: given.name, age: null, martial: null, traits: [] };
  state.characters[id] = {
    id, realmId, role,
    name: given.name ?? made.name,
    age: given.age ?? made.age,
    martial: given.martial ?? made.martial,
    traits: [...(given.traits ?? made.traits)],
    status: "free",
    location: state.realms[realmId].capital,
    armyId: null,
    travel: null,
    captivity: null,
    wins: 0,
    ...(given.generated ? { generated: true } : {}),
  };
  return id;
}

/**
 * The effects of some traits added up.
 * @param {import("./rules.js").Rules} rules
 * @param {string[]} [traits]
 * @returns {Record<string, number>}
 */
export function traitEffects(rules, traits = []) {
  const out = {};
  for (const t of traits) {
    for (const [k, v] of Object.entries(rules.data.traits.traits[t]?.effects ?? {})) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

/** What an army's own commander's traits do; {} without one. */
export function armyEffects(rules, state, army) {
  const c = army.commanderId ? state.characters[army.commanderId] : null;
  return c ? traitEffects(rules, c.traits) : {};
}

const BATTLE_EFFECTS = ["damagePct", "damageTakenPct", "meleeDamagePct", "cavalryDamagePct", "levyDamagePct"];

/**
 * What traits do to the side of a battle, as the combat engine takes it (engine/combat.js SideSetup).
 * @param {import("./rules.js").Rules} rules
 * @param {string[]} traits
 * @param {boolean} ownLand  the battle is in the commander's own realm
 * @returns {{effects: Record<string, number>, morale: number, retreatAt?: number}}
 */
export function battleEffects(rules, traits, ownLand) {
  const all = traitEffects(rules, traits);
  const effects = {};
  for (const k of ownLand ? [...BATTLE_EFFECTS, "ownLandDamagePct"] : BATTLE_EFFECTS) if (all[k]) effects[k] = all[k];
  return { effects, morale: 1 + (all.armyMoraleAdd ?? 0) / 100, ...(all.retreatAtHpShare && { retreatAt: all.retreatAtHpShare }) };
}

/** The strongest effect of a kind among the commanders of some armies (siege work, blockades), or 0. */
export function bestEffect(rules, state, armies, effect) {
  return Math.max(0, ...armies.map((a) => armyEffects(rules, state, a)[effect] ?? 0));
}

/** The battles a commander has won count toward his next point of martial. */
export function winBattle(rules, c) {
  const { max, winsPerPoint } = rules.data.traits.martial;
  if (c.martial >= max) return false;
  c.wins += 1;
  if (c.wins < (traitEffects(rules, c.traits).winsPerMartialPoint ?? winsPerPoint)) return false;
  c.wins = 0;
  c.martial += 1;
  return true;
}
