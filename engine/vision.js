// Fog of war (M9, GDD §5a, §19, D-135): what one player may know of the state. A pure view: it never
// changes the state and shares its objects, so callers must not change it either.
//
// Sight is a distance (D-334, docs/SIGHT_PROPOSAL.md): every own town, border fort, army and fleet is an eye that sees so
// many km around it, as the crow flies. An army inside such a circle is seen: in the inner part one counts its
// companies, further out only how big it is; from nearer by if it stands in forest, marsh or mountains. On its own
// and its allies' land a realm sees every army.
// What a realm knows of the towns themselves is a matter of provinces, on one of these levels:
//   "own"   the realm's own land
//   "full"  an army of its side is in the province and near the town, it is an ally's, or an agent scouted it (D-306)
//   "rough" its town lies in sight: who besieges it
//   "none"  out of sight
// Allies see what each of them sees (D-141). Ships are seen within a circle, and within `shore` km of every
// shore of its side; those that harm its coast always (engine/fleets.js harmsCoast, D-336).
// An army shadowed by an agent is known exactly, wherever it is, and where it is going (D-306).
// Known everywhere: owner, fort level, who is at war with whom, and who rules and serves the realms.
// Numbers: terrain.json `vision`, units.json `sight`.

import { armyEffects } from "./characters.js";
import { allied, alliesOf } from "./diplomacy.js";
import { revealed } from "./espionage.js";
import { fleetPlace, harmsCoast, isZone, seaSight } from "./fleets.js";
import { DEG_KM, armySpot, coastOf, fleetSpot, nearCoast, roadSpot, townSpot, voyageSpot } from "./places.js";
import { canMan, fortAt, fortPoint } from "./borderForts.js";
import { cargoZone } from "./seaRaids.js";
import { hasPort } from "./ships.js";
import { armyProvince } from "./supply.js";
import { harboursShut } from "./trade.js";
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

/**
 * Somebody who looks out: from where, and how far. An army within `km` is seen, one within `count` is counted.
 * @typedef {{id: string, kind: "town"|"fort"|"army"|"fleet"|"voyage", lat: number, lon: number, cos: number, km: number, count: number}} Eye
 */
const eyeAt = (id, kind, { lat, lon }, km, count) => ({ id, kind, lat, lon, cos: Math.cos((lat * Math.PI) / 180), km, count });
const factorOn = ({ terrains, factor }, world, pid) => (terrains.includes(world.provinces[pid]?.terrain) ? factor : 1);

/** How far an army on land sees, in km, and how far it counts. @returns {{km: number, count: number}} */
export function armySight(rules, world, state, a) {
  const V = rules.terrain.vision, units = Object.keys(a.units ?? {}).filter((id) => a.units[id] > 0).map((id) => rules.units[id]);
  const far = Math.max(0, ...units.map((u) => u.sight));
  const fort = a.role === "field" && !a.move ? fortAt(state, a.road) : null;
  const factor = factorOn(V.highGround, world, armyProvince(a, state.time)) * (1 + (armyEffects(rules, state, a).sightPct ?? 0));
  const km = Math.max(far, fort && canMan(state, a.owner, fort.provinceId) ? V.fort : 0) * factor;
  const scouts = Math.max(0, ...units.filter((u) => u.scout).map((u) => u.sight)) * factor;
  return { km, count: Math.max(km * V.countShare, scouts) };
}

/** How far a town looks out, in km. */
export const townSight = (rules, world, state, pid) => (rules.terrain.vision.town + rules.terrain.vision.perFortLevel * state.provinces[pid].fortLevel) * factorOn(rules.terrain.vision.highGround, world, pid);

