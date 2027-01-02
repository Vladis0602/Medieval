// Game state shape v1. State is plain JSON: no classes, functions, Dates or Maps, and every entity
// is keyed by a stable string id. Only what changes during a match lives here; static data (map
// geography, units, terrain) stays in the rules and is found through mapId / scenarioId.

import { isGameTime } from "./time.js";

/** Bump on any change to the state shape, together with a migration in /storage/migrations. */
export const SCHEMA_VERSION = 37;

/**
 * @typedef {object} Player
 * @property {string} id
 * @property {string} realmId   realm this player commands
 * @property {"human"|"bot"} kind
 * @property {"active"|"eliminated"} status
 * @property {string|null} difficulty  a human's starting position (engine/data/difficulty.json, D-163; since v17); null for bots
 * @property {{personality: string, since: number, before: Record<string, {standing: any, raiding: boolean}>, offers: string[], taxes: string|null}|null} steward
 *   the bot ruling in the player's place (engine/orders/steward.js); before, offers, taxes (since v21): what was his own when he left
 * @property {{id: string, kind: string, season?: string, unit?: string, provinceId?: string|null, maxPct?: number, waiting?: string[]}[]} realmOrders
 *   standing orders for the whole realm (engine/orders/realmorders.js, D-167; since v18); waiting: armies whose levies still have to go home
 */

/**
 * @typedef {object} GameEvent  one entry of the append-only event log
 * @property {string} id        "evt_<n>"
 * @property {string} type      PascalCase, e.g. "GameStarted", "BattleResolved"
 * @property {number} time      game ms when it happened
 * @property {object} payload
 */

/**
 * @typedef {object} ScheduledEvent  something the engine will resolve at a future time
 * @property {string} id        "sch_<n>"
 * @property {number} seq       creation order; breaks ties between equal times
 * @property {number} at        game ms when it fires
 * @property {string} type
 * @property {object} payload
 */

