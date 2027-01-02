// createGame: the initial state of a match from its world (map + scenario). Everything the
// scenario defines for the start goes into state: owners, forts, capitals' buildings, morale,
// realm treasuries, rulers and commanders, starting armies, minors' garrisons and starting wars.
// Static facts (names, colours, terrain, strongholds, victory rules) stay in the world.
//
// The only randomness is in commanders the scenario leaves to be generated (engine/characters.js, D-128).

import { createState, newArmy } from "./state.js";
import { appendEvent, nextId } from "./log.js";
import { addCharacter } from "./characters.js";
import { fortHp } from "./combat.js";
import { foodMaxDays } from "./forts.js";
import { foundAlliance, pairKey } from "./diplomacy.js";
import { isMinor } from "./world.js";
import { garrisonUnits } from "./garrisons.js";
import { levyLimit } from "./levies.js";

/**
 * @typedef {object} PlayerSetup
 * @property {string} id
 * @property {string} realmId   a major realm of the scenario
 * @property {"human"|"bot"} [kind]  default "human"
 * @property {string} [difficulty]  a level of difficulty.json, for a human only; default: its default
 */

/** Sum a list of {unit, count} into {unitId: count}, keeping first-seen order. */
function unitCounts(...lists) {
  const out = {};
  for (const list of lists) for (const { unit, count } of list ?? []) out[unit] = (out[unit] ?? 0) + count;
  return out;
}

function capitalOf(world, realmId) {
  return world.provinceIds.find((pid) => {
    const st = world.scenario.provinces[pid];
    return st.owner === realmId && st.capital === true;
  });
}

/** The start a player chose (D-163): bots never get one. */
function difficultyOf(rules, p) {
  const { levels, default: usual } = rules.data.difficulty;
  if (p.kind === "bot") {
    if (p.difficulty != null) throw new Error(`createGame: bot "${p.id}" can't have a difficulty`);
    return null;
  }
  const id = p.difficulty ?? usual;
  if (!Object.hasOwn(levels, id)) throw new Error(`createGame: unknown difficulty "${id}"`);
  return id;
}

/** Better or worse starts: stocks and morale of the players' own realms, nothing else. */
function applyDifficulty(state, rules, world) {
  for (const p of Object.values(state.players)) {
    if (p.difficulty === null) continue;
    const { startResourcesPct, startMoraleAdd } = rules.data.difficulty.levels[p.difficulty];
    const { resources } = state.realms[p.realmId];
    for (const r of Object.keys(resources)) resources[r] = Math.round((resources[r] * startResourcesPct) / 100);
    for (const prov of Object.values(state.provinces)) {
      if (prov.owner !== p.realmId) continue;
      prov.morale = Math.min(100, Math.max(0, prov.morale + startMoraleAdd));
      prov.levyPool = levyLimit(rules, world.provinces[prov.id], prov); // still full at the start
    }
  }
}

function setupPlayers(rules, world, players) {
  if (!Array.isArray(players)) throw new Error("createGame: players must be a list");
  const taken = new Set();
  for (const p of players) {
    const realm = world.realms[p?.realmId];
    if (!realm || realm.minor) throw new Error(`createGame: player "${p?.id}" needs a major realm, got "${p?.realmId}"`);
    if (taken.has(p.realmId)) throw new Error(`createGame: realm "${p.realmId}" has more than one player`);
    taken.add(p.realmId);
  }
  const bots = world.scenario.realms
    .filter((r) => !taken.has(r.id))
    .map((r) => ({ id: `bot_${r.id}`, realmId: r.id, kind: /** @type {const} */ ("bot") }));
  return [...players, ...bots].map((p) => ({ ...p, difficulty: difficultyOf(rules, p) }));
}

function realmStates(rules, world) {
  const s = world.scenario;
  return world.realmIds.map((id) => {
    if (world.realms[id].minor) return { id, status: "active", capital: null, rulerId: null, resources: {}, deeds: [], leftAlliance: null, trust: null, taxes: null };
    const r = s.realms.find((x) => x.id === id);
    return {
      id,
      status: "active",
      capital: capitalOf(world, id),
      rulerId: null, // set once the characters exist
      resources: { ...s.defaults.startResources, ...r.startResources },
      upkeepUnpaid: false,
      deeds: [],
      leftAlliance: null,
      trust: rules.data.diplomacy.trust.start,
      taxes: { level: rules.data.economy.taxes.default, since: null },
    };
  });
}

