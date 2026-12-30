// Fog of war (M9, GDD §5a, §19, D-135): what one player may know of the state. A pure view: it never
// changes the state and shares its objects, so callers must not change it either.
//
// Each province is seen on one of these levels:
//   "own"   the realm's own land
//   "full"  one of its armies is there, or one that scouts (units.json `vision`) is that near
//           or one of its armies mans a border fort that faces it (D-208), or an agent scouted it (D-306)
//   "rough" near its own land: only that armies are there, and how big
//   "none"  out of sight
// Allies see what each of them sees, their own land as "full" (D-141).
// An army shadowed by an agent is known exactly, wherever it is, and where it is going (D-306).
// Forest and marsh hide armies from a rough look. Known everywhere: owner, fort level, who is at
// war with whom, and who rules and serves the realms. Numbers: terrain.json `vision`.

import { allied, alliesOf } from "./diplomacy.js";
import { revealed } from "./espionage.js";
import { fleetPlace, isZone, seaSight } from "./fleets.js";
import { canMan, fortAt } from "./borderForts.js";
import { cargoZone } from "./seaRaids.js";
import { hasPort } from "./ships.js";
import { armyProvince } from "./supply.js";
import { voyageZone } from "./voyages.js";
import { companiesOf } from "./units.js";

/** @typedef {"own"|"full"|"rough"|"none"} Sight */

/** News that travels to every realm, with the only facts of it that do. */
const PUBLIC_EVENTS = {
  GameStarted: [],
  SeasonChanged: ["season", "previous", "year"],
  ProvinceCaptured: ["provinceId", "from", "to"],
  ProvinceRevolted: ["provinceId", "realm", "to"],
  RulerDied: ["realm", "characterId", "name", "age", "cause", "until", "heir"],
  CapitalMoved: ["realm", "from", "to", "reason"],
  RealmEliminated: ["realm", "lastProvince"],
  // Who is at war or allied with whom is common knowledge (D-138).
  WarDeclared: ["a", "b", "cause", "caller"],
  AllianceFormed: ["allianceId", "members", "cause"],
  TrustChanged: ["realm", "reason", "change", "trust"],
  PeaceMade: ["a", "b", "until", "separate"],
  AllianceJoined: ["allianceId", "realm", "members"],
  AllianceLeft: ["allianceId", "realm", "members", "cause"],
  AllianceEnded: ["allianceId", "members"],
  GreatWorkCompleted: ["realm", "provinceId", "kind"],
  GameEnded: ["reason", "allianceId", "winners"],
};

/** The land doesn't move: what lies within a range is worked out once per world (D-243). @type {WeakMap<object, Record<string, Set<string>>>} */
const RANGES = new WeakMap();

/** Provinces within `range` steps of `from`, itself included. For reading only. */
function within(world, from, range) {
  let known = RANGES.get(world);
  if (!known) RANGES.set(world, known = {});
  return (known[`${from}/${range}`] ??= reach(world, from, range));
}

function reach(world, from, range) {
  const seen = new Set([from]);
  let edge = [from];
  for (let i = 0; i < range; i++) {
    edge = edge.flatMap((id) => world.provinces[id].neighbors.map((n) => n.id)).filter((id) => !seen.has(id) && seen.add(id));
  }
  return seen;
}

/** How far an army scouts: its best unit's `vision` (0 without any). */
function scoutRange(rules, army) {
  return Math.max(0, ...Object.entries(army.units).filter(([, n]) => n > 0).map(([id]) => rules.units[id]?.vision ?? 0));
}

const RANK = { none: 0, rough: 1, full: 2, own: 3 };

/**
 * How well a realm sees each province now, with its allies' eyes too.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} realmId
 * @returns {Record<string, Sight>}
 */
export function provinceSight(rules, world, state, realmId) {
  const sight = realmSight(rules, world, state, realmId);
  for (const ally of alliesOf(state, realmId)) {
    const theirs = realmSight(rules, world, state, ally);
    for (const pid of world.provinceIds) {
      const shared = theirs[pid] === "own" ? "full" : theirs[pid];
      if (RANK[shared] > RANK[sight[pid]]) sight[pid] = shared;
    }
  }
  return sight;
}

/**
 * What a realm sees by itself.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} realmId
 * @returns {Record<string, Sight>}
 */
