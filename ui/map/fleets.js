// Fleets on the overlay layer (stage 2 of the naval layer, D-193): where each ship badge is drawn,
// the battles at sea, and the line a fleet follows. Pure functions (no DOM), tested in Node;
// mapView.js draws them. A fleet at sea lies below the point of its zone, clear of the zone's name;
// one in a Port just off its shore; one under way moves along the lines on the map (D-220).

import { companies, headCounts, shieldText } from "./armies.js";
import { sailed, shareFrom } from "../../engine/lanes.js";
import { homePortOf, portsOf } from "../../engine/sea.js";
import { laneBetween, shoreLine, shoreParts } from "./seaLanes.js";

/** Sizes in screen px. overWay: a ship under way floats this much above its point of the route, which a red dot marks (D-341). */
export const FLEET = { spacing: 30, belowName: 30, offPort: 27, offShore: 22, aboveShip: 9, overWay: 18, blockade: 20, hitMouse: 16, hitTouch: 22 };

/** Points and lanes of the sea in map units, built once per map; null for a map without seas. */
export function seaChart(model) {
  const { seas, provinces } = model.mapData;
  if (!seas) return null;
  const xy = ([lon, lat]) => model.proj.toXY(lon, lat);
  const zones = Object.fromEntries(seas.zones.map((z) => [z.id, xy([z.lon, z.lat])]));
  const seats = Object.fromEntries(provinces.map((p) => [p.id, xy([p.lon, p.lat])]));
  const zoneOf = {};
  for (const z of seas.zones) for (const pid of z.coasts ?? []) (zoneOf[pid] ??= []).push(z.id);
  const lanes = new Map(), ports = {};
  /** Between a town and a sea next to it, by the shore. */
  const shoreWay = (a, b) => (zones[b] && zoneOf[a]?.includes(b) ? shoreLine(model.mapData, a, b).map(xy) : zones[a] && zoneOf[b]?.includes(a) ? shoreWay(b, a).reverse() : null);
  const homes = {};
  const shores = Object.fromEntries(Object.entries(seas.shores ?? {}).map(([key, s]) => [key, xy(s.at)]));
  const chart = {
    zones, zoneOf,
    /** Every way for ships once, for aiming at a point of one (roads.js roadAt): the lanes, and those from a sea to its coasts. */
    lanes: [...seas.links.filter((l) => !l.stubs).map((l) => ({ a: l.a, b: l.b, link: "lane" })), ...seas.zones.flatMap((z) => (z.coasts ?? []).map((pid) => ({ a: z.id, b: pid, link: "lane" })))],
    /** The lines of those ways, as ways.js gives those of the roads. */
    laneWays: { line(a, b) { return chart.sail(a, b); }, share: (_a, _b, f) => f },
    /** Where the way from a province to a zone leaves the land, or null. @returns {[number, number]|null} */
    shore: (pid, zone) => shores[`${pid}|${zone}`] ?? null,
    /** The zone that names the port of a province towards this one (D-253). */
    port: (pid, zone) => (ports[pid] ??= portsOf(seas, pid))[zone] ?? zone,
    /** The port nearest to the city, where new ships lie (D-291). */
    home: (pid) => (homes[pid] ??= homePortOf(seas, pid) ?? zoneOf[pid]?.[0]),
    /** @param {string} id  a zone or a province */
    at: (id) => zones[id] ?? seats[id] ?? null,
    /** The way between two neighbouring places. @returns {[number, number][]} */
    way(a, b) {
      const key = `${a}|${b}`;
      if (!lanes.has(key)) lanes.set(key, zones[a] && zones[b] ? laneBetween(seas, a, b).map(xy) : shoreWay(a, b) ?? [this.at(a), this.at(b)].filter(Boolean));
      return lanes.get(key);
    },
    /** The same for ships: from the shore instead of the town. */
    sail(a, b) {
      const key = `sail|${a}|${b}`;
      if (!lanes.has(key)) lanes.set(key, zones[b] && zoneOf[a]?.includes(b) ? shoreParts(model.mapData, a, b).sea.map(xy) : zones[a] && zoneOf[b]?.includes(a) ? shoreParts(model.mapData, b, a).sea.map(xy).reverse() : this.way(a, b));
      return lanes.get(key);
    },
    /** The way over land from a town to its shore. */
    land(pid, zone) {
      const key = `land|${pid}|${zone}`;
      if (!lanes.has(key)) lanes.set(key, shoreParts(model.mapData, pid, zone).land.map(xy));
      return lanes.get(key);
    },
    /** The zone whose point is nearest. */
    nearest(x, y) {
      let best = null, bestD = Infinity;
      for (const [id, [zx, zy]] of Object.entries(zones)) { const d = Math.hypot(zx - x, zy - y); if (d < bestD) { best = id; bestD = d; } }
      return best && { id: best, d: bestD };
    },
  };
  return chart;
}