/**
 * @typedef {object} GameState
 * @property {number} schemaVersion
 * @property {string} mapId
 * @property {string} scenarioId
 * @property {string} pace                  a pace of engine/data/time.json: how fast armies march and buildings go up (engine/pace.js, D-173; since v20)
 * @property {number} years                 how many years the match lasts at most (since v36, D-308)
 * @property {number|string} gameSeed       secret in multiplayer; never shown to players
 * @property {number} time                  game ms since the match start
 * @property {number} tick                  economy ticks processed so far
 * @property {number} nextTickAt            game ms of the next economy tick
 * @property {Record<string, number>} nextIds  next number per id prefix ("evt", "sch", "ord", …)
 * @property {Record<string, Player>} players
 * @property {Record<string, object>} realms      {id, status, capital, rulerId, resources, upkeepUnpaid} (createGame; leftAlliance since v15: null, or {until, members} after leaving one, D-139; trust since v15: 0–100, null for minors, engine/trust.js, D-140; upkeepUnpaid since v3, not on minors; taxes since v21: {level, since: when it was last changed or null}, null for minors, engine/taxes.js, D-176; deeds since v13: [{deed, until, moraleAdd?, damagePct?}], D-131; status "eliminated" and capital null once a realm has no province left, D-098)
 * @property {Record<string, object>} provinces   {id, owner, fortLevel, fortHp, food, buildings, construction, recruitment, morale, occupation, penalties, captureChoice} (createGame; food and construction since v3, recruitment since v4; since v6: occupation null or {realm, since, holdSince, starving}, penalties [{source, pct, until}], captureChoice null or {realm, until}, engine/capture.js, D-098; since v7: raid null or {realm, since, loot, moraleSteps, strikes}, engine/raids.js, D-099; since v9: levyPool companies at home and muster [{id, units, startedAt, finishAt, scheduleId}], engine/levies.js, D-114; since v10: foraged {realmId: game ms its armies have lived off it}, engine/supply.js, D-120; since v11: occupation.stance "blockade" or "bombard", engine/siege.js, D-121; since v12: occupation.works, siege engines being built there, engine/siegeworks.js, D-124, and occupation.salliedAt, when the garrison last sallied out or null, D-125; since v22: ruins {building: level it had before raiders or a pillage}, D-181; since v24: slipway [{id, ship, paid, startedAt, finishAt, scheduleId, port? (the port chosen for it, absent = nearest to the city, D-294)}], engine/orders/fleets.js, D-189; since v27: borderForts {neighbour id: {level, f}}, engine/borderForts.js, D-208; since v30: conquest null or {moraleAdd, since, until}, the penalty after it was taken, engine/morale.js, D-289; since v22: garrisonDue: when a new garrison comes to a fort without one, or null, D-180)
 * @property {Record<string, object>} armies      {id, owner, location, units, commanderId, role, move, road} (createGame; move since v4: null, or {dest, path, point, leg, scheduleId} while moving, engine/orders/march.js; road since v5: null, or {a, b, f} when halted on a road, D-097; raiding since v7: the Pillage stance, D-099; forced since v21: on a forced march until this march ends, engine/forced.js, D-177; standing since v8: null or {type: "RetreatIfStronger", provinceId}, a standing order, D-102; homes since v9: {provinceId: {unit: companies}}, where its levies came from, D-114; lost since v22: {unit: companies} of strength it can win back, engine/recovery.js, D-179; siegeOrder since v12: "blockade", "bombard" or "assault", what it does at a castle, D-126)
 * @property {Record<string, object>} characters  {id, realmId, role, name, age, martial, traits, status, location, armyId, travel} (travel since v13: null, or {armyId, to, arriveAt, scheduleId} while riding to an army, engine/orders/commanders.js, D-129; wins since v13: battles won toward the next point of martial, D-130; captivity since v13: null, or {realm, since, ransom} for a captive, engine/captives.js, D-131)
 * @property {Record<string, {status: "war"|"truce", since: number, until?: number}>} relations  by realm pair "a|b" (sorted); peace is not stored (v2; truces since v14; a war's `attacker` since v15, null for the scenario's; a truce's `formerAllies`)
 * @property {Record<string, {id: string, foundedAt: number, members: Record<string, {since: number, leavesAt: number|null, scheduleId: string|null, expelVotes: Record<string, number>}>}>} alliances  (v14, engine/diplomacy.js, D-138; notice and votes since v15, engine/orders/diplomacy.js, D-139)
 * @property {Record<string, object>} proposals   open offers of peace, alliance or trade (v15): {id, kind, from, to, alliance?, give?, get?, days?, at, until, scheduleId}
 * @property {Record<string, object>} calls       calls to arms waiting for an answer (v15): {id, from, to, enemy, defensive, at, until, scheduleId}
 * @property {Record<string, object>} trades      trade contracts (v15, engine/orders/trade.js, D-142): {id, from, to, give, get (per game hour), days, startedAt, left (shipments to go), route (engine/trade.js, null while suspended), suspended (null or since when), missed {realm: shipments}, short, earnsTrust, scheduleId}
 * @property {Record<string, object>} shipments   goods on their way (v15): {id, tradeId (null: a single deal), from, to, goods (what will arrive), sentAt, arriveAt, scheduleId; since v24: sail [{zone, from, to}], when it is in which sea zone, and raided, the zones where raiders took from it, engine/seaRaids.js, D-192}
 * @property {Record<string, import("./fleets.js").Fleet>} fleets  (v24, engine/fleets.js, D-190; since v30 with `port`, D-291)
 * @property {Record<string, object>} seaBattles  battles at sea (v24): {id, zoneId, startedAt, sides: {a, b: {realm, realms, fleets}}, combat, scheduleId} (engine/orders/seaBattles.js, D-191)
 * @property {Record<string, object>} voyages  armies at sea, not in `armies` (v26): {id, owner, army, from, dest, at, path, leg, retreat, scheduleId} (engine/voyages.js, D-198)
 * @property {Record<string, {port: string, dest: string, boardedAt: number|null, scheduleId: string|null}>} embarks  armies on their way to ships, or boarding (v26, D-198)
 * @property {Record<string, {zones: string[], by: string, since: number}>} blockades  closed Ports by province (v25, engine/blockades.js, D-195)
 * @property {Record<string, object>} battles     battles under way (v5): {id, provinceId, startedAt, sides: {a, b: {realm, armies}}, combat, scheduleId, fort (since v27: null, or the border fort its defenders hold: {provinceId, to, level, stormAt})} (engine/orders/battles.js)
 * @property {{reason: "alliance"|"solo"|"yearEnd", allianceId: string|null, winners: string[], at: number}|null} result  (v15) null until somebody has won (engine/victory.js, D-144)
 * @property {Record<string, object>} espionage  (v35) each realm's agents, what they revealed and its counter-spies; no entry until it needs one (engine/espionage.js, D-306)
 * @property {Record<string, {stage: number, job: any}>} greatWorks  (v37) each realm's Great Work: the stages finished and the one under way; no entry until it begins (engine/greatWorks.js, D-310)
 * @property {ScheduledEvent[]} scheduled   sorted by (at, seq)
 * @property {Record<string, true>} appliedOrders  "<playerId>/<orderId>" of every accepted order
 * @property {GameEvent[]} events           append-only log
 */