function realmSight(rules, world, state, realmId) {
  const { borderRange, highGround } = rules.terrain.vision;
  const own = world.provinceIds.filter((id) => state.provinces[id].owner === realmId);
  /** @type {Record<string, Sight>} */
  const sight = {};
  for (const id of world.provinceIds) sight[id] = "none";
  for (const pid of own) {
    const high = highGround.terrains.includes(world.provinces[pid].terrain) && state.provinces[pid].fortLevel >= highGround.requiresFortLevel;
    for (const id of within(world, pid, borderRange + (high ? highGround.extraRange : 0))) sight[id] = "rough";
  }
  for (const a of Object.values(state.armies)) {
    if (a.owner !== realmId) continue;
    for (const id of within(world, armyProvince(a, state.time), scoutRange(rules, a))) sight[id] = "full";
    // A manned border fort overlooks the province across the border (D-208).
    const fort = a.role === "field" && !a.move ? fortAt(state, a.road) : null;
    if (fort && world.provinces[fort.to] && canMan(state, realmId, fort.provinceId)) sight[fort.to] = "full"; // one on the coast: seaSight
  }
  for (const pid of revealed(state, realmId, "scout")) sight[pid] = "full";
  for (const pid of own) sight[pid] = "own";
  return sight;
}

/**
 * Could there be armies in a province that this view doesn't show: out of sight, or under cover?
 * @param {any} view  visibleState; a state without `sight` hides nothing
 */
export function armiesHidden(rules, world, view, pid) {
  const level = view.sight?.[pid];
  return level === "none" || (level === "rough" && rules.terrain.vision.concealment.terrains.includes(world.provinces[pid].terrain));
}

/** What a rough look tells of an army's size. */
export function armySize(rules, units) {
  const companies = companiesOf(units);
  return rules.terrain.vision.armySizes.find((x) => x.max === undefined || companies <= x.max).size;
}

/** Only the stretch of road an army is on: where it goes after that is its realm's secret. */
function visibleMove({ leg }) {
  return { dest: leg.toFrac >= leg.fromFrac ? leg.b : leg.a, path: [], point: null, leg, scheduleId: null };
}

function visibleArmy(rules, a, full) {
  const { id, owner, location, role, road } = a;
  const out = { id, owner, location, role, road, move: a.move?.leg ? visibleMove(a.move) : null, wait: null, standing: null, siegeOrder: null, homes: {}, lost: {}, ...(a.ashore && { ashore: a.ashore }) };
  if (full) return { ...out, units: a.units, commanderId: a.commanderId, raiding: a.raiding, forced: a.forced, pack: a.pack, ...(a.men && { men: a.men }) };
  return { ...out, units: null, size: armySize(rules, a.units), commanderId: null, raiding: null, forced: null, pack: null };
}

/** Another realm's province: with a rough look only who besieges it, out of sight only owner and fort level. */
function visibleProvince(p, sight, realmId) {
  const own = p.foraged[realmId];
  const base = { ...p, recruitment: null, slipway: null, muster: null, levyPool: null, captureChoice: null, garrisonDue: null, foraged: own === undefined ? {} : { [realmId]: own } };
  if (sight === "full") return base;
  const siege = sight === "rough" && p.occupation ? { realm: p.occupation.realm, since: p.occupation.since } : null;
  return { ...base, fortHp: null, food: null, buildings: null, ruins: null, construction: null, morale: null, conquest: null, penalties: null, raid: null, occupation: siege };
}

/** Another realm's lord: who he is, but not where, unless he is seen or one realm holds the other's. */
function visibleCharacter(c, armies, sight, realmId) {
  if (c.realmId === realmId || c.captivity?.realm === realmId) return c;
  const seen = c.armyId ? armies[c.armyId]?.commanderId === c.id : !c.travel && !c.captivity && sight[c.location] === "full";
  return { ...c, wins: null, travel: null, captivity: null, ...(!seen && { location: null, armyId: null }) };
}

/** Is a realm part of what happened? */
function takesPart(p, realmId) {
  const is = (x) => x === realmId;
  const side = (s) => Boolean(s) && (is(s.realm) || Boolean(s.realms?.includes(realmId)) || Boolean(s.allies?.includes(realmId)));
  return is(p.realm) || is(p.owner) || is(p.from) || is(p.to) || is(p.by) || is(p.besieger) || Boolean(p.allies?.includes(realmId)) || side(p.attacker) || side(p.defender);
}

