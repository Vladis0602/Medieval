// Fleets (stage 2 of the naval layer, D-190 to D-192): where they are, where they can sail and how
// long it takes, whom they meet and what they see. Pure reads; the orders are in engine/orders/fleets.js, the
// battles in engine/orders/seaBattles.js, the raids in engine/seaRaids.js. Numbers: ships.json.
//
//   A fleet is at a place (`at`): a Port's province, or a sea zone. While it sails, `move.leg` says
//   between which two places, and `at` is where it came from.
//   A province can have two ports on different seas (D-291): the fleet lies in one of them (`port`), the one it came
//   in by or, if new, the one nearest to the city, and leaves by the seas of that one.
//   It sails from zone to zone along the lanes, not along one that leaves the map (those have a
//   name): that way is for goods only. Ports are where it starts and ends, not a way through.
//   A fleet is as fast as its slowest ship, slower in rough weather, faster by the match's pace.
//   Its own and its allies' Ports take it in. There it is safe and repairs.
//   At sea it has one task. "guard": it fights every hostile fleet in its zone. "raid": it takes
//   from hostile cargoes that pass (engine/seaRaids.js), and seeks no battle itself. "blockade": it closes
//   the enemies' Ports there (engine/blockades.js) and fights like a guard. "escort": it fights like a guard, and
//   sails along with the realm's armies that leave from where it lies (engine/orders/voyages.js).

import { canMan, fortAt } from "./borderForts.js";
import { simulateBattle } from "./combat.js";
import { portSeas } from "./coasts.js";
import { allied, alliesOf, atWar } from "./diplomacy.js";
import { greatCircleKm } from "./morale.js";
import { paceOf } from "./pace.js";
import { seaWeather } from "./sea.js";
import { seasonAt } from "./seasons.js";
import { hasPort, watersAt } from "./ships.js";
import { MS_PER_HOUR } from "./time.js";

export const FLEET_TASKS = ["guard", "raid", "blockade", "escort"];

/**
 * @typedef {object} Fleet
 * @property {string} id
 * @property {string} owner
 * @property {string} at       province id (in its Port) or sea zone id
 * @property {string|null} port     in a province: which of its ports, by the zone that names it; null at sea (or unknown: the home port)
 * @property {Record<string, number>} ships  by type; 0.4 = one at 40% strength
 * @property {Record<string, number>} lost   strength it can win back in a Port
 * @property {"guard"|"raid"|"blockade"|"escort"} task
 * @property {null|{path: string[], leg: {from: string, to: string, startedAt: number, arriveAt: number}, retreat: boolean, scheduleId: string|null}} move  path: places after this leg
 * @property {null|{by: Record<string, Record<string, number>>, reportedAt: number|null}} prizes  what it took since the last report, by the realm that lost it
 */

export const isZone = (world, place) => Object.hasOwn(world.seas.zones, place);
export const shipCount = (ships) => Object.values(ships ?? {}).reduce((s, n) => s + n, 0);

/** The name of a place, for texts. */
export const placeName = (world, place) => world.seas.zones[place]?.name ?? world.provinces[place]?.name ?? place;

/** Km/h of a fleet in calm weather, before the match's pace: that of its slowest ship. */
export const fleetSpeed = (rules, ships) => Math.min(...Object.keys(ships).filter((id) => ships[id] > 0).map((id) => rules.sea.units[id].speedKmh));

/** May a realm's fleets lie in this province's Port? */
export function portOpen(rules, state, realm, pid) {
  const p = Object.hasOwn(state.provinces, pid) ? state.provinces[pid] : null;
  return Boolean(p) && (p.owner === realm || allied(state, realm, p.owner)) && hasPort(rules, p);
}

/** The port in which a fleet lies in a province, by the zone that names it, or null (D-291). */
export const portLain = (world, fleet) => (isZone(world, fleet.at) ? null : fleet.port ?? world.provinces[fleet.at]?.homePort ?? null);

/** The port of a province towards a zone. */
const portTowards = (world, pid, zone) => world.provinces[pid]?.ports[zone] ?? null;