const ID_RE = /^[A-Za-z0-9_\-]+$/;

/** @param {unknown} id */
export function isId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 64 && ID_RE.test(id);
}

function keyById(list, what) {
  const out = {};
  for (const item of list ?? []) {
    if (!item || !isId(item.id)) throw new Error(`createState: ${what} needs a valid string id`);
    if (out[item.id]) throw new Error(`createState: duplicate ${what} id "${item.id}"`);
    out[item.id] = structuredClone(item);
  }
  return out;
}

/**
 * Build the empty skeleton of a match state. Real matches start from createGame (engine/game.js),
 * which calls this and then loads the map and scenario; tests and tools may use it directly.
 * @param {import("./rules.js").Rules} rules
 * @param {object} opts
 * @param {number|string} opts.gameSeed
 * @param {string} opts.mapId
 * @param {string} opts.scenarioId
 * @param {string} [opts.pace]  a pace of time.json
 * @param {number} [opts.years]  length of the match
 * @param {{id: string, name?: string}[]} [opts.realms]
 * @param {{id: string, realmId: string, kind?: "human"|"bot", difficulty?: string|null}[]} [opts.players]
 * @returns {GameState}
 */
export function createState(rules, { gameSeed, mapId, scenarioId, pace = rules.data.time.defaultPace, years = 1, realms = [], players = [] }) {
  const seedOk = (typeof gameSeed === "number" && Number.isSafeInteger(gameSeed)) ||
    (typeof gameSeed === "string" && gameSeed.length > 0);
  if (!seedOk) throw new Error("createState: gameSeed must be a safe integer or a non-empty string");
  if (!isId(mapId) || !isId(scenarioId)) throw new Error("createState: mapId and scenarioId are required");

  if (!Object.hasOwn(rules.data.time.paces, pace)) throw new Error(`createState: unknown pace "${pace}"`);
  if (!Number.isInteger(years) || years < 1) throw new Error(`createState: a match can't last ${years} years`);
  const realmMap = keyById(realms, "realm");
  const playerMap = {};
  for (const p of players) {
    if (!p || !isId(p.id)) throw new Error("createState: player needs a valid string id");
    if (playerMap[p.id]) throw new Error(`createState: duplicate player id "${p.id}"`);
    if (!realmMap[p.realmId]) throw new Error(`createState: player "${p.id}" has unknown realm "${p.realmId}"`);
    playerMap[p.id] = { id: p.id, realmId: p.realmId, kind: p.kind ?? "human", status: "active", difficulty: p.kind === "bot" ? null : p.difficulty ?? rules.data.difficulty.default, steward: null, realmOrders: [] };
  }

  const start = 0;
  if (!isGameTime(rules.time.economyTickMs)) throw new Error("createState: bad economy tick length");
  return {
    schemaVersion: SCHEMA_VERSION,
    mapId,
    scenarioId,
    pace,
    years,
    gameSeed,
    time: start,
    tick: 0,
    nextTickAt: start + rules.time.economyTickMs,
    nextIds: { evt: 2, sch: 1, ord: 1 },
    players: playerMap,
    realms: realmMap,
    provinces: {},
    armies: {},
    fleets: {},
    seaBattles: {},
    blockades: {},
    voyages: {},
    embarks: {},
    characters: {},
    relations: {},
    alliances: {},
    proposals: {},
    calls: {},
    trades: {},
    shipments: {},
    battles: {},
    espionage: {},
    greatWorks: {},
    result: null,
    scheduled: [],
    appliedOrders: {},
    // The seed is deliberately not in the log: players must never learn it.
    events: [{ id: "evt_1", type: "GameStarted", time: start, payload: { mapId, scenarioId } }],
  };
}

/**
 * An army as it begins: standing in a city, without a commander or orders. The one place that lists its fields.
 * @param {string} id
 * @param {string} owner
 * @param {string} location  province id
 * @param {Record<string, number>} [units]
 * @param {"field"|"garrison"} [role]
 */
export function newArmy(id, owner, location, units = {}, role = "field") {
  return { id, owner, location, units, commanderId: null, role, move: null, wait: null, road: null, raiding: false, forced: false, pack: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
}