/** Only the public facts of an event: the same for every realm that wasn't part of it, so worked out once. @type {WeakMap<object, any>} */
const PUBLIC = new WeakMap();
/** What each realm knows of a match's log so far, by the log's first event. @type {WeakMap<object, Record<string, {last: any, count: number, known: any[]}>>} */
const NEWS = new WeakMap();

/**
 * The log as a realm knows it. Events never change and the log only grows, so a view goes on where the
 * last one of the same log stopped (D-243).
 */
function visibleEvents(events, realmId) {
  if (!events.length) return [];
  let logs = NEWS.get(events[0]);
  if (!logs) NEWS.set(events[0], logs = {});
  let log = logs[realmId];
  if (!log || events[log.count - 1] !== log.last) log = logs[realmId] = { last: null, count: 0, known: [] };
  addVisible(log.known, events, log.count, realmId);
  log.last = events.at(-1);
  log.count = events.length;
  return log.known.slice(); // the kept list grows; a view handed out doesn't
}

function addVisible(out, events, from, realmId) {
  for (let i = from; i < events.length; i++) {
    const e = events[i];
    if (takesPart(e.payload, realmId)) out.push(e);
    else if (Object.hasOwn(PUBLIC_EVENTS, e.type)) {
      let seen = PUBLIC.get(e);
      if (!seen) PUBLIC.set(e, seen = Object.freeze({ ...e, payload: Object.freeze(Object.fromEntries(PUBLIC_EVENTS[e.type].filter((k) => k in e.payload).map((k) => [k, e.payload[k]]))) }));
      out.push(seen);
    }
  }
}

/** The applied orders of each player, by the record they come from: applyOrder never changes one, it makes a new one. @type {WeakMap<object, Record<string, any>>} */
const ORDERS = new WeakMap();

function ordersOf(applied, playerId) {
  let byPlayer = ORDERS.get(applied);
  if (!byPlayer) {
    byPlayer = {};
    for (const key of Object.keys(applied)) (byPlayer[key.slice(0, key.indexOf("/"))] ??= {})[key] = applied[key];
    ORDERS.set(applied, byPlayer);
  }
  return byPlayer[playerId] ?? {};
}

/**
 * The state as one player may see it. What he can't know is null (an army's `units`, a province's
 * `buildings`, …) and armies out of sight are missing. Adds `viewer` (his realm) and `sight`.
 * It is for reading only: it can't be advanced (nothing is scheduled) or saved.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} playerId
 */