const lengths = (line) => line.slice(1).map(([x, y], i) => Math.hypot(x - line[i][0], y - line[i][1]));
/** What is left of a line after a share of its length; its first point is where that is. */
export function restOfLine(line, share) {
  const parts = lengths(line);
  let go = Math.max(0, Math.min(1, share)) * parts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < parts.length; i++) {
    if (go <= parts[i] && parts[i] > 0) {
      const f = go / parts[i], [x, y] = line[i], [nx, ny] = line[i + 1];
      return [[x + (nx - x) * f, y + (ny - y) * f], ...line.slice(i + 1)];
    }
    go -= parts[i];
  }
  return line.slice(-1);
}

/** The direction from one point to another, of length 1. */
const towards = ([x, y], [tx, ty]) => { const d = Math.hypot(tx - x, ty - y) || 1; return [(tx - x) / d, (ty - y) / d]; };
/** A line from one share of its length to a later one. */
const partOf = (line, from, to) => (to <= 0 ? line.slice(0, 1) : restOfLine(restOfLine([...line].reverse(), 1 - to).reverse(), from / to));
/** Where a point between two places is (engine/lanes.js). @returns {[number, number]|undefined} */
export const laneXY = (chart, { at, to, f }) => restOfLine(chart.sail(at, to), f)[0];
/** Ships in a fleet, damaged ones included. */
export const shipsIn = (ships, lost) => headCounts(ships, lost);
/** "fleet_7" → "Fleet 7". */
export const fleetName = (id) => { const n = /_(\d+)$/.exec(id)?.[1]; return n ? `Fleet ${n}` : id; };

/**
 * @param {NonNullable<ReturnType<typeof seaChart>>|null} chart
 * @param {any} view
 * @returns {{id: string, owner: string, x: number, y: number, dx: number, dy: number, text: string, raiding: boolean, fighting: boolean}[]}
 */
export function fleetMarkers(chart, view) {
  if (!chart) return [];
  const fighting = new Set(Object.values(view.seaBattles ?? {}).flatMap((b) => [...b.sides.a.fleets, ...b.sides.b.fleets]));
  const out = [];
  const lying = new Map();
  for (const f of Object.values(view.fleets ?? {}).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const m = { id: f.id, owner: f.owner, x: 0, y: 0, dx: 0, dy: 0, text: String(shipsIn(f.ships, f.lost)), raiding: f.task === "raid", fighting: fighting.has(f.id), onWay: false };
    if (f.move?.leg) {
      const way = chart.sail(f.move.leg.from, f.move.leg.to);
      if (!way.length) continue;
      [m.x, m.y] = restOfLine(way, sailed(f.move.leg, view.time))[0];
      Object.assign(m, { onWay: true, dy: -FLEET.overWay });
      out.push(m);
      continue;
    }
    const at = f.spot ? laneXY(chart, { at: f.at, ...f.spot }) : chart.at(f.at);
    if (!at) continue;
    [m.x, m.y] = at;
    const zone = f.spot ? `${f.spot.to}|${f.spot.f.toFixed(4)}` : f.port ?? chart.home(f.at);
    const sea = chart.zones[zone];
    const shore = chart.shore(f.at, zone);
    if (shore) [m.x, m.y] = shore;
    if (f.spot) Object.assign(m, { onWay: true, dy: -FLEET.overWay });
    else if (chart.zones[f.at] || !sea) m.dy = FLEET.belowName;
    else {
      const [dx, dy] = towards([m.x, m.y], chart.sail(f.at, zone)[1]);
      const off = shore ? FLEET.offShore : FLEET.offPort;
      m.dx = dx * off;
      m.dy = dy * off;
    }
    out.push(m);
    const spot = `${f.at}|${zone}`;
    lying.set(spot, [...(lying.get(spot) ?? []), m]);
  }
  for (const group of lying.values()) group.forEach((m, i) => { m.dx += (i - (group.length - 1) / 2) * FLEET.spacing; });
  return out;
}

