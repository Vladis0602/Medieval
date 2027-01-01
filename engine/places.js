// Where everything is on the land and at sea, in degrees (D-334): armies in towns and on roads, fleets in Ports and on
// their lanes. The roads and lanes are those on the map, so what stands inside a circle drawn there is inside it here.
// Pure reads. The land doesn't move: its lines are worked out once per world.

import { legFraction } from "./roads.js";
import { lyingAt, sailed } from "./lanes.js";
import { createWays } from "./ways.js";

/** @typedef {{lat: number, lon: number}} Spot */

/** @type {WeakMap<object, {roads: import("./ways.js").Ways, seats: Record<string, [number, number]>, flat: number, lanes: Map<string, [number, number][]>}>} */
const MAPS = new WeakMap();

function mapOf(world) {
  let m = MAPS.get(world);
  if (m) return m;
  const all = Object.values(world.provinces);
  const flat = Math.cos((all.reduce((s, p) => s + p.lat, 0) / all.length) * Math.PI / 180); // degrees of longitude are this much shorter
  const toXY = (lon, lat) => /** @type {[number, number]} */ ([lon * flat, lat]);
  const seats = Object.fromEntries(all.map((p) => [p.id, toXY(p.lon, p.lat)]));
  const { ways, shores } = world.lines;
  const roads = createWays(seats, { mapData: { ways, seas: { shores, zones: Object.values(world.seas.zones) } }, proj: { toXY } });
  MAPS.set(world, m = { roads, seats, flat, lanes: new Map() });
  return m;
}

const spotOf = (m, [x, y]) => ({ lat: y, lon: x / m.flat });

/** @returns {Spot} */
export const townSpot = (world, pid) => world.provinces[pid];

/** A point of a road. @param {{a: string, b: string, f: number}} point @returns {Spot|null} */
export function roadSpot(world, { a, b, f }) {
  const m = mapOf(world), xy = m.roads.at(a, b, f);
  return xy && spotOf(m, xy);
}

/** Where an army on land is. @returns {Spot|null} */
export function armySpot(world, army, time) {
  const { leg } = army.move ?? {};
  if (leg) return roadSpot(world, { a: leg.a, b: leg.b, f: legFraction(leg, time) });
  return army.road ? roadSpot(world, army.road) : townSpot(world, army.location);
}

/** The line between two neighbouring places at sea; one in a Port begins at its shore. */
function laneLine(world, m, a, b) {
  const key = `${a}|${b}`;
  let line = m.lanes.get(key);
  if (line) return line;
  const { zones } = world.seas, { lanes, shores } = world.lines;
  const xy = ([lon, lat]) => /** @type {[number, number]} */ ([lon * m.flat, lat]);
  const at = (id, other) => (zones[id] ? xy([zones[id].lon, zones[id].lat]) : shores[`${id}|${other}`] ? xy(shores[`${id}|${other}`].at) : m.seats[id]);
  const lane = zones[a] && zones[b] ? lanes.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a)) : null;
  const shore = shores[`${a}|${b}`] ?? shores[`${b}|${a}`];
  const via = lane ? (lane.a === a ? lane.via : lane.via.toReversed()) : zones[a] ? (shore?.via ?? []).toReversed() : shore?.via ?? [];
  m.lanes.set(key, line = [at(a, b), ...via.map(xy), at(b, a)]);
  return line;
}

/** A share of the way between two neighbouring places at sea. @returns {Spot} */
function laneSpot(world, a, b, f) {
  const m = mapOf(world), line = laneLine(world, m, a, b);
  const parts = line.slice(1).map(([x, y], i) => Math.hypot(x - line[i][0], y - line[i][1]));
  let go = Math.max(0, Math.min(1, f)) * parts.reduce((s, n) => s + n, 0), i = 0;
  while (i < parts.length - 1 && go > parts[i]) go -= parts[i++];
  const k = parts[i] > 0 ? go / parts[i] : 0, [x, y] = line[i], [u, v] = line[i + 1];
  return spotOf(m, [x + (u - x) * k, y + (v - y) * k]);
}

const placeSpot = (world, place, port) => {
  const zone = world.seas.zones[place];
  return zone ?? (port && world.lines.shores[`${place}|${port}`] ? laneSpot(world, place, port, 0) : townSpot(world, place));
};

/** Where a fleet is. @returns {Spot} */
export function fleetSpot(world, fleet, time) {
  const { leg } = fleet.move ?? {};
  if (leg) return laneSpot(world, leg.from, leg.to, sailed(leg, time));
  const lying = lyingAt(fleet);
  return lying ? laneSpot(world, lying.at, lying.to, lying.f) : placeSpot(world, fleet.at, fleet.port);
}

/** Where an army at sea is. @returns {Spot} */
export const voyageSpot = (world, v, time) => (v.leg ? laneSpot(world, v.leg.from, v.leg.to, sailed(v.leg, time)) : placeSpot(world, v.at, null));