export function visibleState(rules, world, state, playerId) {
  const player = Object.hasOwn(state.players, playerId) ? state.players[playerId] : null;
  if (!player) throw new Error(`visibleState: unknown player "${playerId}"`);
  const me = player.realmId;
  const sight = provinceSight(rules, world, state, me);
  const hides = (pid) => rules.terrain.vision.concealment.terrains.includes(world.provinces[pid].terrain);
  const mapOf = (obj, fn) => {
    const out = {};
    for (const id of Object.keys(obj)) { const x = fn(obj[id]); if (x) out[id] = x; }
    return out;
  };
  const mine = (b) => Object.values(b.sides).some((s) => s.armies.some((id) => state.armies[id]?.owner === me));
  const met = new Set(Object.values(state.battles).filter(mine).flatMap((b) => Object.values(b.sides).flatMap((s) => s.armies)));

  const shadowed = revealed(state, me, "shadow");
  const armies = mapOf(state.armies, (a) => {
    if (a.owner === me) return a;
    // An ally's armies hide only their standing orders, what they wait for and where their levies come from.
    if (allied(state, me, a.owner)) return { ...a, move: a.move && { ...a.move, scheduleId: null }, wait: null, standing: null, siegeOrder: null, homes: {}, lost: {} };
    const pid = armyProvince(a, state.time);
    if (shadowed.has(a.id)) return { ...visibleArmy(rules, a, true), move: a.move && { ...a.move, scheduleId: null } };
    const level = met.has(a.id) ? "full" : sight[pid];
    if (level === "own" || level === "full") return visibleArmy(rules, a, true);
    // A castle's garrison is not seen from outside: its fort level is known anyway.
    return level === "rough" && !hides(pid) && a.role !== "garrison" ? visibleArmy(rules, a, false) : null;
  });
  // At sea: fleets in the zones he sees, those in a Port if he sees the city; hostile cargoes there too.
  const seaSeen = seaSight(world, state, me);
  const fleets = mapOf(state.fleets, (f) => {
    if (f.owner === me) return f;
    const ally = allied(state, me, f.owner);
    const place = fleetPlace(f, state.time);
    if (!ally && !(isZone(world, place) ? seaSeen.has(place) : ["own", "full"].includes(sight[place]))) return null;
    return { ...f, prizes: null, lost: ally ? f.lost : {}, move: f.move && { path: ally ? f.move.path : [], leg: { ...f.move.leg, stopAt: ally ? f.move.leg.stopAt : null }, stop: ally ? f.move.stop : null, retreat: f.move.retreat, scheduleId: null } };
  });
  // Armies at sea too: another realm's shows its ships and how big it is, not where it lands.
  const voyages = mapOf(state.voyages, (v) => {
    if (v.owner === me) return v;
    const ally = allied(state, me, v.owner);
    if (!ally && shadowed.has(v.id)) return { ...v, scheduleId: null, army: visibleArmy(rules, v.army, true) };
    if (!ally && !seaSeen.has(voyageZone(world, v, state.time))) return null;
    return { ...v, from: ally ? v.from : null, dest: ally ? v.dest : null, path: ally ? v.path : [], scheduleId: null, army: visibleArmy(rules, v.army, ally) };
  });
  const cargoes = Object.values(state.shipments).map((x) => ({ id: x.id, from: x.from, to: x.to, goods: x.goods, zone: cargoZone(x, state.time) })).filter((x) => seaSeen.has(x.zone) && x.from !== me && x.to !== me);
  const inIt = (b) => Object.values(b.sides).some((s) => s.realms.includes(me));
  return {
    ...state,
    viewer: me,
    seaSeen: [...seaSeen].sort(),
    // From the sea it shows which towns have a Port.
    portsSeen: [...new Set([...seaSeen].flatMap((z) => world.seas.zones[z].coasts))].filter((pid) => hasPort(rules, state.provinces[pid])).sort(),
    cargoes,
    fleets,
    voyages,
    embarks: Object.fromEntries(Object.entries(state.embarks).filter(([id]) => state.armies[id]?.owner === me)),
    seaBattles: mapOf(state.seaBattles, (b) => (inIt(b) || seaSeen.has(b.zoneId) ? b : null)),
    sight,
    espionage: state.espionage[me] ? { [me]: state.espionage[me] } : {}, // agents are their realm's secret
    greatWorks: Object.fromEntries(Object.entries(state.greatWorks).map(([id, w]) => [id, id === me ? w : { stage: w.stage, job: null }])), // everyone sees what stands
    gameSeed: null,
    // Whether another player is away is his secret.
    players: mapOf(state.players, (p) => (p.id === playerId ? p : { ...p, steward: null, realmOrders: [] })),
    nextIds: {},
    scheduled: [],
    appliedOrders: ordersOf(state.appliedOrders, playerId),
    realms: mapOf(state.realms, (r) => (r.id === me ? r : { ...r, resources: null, upkeepUnpaid: null })),
    provinces: mapOf(state.provinces, (p) => (p.owner === me ? p : visibleProvince(p, sight[p.id], me))),
    alliances: mapOf(state.alliances, (x) => (Object.hasOwn(x.members, me) ? x : { ...x, members: mapOf(x.members, (m) => ({ ...m, leavesAt: null, scheduleId: null, expelVotes: {} })) })),
    proposals: mapOf(state.proposals, (o) => (o.from === me || o.to === me ? o : null)),
    trades: mapOf(state.trades, (t) => (t.from === me || t.to === me ? t : null)),
    shipments: mapOf(state.shipments, (x) => (x.from === me || x.to === me ? x : null)),
    calls: mapOf(state.calls, (c) => (c.from === me || c.to === me ? c : null)),
    armies,
    characters: mapOf(state.characters, (c) => visibleCharacter(c, armies, sight, me)),
    // Closed Ports: his own and his allies', and those on seas he sees.
    blockades: Object.fromEntries(Object.entries(state.blockades).filter(([pid, b]) => [me, ...alliesOf(state, me)].includes(state.provinces[pid].owner) || b.zones.some((z) => seaSeen.has(z)))),
    battles: mapOf(state.battles, (b) => {
      const level = sight[b.provinceId];
      if (mine(b) || level === "own" || level === "full") return b;
      return level === "rough" && !hides(b.provinceId) ? { ...b, combat: null, scheduleId: null } : null;
    }),
    events: visibleEvents(state.events, me),
  };
}