/** Bring a fleet that isn't under way to a place, by the sea it comes from. */
export function moor(world, fleet, place, from) {
  fleet.at = place;
  fleet.port = isZone(world, place) ? null : portTowards(world, place, from);
}

/** The sea battle a fleet is in, or null. */
export const seaBattleOf = (state, fleetId) => Object.values(state.seaBattles ?? {}).find((b) => b.sides.a.fleets.includes(fleetId) || b.sides.b.fleets.includes(fleetId)) ?? null;

/** Hours between a zone and a town on its coast, now. */
export function coastHours(rules, world, state, speed, zone, pid) {
  const z = world.seas.zones[zone];
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  const kmh = speed * paceOf(rules, state).marchSpeed * seaWeather(rules.terrain, z.waters, season).speed;
  return (greatCircleKm(z, world.provinces[pid]) * rules.data.economy.trade.seaRouteDistanceFactor) / kmh;
}

/**
 * Hours from a place to every place a fleet can reach: {place: {hours, prev}}.
 * @param {string} realm  whose Ports are open to it
 * @param {number} speed  km/h in calm weather
 * @param {string|null} [port]  the port of the province `start` it leaves by; null for any
 */
export function sailingTimes(rules, world, state, realm, speed, start, port = null) {
  const { zones, ofProvince } = world.seas;
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  const kmh = speed * paceOf(rules, state).marchSpeed;
  const wind = (z) => seaWeather(rules.terrain, zones[z].waters, season).speed;
  const toPort = (z, pid) => coastHours(rules, world, state, speed, z, pid);
  const steps = (place) => {
    if (!zones[place]) return place === start ? (ofProvince[place] ?? []).filter((z) => port === null || portTowards(world, place, z) === port).map((z) => [z, toPort(z, place)]) : [];
    const lanes = zones[place].lanes.filter((l) => l.name === null).map((l) => [l.id, (l.km / 2 / wind(place) + l.km / 2 / wind(l.id)) / kmh]);
    return [...lanes, ...zones[place].coasts.filter((pid) => portOpen(rules, state, realm, pid)).map((pid) => [pid, toPort(place, pid)])];
  };
  const best = { [start]: { hours: 0, prev: null } };
  const front = new Set([start]);
  while (front.size) {
    let cur = null;
    for (const p of front) if (cur === null || best[p].hours < best[cur].hours || (best[p].hours === best[cur].hours && p < cur)) cur = p;
    front.delete(cur);
    best[cur].done = true;
    for (const [to, h] of steps(cur)) {
      const hours = best[cur].hours + h;
      if (best[to]?.done || best[to]?.hours <= hours) continue;
      best[to] = { hours, prev: cur };
      front.add(to);
    }
  }
  return best;
}

/** The places from `start` (left out) to `dest`, or null. */
export function wayTo(times, dest) {
  if (!times[dest]) return null;
  const path = [];
  for (let p = dest; times[p].prev !== null; p = times[p].prev) path.unshift(p);
  return path;
}

/**
 * How a fleet gets to a place from where it is now. One under way finishes the stretch it is on or
 * turns back, whichever is faster.
 * @param {any} fleet
 * @returns {{path: string[], hours: number, back: boolean}|null}  path: the places after the present stretch (or after turning back)
 */
export function fleetRoute(rules, world, state, fleet, dest) {
  const speed = fleetSpeed(rules, fleet.ships);
  const from = (start, port) => {
    const times = sailingTimes(rules, world, state, fleet.owner, speed, start, port);
    const path = wayTo(times, dest);
    return path && { path, hours: times[dest].hours };
  };
  if (!fleet.move) {
    const way = from(fleet.at, portLain(world, fleet));
    return way && { ...way, back: false };
  }
  const { leg } = fleet.move;
  const on = from(leg.to, portTowards(world, leg.to, leg.from));
  const back = from(leg.from, portTowards(world, leg.from, leg.to));
  const onHours = on ? on.hours + (leg.arriveAt - state.time) / MS_PER_HOUR : Infinity;
  const backHours = back ? back.hours + (state.time - leg.startedAt) / MS_PER_HOUR : Infinity;
  if (!on && !back) return null;
  // Just left, both ways are the same but for rounding: it sails on.
  return onHours <= backHours + 0.01 ? { path: on.path, hours: onHours, back: false } : { path: back.path, hours: backHours, back: true };
}