/**
 * What is left of the stretch an army at sea is on, from where it is now. Its ships sail between the shore and the
 * sea; when they have landed it goes on over land to the town (crossings.js `ashoreMs`).
 * @returns {[number, number][]}
 */
export function voyageRest(chart, v, time, ashoreMs = 0) {
  const { from, to, startedAt, arriveAt } = v.leg;
  const sea = chart.sail(from, to);
  if (chart.zones[to]) return restOfLine(sea, sailed(v.leg, time));
  const walk = Math.min(ashoreMs, arriveAt - startedAt), landAt = arriveAt - walk;
  const land = walk > 0 ? [...chart.land(to, from)].reverse() : sea.slice(-1);
  return time < landAt ? [...restOfLine(sea, (time - startedAt) / (landAt - startedAt)), ...land.slice(1)] : restOfLine(land, walk > 0 ? (time - landAt) / walk : 0);
}

/**
 * Armies at sea (D-198), and those landing (`ship` false: they have left their ships): like the shield of an army on land (armyMarkers), above their ships.
 * @returns {{id: string, owner: string, age: null, sea: true, ship: boolean, x: number, y: number, dx: number, dy: number, moving: boolean, count: number|null, text: string, fighting: boolean, retreating: boolean}[]}
 */
export function voyageMarkers(chart, view, clock = null) {
  if (!chart) return [];
  const out = [];
  const lying = new Map();
  for (const v of Object.values(view.voyages ?? {}).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const walk = v.leg && clock && !chart.zones[v.leg.to] ? clock.ashoreMs(view, v) : 0;
    const at = v.leg ? voyageRest(chart, v, view.time, walk)[0] : chart.at(v.at);
    const ship = !(walk > 0 && v.leg.arriveAt - view.time <= walk); // landed: it walks up to the town
    if (!at) continue;
    const key = v.leg ? `${v.leg.from}|${v.leg.to}|${v.leg.arriveAt}` : v.at; // those that sail together lie side by side
    const n = lying.get(key) ?? 0;
    lying.set(key, n + 1);
    out.push({ id: v.id, owner: v.owner, age: null, sea: true, ship, x: at[0], y: at[1], dx: n * FLEET.spacing, dy: !ship ? 0 : v.leg ? -FLEET.overWay : -FLEET.aboveShip, onWay: Boolean(v.leg), moving: Boolean(v.leg), count: v.army.units ? companies(v.army) : null, text: shieldText(v.army), fighting: false, retreating: Boolean(v.retreat) });
  }
  return out;
}

/** The line an army at sea follows: to its coast, or to the one it might be sent to. @param {{line: string[], back: boolean}|null} [plan] */
export function voyageLine(chart, v, time, plan = null, ashoreMs = 0) {
  let line = [], last = v.at;
  if (v.leg) {
    const rest = voyageRest(chart, v, time, ashoreMs);
    last = plan?.back ? v.leg.from : v.leg.to;
    if (!plan?.back) line = rest;
    else { // turn round: back along what it has done of this stretch
      const whole = [...chart.way(v.leg.from, v.leg.to)].reverse(), sum = (l) => lengths(l).reduce((a, b) => a + b, 0);
      line = restOfLine(whole, sum(rest) / (sum(whole) || 1));
    }
  }
  return [...line, ...(plan?.line ?? [...v.path, ...(v.dest && v.leg?.to !== v.dest ? [v.dest] : [])]).flatMap((p, i) => { const way = chart.way(last, p); last = p; return i || line.length ? way.slice(1) : way; })];
}

