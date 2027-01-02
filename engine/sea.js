// The sea (D-185): zones joined by lanes, from the map's `seas` (map.json). Goods sail from Port to
// Port through them (engine/trade.js). Pure geography and weather; a map without `seas` has none.
//
//   Between two Ports on the same zone a ship goes straight, seaRouteDistanceFactor times the distance.
//   Otherwise from the Port to the zone's middle, along the lanes and in again. A lane's length is
//   measured along its `via` points; one that leaves the map says how long it counts (`km`).
//   How the season hits ships depends on a zone's waters, open or sheltered: terrain.json seasons.sea.

import { greatCircleKm } from "./morale.js";

/**
 * @typedef {object} SeaZone
 * @property {string} id
 * @property {string} name
 * @property {number} lat
 * @property {number} lon
 * @property {string} waters     "open" | "sheltered" (any kind in terrain.json seasons.sea.speed)
 * @property {string[]} coasts   provinces whose Ports lie on it
 * @property {{id: string, km: number, name: string|null}[]} lanes  the zones next to it; a lane that leaves the map has a name
 */

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(isNum);

/** Check a map's `seas`; problems go to `err`. */
export function checkSeas(rules, map, byId, err) {
  const { seas } = map;
  if (seas === undefined) return;
  if (!Array.isArray(seas?.zones) || !Array.isArray(seas.links)) return err("map seas: needs zones and links");
  const zones = {};
  for (const z of seas.zones) {
    const tag = `map ${z?.id}`;
    if (typeof z?.id !== "string" || !z.id.startsWith("sea_")) { err(`${tag}: sea zone ids must start with sea_`); continue; }
    if (zones[z.id]) err(`${tag}: duplicate sea zone`);
    zones[z.id] = z;
    if (typeof z.name !== "string" || !z.name) err(`${tag}: missing name`);
    if (!isNum(z.lat) || !isNum(z.lon)) err(`${tag}: lat/lon must be numbers`);
    if (!Object.hasOwn(rules.terrain.seasons.sea.speed, z.waters)) err(`${tag}: unknown waters ${z.waters}`);
    for (const pid of Array.isArray(z.coasts) ? z.coasts : [err(`${tag}: coasts must be a list`)].flat().filter(Boolean)) {
      if (!byId[pid]?.features?.includes("coastal")) err(`${tag}: ${pid} is not a coastal province`);
    }
  }
  for (const [key, s] of Object.entries(seas.shores ?? {})) {
    const [pid, zone] = key.split("|");
    if (!zones[zone]?.coasts?.includes(pid)) err(`map shore ${key}: no such coast`);
    if (!isPoint(s?.at) || !(isNum(s.km) && s.km > 0)) err(`map shore ${key}: needs a point and km`);
  }
  const seen = new Set();
  for (const l of seas.links) {
    const key = [l?.a, l?.b].sort().join(" - ");
    if (!zones[l?.a] || !zones[l?.b] || l.a === l.b) err(`map sea lane ${key}: unknown zones`);
    if (seen.has(key)) err(`map sea lane ${key}: listed twice`);
    seen.add(key);
    if (l.km !== undefined ? !(isNum(l.km) && l.km > 0) : !(Array.isArray(l.via) && l.via.every(isPoint))) err(`map sea lane ${key}: needs via points, or km`);
  }
}

/** How long a province's coast roads are, by sea zone (tools/build_shores.py). */
export const coastOf = (seas, pid) => Object.fromEntries((seas?.zones ?? []).filter((z) => z.coasts.includes(pid) && seas.shores?.[`${pid}|${z.id}`]?.km > 0).map((z) => [z.id, seas.shores[`${pid}|${z.id}`].km]));

/**
 * The ports of a province by sea zone: routes that meet its land at one place start at one port, named by the first of
 * its seas (D-253). {zone: that zone}
 */
export function portsOf(seas, pid) {
  const first = {}, out = {};
  for (const z of seas?.zones ?? []) {
    const at = z.coasts?.includes(pid) && seas.shores?.[`${pid}|${z.id}`]?.at;
    if (at) out[z.id] = first[at.join()] ??= z.id;
  }
  return out;
}

/** The port of a province nearest to its city by the coast road (D-291): new ships lie there. Null without shores. */
export function homePortOf(seas, pid) {
  const coast = coastOf(seas, pid), ports = portsOf(seas, pid);
  const best = Object.keys(ports).sort((a, b) => (coast[a] ?? Infinity) - (coast[b] ?? Infinity) || (a < b ? -1 : 1))[0];
  return best ? ports[best] : null;
}

/** A lane's length: along its via points, unless it says how much it counts. */
function laneKm(link, zones) {
  if (link.km !== undefined) return link.km;
  const points = [zones[link.a], ...link.via.map(([lon, lat]) => ({ lat, lon })), zones[link.b]];
  return points.slice(1).reduce((sum, p, i) => sum + greatCircleKm(points[i], p), 0);
}

/**
 * The map's sea as the engine uses it.
 * @param {any} seas  map.json `seas`, checked, or undefined
 * @returns {{zones: Record<string, SeaZone>, ofProvince: Record<string, string[]>}}
 */
export function buildSeas(seas) {
  const zones = {};
  const ofProvince = {};
  for (const { id, name, lat, lon, waters, coasts } of seas?.zones ?? []) {
    zones[id] = { id, name, lat, lon, waters, coasts: [...coasts], lanes: [] };
    for (const pid of coasts) (ofProvince[pid] ??= []).push(id);
  }
  for (const l of seas?.links ?? []) {
    const km = laneKm(l, zones);
    const name = l.name ?? null;
    zones[l.a].lanes.push({ id: l.b, km, name });
    zones[l.b].lanes.push({ id: l.a, km, name });
  }
  return { zones, ofProvince };
}

/** What the season does to ships on these waters: speed (× km/h) and loss (× the share lost). */
export function seaWeather(T, waters, season) {
  const { speed, loss } = T.seasons.sea;
  return { speed: speed[waters][season], loss: loss[waters][season] };
}
