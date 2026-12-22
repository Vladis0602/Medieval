// Rulers and commanders (M8, GDD §11, D-128): the characters a match starts with, and new ones made up
// from the names of a culture and the traits in traits.json. A generated character is rolled from
// its own id, so the same match always has the same people.
//
// What martial and traits do in play is applied where armies are led (later M8 tasks).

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
    ...(given.generated ? { generated: true } : {}),
  };
  return id;
}