/**
 * Closed Ports (D-195): a red mark on the port icon toward each sea that is closed; on a map without shores, off the city.
 * @returns {{id: string, x: number, y: number, dx: number, dy: number}[]}
 */
export function blockadeMarkers(chart, view) {
  if (!chart) return [];
  return Object.entries(view.blockades ?? {}).flatMap(([pid, b]) => b.zones.map((z) => {
    const shore = chart.shore(pid, z);
    if (shore) { // on the port icon; beside it, on the closed route, if the port serves other seas too
      const others = chart.zoneOf[pid].some((x) => x !== z && !b.zones.includes(x) && chart.port(pid, x) === chart.port(pid, z));
      const [dx, dy] = others ? towards(shore, chart.zones[z]) : [0, 0];
      return { id: `${pid}|${z}`, x: shore[0], y: shore[1], dx: dx * FLEET.blockade, dy: dy * FLEET.blockade };
    }
    const [x, y] = chart.at(pid);
    const [dx, dy] = towards([x, y], chart.zones[z]);
    return { id: `${pid}|${z}`, x, y, dx: dx * FLEET.blockade, dy: dy * FLEET.blockade };
  }));
}

/** Battles at sea, in the zone they are fought in, or where the fleets met on the way between two places. */
export const seaBattleMarkers = (chart, view) => (chart ? Object.values(view.seaBattles ?? {}).filter((b) => chart.zones[b.zoneId]).map((b) => {
  const met = [...b.sides.a.fleets, ...b.sides.b.fleets].map((id) => view.fleets?.[id]).find((f) => f?.spot);
  const [x, y] = met ? laneXY(chart, { at: met.at, ...met.spot }) : chart.zones[b.zoneId];
  return { id: b.id, x, y };
}) : []);

/**
 * The line a fleet sails: the rest of its stretch, then the places after it. For one only
 * planned, give its path (and `back` if it turns round first; `stop` if it ends at a point of a way, D-301).
 * @returns {[number, number][]}
 */
export function fleetLine(chart, fleet, time, plan = null) {
  const { move, spot } = fleet;
  const stop = plan ? plan.stop : move?.stop;
  let path = plan?.path ?? move?.path ?? [];
  let line = [], last = fleet.at;
  /** From a point of the way a → b: to its end, or to the stop if that is on it. */
  const along = (a, b, from) => {
    const end = path.length ? null : shareFrom(stop ?? null, a, b);
    return { line: partOf(chart.sail(a, b), from, end ?? 1), done: end !== null };
  };
  if (move?.leg) {
    const { from, to } = move.leg;
    const share = sailed(move.leg, time);
    const first = plan?.back ? along(to, from, 1 - share) : along(from, to, share);
    if (first.done) return first.line;
    line = first.line;
    last = plan?.back ? from : to;
  } else if (spot) {
    const back = path.length ? path[0] === fleet.at : (shareFrom(stop ?? null, fleet.at, spot.to) ?? 1) < spot.f;
    path = path.slice(1);
    const first = back ? along(spot.to, fleet.at, 1 - spot.f) : along(fleet.at, spot.to, spot.f);
    if (first.done) return first.line;
    line = first.line;
    last = back ? fleet.at : spot.to;
  }
  const add = (way) => { line = [...line, ...(line.length ? way.slice(1) : way)]; };
  for (const p of path) { add(chart.sail(last, p)); last = p; }
  if (stop) add(last === stop.at ? partOf(chart.sail(stop.at, stop.to), 0, stop.f) : partOf(chart.sail(stop.to, stop.at), 0, 1 - stop.f));
  return line;
}

/** A small ship under sail, centred on (0, 0): sail, hull and pennant, about 28 px wide. */
export const SAIL = "M-9 -13H9C11.500 -8 11.500 -3 9 2H-9C-6.500 -3 -6.500 -8 -9 -13Z";
export const HULL = "M-13 3.500H13.500C12.500 9.500 8.500 12 0 12C-8.500 12 -12.500 9.500 -13 3.500Z";
export const PENNANT = "M0 -20L9 -17.500L0 -15Z";