/** Everyone who looks out for a realm and its allies. @returns {Eye[]} */
function eyesOf(rules, world, state, realms) {
  const V = rules.terrain.vision, out = [];
  for (const pid of world.provinceIds) {
    if (!realms.has(state.provinces[pid].owner)) continue;
    const km = townSight(rules, world, state, pid);
    out.push(eyeAt(pid, "town", townSpot(world, pid), km, km * V.countShare));
    // Its border and coastal forts look out by themselves (D-340).
    for (const to of Object.keys(state.provinces[pid].borderForts ?? {})) {
      const at = roadSpot(world, fortPoint(state, pid, to)), far = V.fort * factorOn(V.highGround, world, pid);
      if (at) out.push(eyeAt(`${pid}|${to}`, "fort", at, far, far * V.countShare));
    }
  }
  for (const a of Object.values(state.armies)) {
    if (a.role !== "field" || !realms.has(a.owner)) continue; // a garrison looks out from its town
    const at = armySpot(world, a, state.time), { km, count } = armySight(rules, world, state, a);
    if (at) out.push(eyeAt(a.id, "army", at, km, count));
  }
  for (const f of Object.values(state.fleets ?? {})) if (realms.has(f.owner)) out.push(eyeAt(f.id, "fleet", fleetSpot(world, f, state.time), V.ships, V.ships * V.countShare));
  for (const v of Object.values(state.voyages ?? {})) if (realms.has(v.owner)) out.push(eyeAt(v.id, "voyage", voyageSpot(world, v, state.time), V.ships, V.ships * V.countShare));
  return out;
}

/**
 * How well these eyes see a spot: 0 not at all, 1 that somebody is there, 2 well enough to count them.
 * @param {Eye[]} eyes
 * @param {{lat: number, lon: number}|null} at
 * @param {number} [cover]  the share of the distance from which one sees into the land there
 */
export function seenFrom(eyes, at, cover = 1) {
  if (!at) return 0;
  let best = 0;
  for (const e of eyes) {
    const y = (at.lat - e.lat) * DEG_KM, far = e.km * cover;
    if (y > far || y < -far) continue;
    const x = (at.lon - e.lon) * e.cos * DEG_KM, d2 = x * x + y * y;
    if (d2 > far * far) continue;
    const near = e.count * cover;
    if (d2 <= near * near) return 2;
    best = 1;
  }
  return best;
}

/** The provinces from whose shores a view's side looks out to sea. */
export const shoreWatch = (world, view) => (view.sight ? Object.keys(world.seas.ofProvince).filter((pid) => [view.viewer, ...alliesOf(view, view.viewer)].includes(view.provinces[pid].owner) && coastOf(world, pid)) : []);

/** Does this view show the ships at a spot at sea? @param {any} view  visibleState; without `sight` it shows all @param {string[]} [shores]  shoreWatch */
export const seaInSight = (rules, world, view, at, shores = shoreWatch(world, view)) => !view.sight || seenFrom(view.eyes, at) > 0 || shores.some((pid) => nearCoast(world, pid, at, rules.terrain.vision.shore));

/** From what share of the distance one sees an army in a province: less in forest, marsh and mountains. */
export const coverIn = (rules, world, pid) => factorOn(rules.terrain.vision.cover, world, pid);

/** Does a realm see every army in a province: in its own and its allies' land, and where an agent scouts? */
const openLand = (state, realmId, scouted, pid) => state.provinces[pid].owner === realmId || allied(state, realmId, state.provinces[pid].owner) || scouted.has(pid);

/** What a realm's side sees: its eyes, and how well it knows each province. @returns {{eyes: Eye[], sight: Record<string, Sight>}} */
function lookout(rules, world, state, realmId) {
  const realms = new Set([realmId, ...alliesOf(state, realmId)]);
  const eyes = eyesOf(rules, world, state, realms);
  const scouted = new Set([...realms].flatMap((r) => [...revealed(state, r, "scout")]));
  // An army in the province near enough to its town to count who is there knows the town too.
  const there = new Set(eyes.filter((e) => e.kind === "army").filter((e) => {
    const pid = armyProvince(state.armies[e.id], state.time);
    return seenFrom([e], townSpot(world, pid), coverIn(rules, world, pid)) === 2;
  }).map((e) => armyProvince(state.armies[e.id], state.time)));
  /** @type {Record<string, Sight>} */
  const sight = {};
  for (const pid of world.provinceIds) {
    const { owner } = state.provinces[pid];
    sight[pid] = owner === realmId ? "own" : realms.has(owner) || there.has(pid) || scouted.has(pid) ? "full"
      : seenFrom(eyes, townSpot(world, pid), coverIn(rules, world, pid)) ? "rough" : "none";
  }
  return { eyes, sight };
}