/** The nearest Port that takes a fleet in, or null: {place, path, hours}. Only for one that isn't under way. */
export function nearestPort(rules, world, state, fleet) {
  const times = sailingTimes(rules, world, state, fleet.owner, fleetSpeed(rules, fleet.ships), fleet.at, portLain(world, fleet));
  const ports = Object.keys(times).filter((p) => p !== fleet.at && !isZone(world, p)).sort((a, b) => times[a].hours - times[b].hours || (a < b ? -1 : 1));
  return ports.length ? { place: ports[0], path: wayTo(times, ports[0]), hours: times[ports[0]].hours } : null;
}

/** The place a fleet is nearest to now. */
export function fleetPlace(fleet, time) {
  if (!fleet.move) return fleet.at;
  const { from, to, startedAt, arriveAt } = fleet.move.leg;
  return time - startedAt < arriveAt - time ? from : to;
}

/** Fleets that lie in a zone, not under way. */
export const fleetsIn = (state, zone) => Object.values(state.fleets ?? {}).filter((f) => f.at === zone && !f.move);

/** Would these two fleets fight if they met? Raiders leave each other alone. */
export const willFight = (state, a, b) => atWar(state, a.owner, b.owner) && (a.task !== "raid" || b.task !== "raid");

/** Everyone in a zone who fights on `realm`'s side against `enemy`. */
export const onSide = (state, fleets, realm, enemy) => fleets.filter((f) => (f.owner === realm || allied(state, f.owner, realm)) && atWar(state, f.owner, enemy));

/** The ships of several fleets together. */
export function shipsOf(fleets) {
  const out = {};
  for (const f of fleets) for (const [id, n] of Object.entries(f.ships)) out[id] = (out[id] ?? 0) + n;
  return out;
}

/** What a battle at sea between these ships would come to, without luck: the real combat code (never an estimate). */
export function seaForecast(rules, world, state, zone, own, enemy) {
  const terrain = watersAt(world.seas.zones[zone], seasonAt(rules.terrain, state.time, world.scenario.startSeason));
  const side = (units) => ({ units, martial: null });
  const b = simulateBattle(rules.sea, { attacker: side(own), defender: side(enemy), terrain }, { maxRounds: rules.sea.combat.maxRounds });
  const left = (s) => shipCount(s.units) / Math.max(1e-9, shipCount(s.start));
  return { winner: b.winner, rounds: b.round, left: { own: left(b.sides.a), enemy: left(b.sides.b) } };
}

/**
 * The zones a realm sees: those that touch its own or its allies' land, or where their fleets are.
 * @returns {Set<string>}
 */
export function seaSight(world, state, realm) {
  const eyes = new Set([realm, ...alliesOf(state, realm)]);
  const seen = new Set();
  for (const [pid, zones] of Object.entries(world.seas.ofProvince)) if (eyes.has(state.provinces[pid]?.owner)) for (const z of zones) seen.add(z);
  for (const f of Object.values(state.fleets ?? {})) {
    if (!eyes.has(f.owner)) continue;
    const place = fleetPlace(f, state.time);
    for (const z of isZone(world, place) ? [place] : world.seas.ofProvince[place] ?? []) seen.add(z);
  }
  // A manned coastal fort watches the seas next to its own too (D-222).
  for (const a of Object.values(state.armies ?? {})) {
    const fort = eyes.has(a.owner) && a.role === "field" && !a.move ? fortAt(state, a.road) : null;
    if (fort && isZone(world, fort.to) && canMan(state, a.owner, fort.provinceId)) for (const z of portSeas(world.provinces[fort.provinceId], fort.to)) for (const l of world.seas.zones[z].lanes) if (l.name === null) seen.add(l.id);
  }
  return seen;
}