function startMorale(world, pid, owner) {
  const s = world.scenario;
  if (isMinor(owner)) return s.defaults.startMorale;
  const r = s.realms.find((x) => x.id === owner);
  return r.moraleOverrides?.[pid] ?? r.startMorale ?? s.defaults.startMorale;
}

function addProvinces(state, rules, world) {
  const { notes, ...capitalBuildings } = world.scenario.defaults.startBuildings?.capital ?? {};
  const own = Object.fromEntries(world.scenario.realms.map((r) => [r.id, r.startBuildings?.capital]));
  for (const pid of world.provinceIds) {
    const st = world.scenario.provinces[pid];
    const fortLevel = st.fortLevel ?? 0;
    const buildings = st.capital ? { ...capitalBuildings, ...own[st.owner] } : {};
    state.provinces[pid] = {
      id: pid,
      owner: st.owner,
      fortLevel,
      fortHp: fortHp(rules, fortLevel, world.provinces[pid].terrain),
      food: foodMaxDays(rules.buildings, fortLevel, buildings), // days; full at the start
      buildings,
      construction: [],
      recruitment: [],
      slipway: [],
      morale: startMorale(world, pid, st.owner),
      occupation: null,
      penalties: [],
      captureChoice: null,
      conquest: null,
      raid: null,
      levyPool: 0,
      muster: [],
      foraged: {},
      ruins: {},
      borderForts: {},
      garrisonDue: null,
    };
    state.provinces[pid].levyPool = levyLimit(rules, world.provinces[pid], state.provinces[pid]); // full at the start
  }
}

function addCharacters(state, rules, world) {
  for (const r of world.scenario.realms) {
    const realm = state.realms[r.id];
    realm.rulerId = addCharacter(rules, world, state, r.id, "ruler", r.ruler);
    for (const c of r.commanders) addCharacter(rules, world, state, r.id, "commander", c);
  }
}

function addArmy(state, owner, location, units, role) {
  const id = nextId(state, "army");
  state.armies[id] = newArmy(id, owner, location, units, role);
}

function addArmies(state, rules, world) {
  const s = world.scenario;
  for (const r of s.realms) {
    addArmy(state, r.id, state.realms[r.id].capital, unitCounts(r.startArmy ?? s.defaults.startArmy, r.startArmyExtra), "field");
  }
  const garrisons = s.minors?.garrisons ?? {};
  for (const pid of world.provinceIds) {
    const owner = s.provinces[pid].owner;
    if (!isMinor(owner)) continue;
    const units = unitCounts(garrisons[pid] ?? garrisons.default);
    if (Object.keys(units).length) addArmy(state, owner, pid, units, "garrison");
  }
  // Realms' free fort garrisons (D-097), after the minors' so earlier army ids stay the same.
  for (const pid of world.provinceIds) {
    const p = state.provinces[pid];
    if (isMinor(p.owner)) continue;
    const units = garrisonUnits(rules, p.fortLevel);
    if (Object.keys(units).length) addArmy(state, p.owner, pid, units, "garrison");
  }
}

function addWars(state, world) {
  for (const w of world.scenario.startingWars ?? []) {
    state.relations[pairKey(w.a, w.b)] = { status: "war", since: state.time, attacker: null };
    appendEvent(state, "WarDeclared", { a: w.a, b: w.b, cause: "scenario" });
  }
}

function addAlliances(state, world) {
  for (const { members } of world.scenario.diplomacy?.startingAlliances ?? []) foundAlliance(state, members, "scenario");
}

/**
 * Build the initial state of a match from a world. Deterministic: the same world, seed and
 * players always give the same state.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world  from buildWorld
 * @param {object} opts
 * @param {number|string} opts.gameSeed
 * @param {string} [opts.pace]  a pace of time.json for the whole match; default: its defaultPace
 * @param {number} [opts.years]  how many years it lasts at most; default: the scenario's matchYears
 * @param {PlayerSetup[]} [opts.players]  major realms with no player listed get a bot ("bot_<realmId>")
 * @returns {import("./state.js").GameState}
 */
export function createGame(rules, world, { gameSeed, pace, years = world.scenario.victory.matchYears, players = [] }) {
  const state = createState(rules, {
    gameSeed,
    mapId: world.mapId,
    scenarioId: world.scenarioId,
    ...(pace && { pace }),
    years,
    realms: realmStates(rules, world),
    players: setupPlayers(rules, world, players),
  });
  addProvinces(state, rules, world);
  applyDifficulty(state, rules, world);
  addCharacters(state, rules, world);
  addArmies(state, rules, world);
  addWars(state, world);
  addAlliances(state, world);
  return state;
}