/**
 * How well a realm knows each province now, with its allies' eyes too.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} realmId
 * @returns {Record<string, Sight>}
 */
export const provinceSight = (rules, world, state, realmId) => lookout(rules, world, state, realmId).sight;

/**
 * Could an army be at a spot of a province that this view doesn't show?
 * @param {any} view  visibleState; a state without `sight` hides nothing
 * @param {{a: string, b: string, f: number}|{lat: number, lon: number}|null} [spot]  a point of a road, or any spot; null: at the town
 */
export function armiesHidden(rules, world, view, pid, spot = null) {
  if (!view.sight || openLand(view, view.viewer, revealed(view, view.viewer, "scout"), pid)) return false;
  const at = spot === null ? townSpot(world, pid) : "a" in spot ? roadSpot(world, spot) : spot;
  return seenFrom(view.eyes, at, coverIn(rules, world, pid)) === 0;
}

/** The provinces where a view may miss armies: all but the realm's own, its allies' and those an agent scouts. */
export function foggedLand(world, view) {
  if (!view.sight) return [];
  const scouted = revealed(view, view.viewer, "scout");
  return world.provinceIds.filter((pid) => !openLand(view, view.viewer, scouted, pid));
}

/** How a realm sees another's army: a function that gives {units} if it counts them, {size} from afar, or null. */
export function armyLook(rules, world, state, realmId) {
  const realms = new Set([realmId, ...alliesOf(state, realmId)]), eyes = eyesOf(rules, world, state, realms);
  const scouted = new Set([...realms].flatMap((r) => [...revealed(state, r, "scout")]));
  return (a) => {
    const pid = armyProvince(a, state.time);
    const level = openLand(state, realmId, scouted, pid) ? 2 : seenFrom(eyes, armySpot(world, a, state.time), coverIn(rules, world, pid));
    return level === 2 ? { units: a.units } : level ? { units: null, size: armySize(rules, a.units) } : null;
  };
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

/** Another realm's province: with a rough look, or on a coast of seas it has news from, only who besieges it; out of sight only owner and fort level. */
function visibleProvince(p, sight, realmId, fromSea) {
  const own = p.foraged[realmId];
  const base = { ...p, recruitment: null, slipway: null, muster: null, levyPool: null, captureChoice: null, garrisonDue: null, foraged: own === undefined ? {} : { [realmId]: own } };
  if (sight === "full") return base;
  const siege = (sight === "rough" || fromSea) && p.occupation ? { realm: p.occupation.realm, since: p.occupation.since } : null;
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
  const { eyes, sight } = lookout(rules, world, state, me);
  const scouted = new Set([me, ...alliesOf(state, me)].flatMap((r) => [...revealed(state, r, "scout")]));
  /** 0 to 2, for a spot in a province. */
  const sees = (pid, at) => (openLand(state, me, scouted, pid) ? 2 : seenFrom(eyes, at, coverIn(rules, world, pid)));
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
    // A castle's garrison is not seen from outside: its fort level is known anyway.
    if (a.role === "garrison") return met.has(a.id) || ["own", "full"].includes(sight[pid]) ? visibleArmy(rules, a, true) : null;
    const level = met.has(a.id) ? 2 : sees(pid, armySpot(world, a, state.time));
    return level ? visibleArmy(rules, a, level === 2) : null;
  });
  // At sea: ships near a shore of his side or within a circle, those in a Port also if he knows the city, and those that harm his coast; hostile cargoes where he has news from.
  const seaSeen = seaSight(world, state, me), side = [me, ...alliesOf(state, me)], shores = shoreWatch(world, { ...state, viewer: me, sight });
  const atSea = (at) => seaInSight(rules, world, { sight, eyes }, at, shores);
  const fought = new Set(Object.values(state.seaBattles).filter((b) => Object.values(b.sides).some((x) => x.realms.includes(me))).flatMap((b) => [...b.sides.a.fleets, ...b.sides.b.fleets]));
  const fleets = mapOf(state.fleets, (f) => {
    if (f.owner === me) return f;
    const ally = allied(state, me, f.owner);
    const place = fleetPlace(f, state.time);
    if (!ally && !fought.has(f.id) && !(!isZone(world, place) && ["own", "full"].includes(sight[place])) && !side.some((r) => harmsCoast(rules, world, state, f, r)) && !atSea(fleetSpot(world, f, state.time))) return null;
    return { ...f, prizes: null, lost: ally ? f.lost : {}, move: f.move && { path: ally ? f.move.path : [], leg: { ...f.move.leg, stopAt: ally ? f.move.leg.stopAt : null }, stop: ally ? f.move.stop : null, retreat: f.move.retreat, scheduleId: null } };
  });
  // Armies at sea too: another realm's shows its ships and how big it is, not where it lands.
  const voyages = mapOf(state.voyages, (v) => {
    if (v.owner === me) return v;
    const ally = allied(state, me, v.owner);
    if (!ally && shadowed.has(v.id)) return { ...v, scheduleId: null, army: visibleArmy(rules, v.army, true) };
    if (!ally && !atSea(voyageSpot(world, v, state.time))) return null;
    return { ...v, from: ally ? v.from : null, dest: ally ? v.dest : null, path: ally ? v.path : [], scheduleId: null, army: visibleArmy(rules, v.army, ally) };
  });
  const cargoes = Object.values(state.shipments).map((x) => ({ id: x.id, from: x.from, to: x.to, goods: x.goods, zone: cargoZone(x, state.time) })).filter((x) => seaSeen.has(x.zone) && x.from !== me && x.to !== me);
  const coasts = new Set([...seaSeen].flatMap((z) => world.seas.zones[z].coasts));
  const inIt = (b) => Object.values(b.sides).some((s) => s.realms.includes(me));
  return {
    ...state,
    viewer: me,
    seaSeen: [...seaSeen].sort(),
    // The seas whose middle, where fleets wait, lies in sight.
    seaWatched: Object.keys(world.seas.zones).filter((z) => atSea(world.seas.zones[z])).sort(),
    // From the sea it shows which towns have a Port, and which are besieged: trade needs to know (D-334).
    portsSeen: [...coasts].filter((pid) => hasPort(rules, state.provinces[pid])).sort(),
    // Merchants bring word of independent harbours that take no goods now, near or far (D-346).
    harboursShut: harboursShut(world, state),
    cargoes,
    fleets,
    voyages,
    embarks: Object.fromEntries(Object.entries(state.embarks).filter(([id]) => state.armies[id]?.owner === me)),
    seaBattles: mapOf(state.seaBattles, (b) => (inIt(b) || atSea(world.seas.zones[b.zoneId]) ? b : null)),
    sight,
    eyes,
    espionage: state.espionage[me] ? { [me]: state.espionage[me] } : {}, // agents are their realm's secret
    greatWorks: Object.fromEntries(Object.entries(state.greatWorks).map(([id, w]) => [id, id === me ? w : { stage: w.stage, job: null }])), // everyone sees what stands
    gameSeed: null,
    // Whether another player is away is his secret.
    players: mapOf(state.players, (p) => (p.id === playerId ? p : { ...p, steward: null, realmOrders: [] })),
    nextIds: {},
    scheduled: [],
    appliedOrders: ordersOf(state.appliedOrders, playerId),
    realms: mapOf(state.realms, (r) => (r.id === me ? r : { ...r, resources: null, upkeepUnpaid: null })),
    provinces: mapOf(state.provinces, (p) => (p.owner === me ? p : visibleProvince(p, sight[p.id], me, coasts.has(p.id)))),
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
      const level = mine(b) ? 2 : sees(b.provinceId, b.road ? roadSpot(world, b.road) : townSpot(world, b.provinceId));
      return level === 2 ? b : level ? { ...b, combat: null, scheduleId: null } : null;
    }),
    events: visibleEvents(state.events, me),
  };
}
