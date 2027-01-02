// Trade routes between allies (M10, GDD §18a, D-142, D-185): which way goods go from one realm's capital
// to another's, how long they take and how much is lost on the way. Pure reads; the orders,
// contracts and shipments are in engine/orders/trade.js. Also the fair rate the engine suggests, and
// the dues a trade lane pays its Ports. Numbers: economy.json `trade`, terrain.json seasons.sea and the
// effects of Trading Post and Port in buildings.json.
//
//   On land goods go from seat to seat (straits and passes included) through provinces of the two
//   realms and their allies. A province where an enemy stands in the city (besieged or occupied) is closed.
//   At sea they go from Port to Port through the map's sea zones (engine/sea.js).
//   Not through a Port that hostile ships close toward that zone (engine/blockades.js).
//   Independent coastal towns let them change between land and sea for a toll (D-186), as long as
//   nobody besieges the town: harbours, not roads, so goods can't cross independent land.
//   The route takes as few such harbours as it can, then the least time.

import { allied } from "./diplomacy.js";
import { baseProduction } from "./economy.js";
import { greatCircleKm } from "./morale.js";
import { seasonAt } from "./seasons.js";
import { seaWeather } from "./sea.js";
import { hasPort as portIn } from "./ships.js";
import { portClosed } from "./blockades.js";
import { isMinor, REBELS } from "./world.js";

/**
 * @typedef {object} TradeRoute
 * @property {string[]} path       province ids, capital to capital
 * @property {[string, string][]} sea  the legs of it that go by sea, Port to Port
 * @property {string[][]} lanes    for every sea leg the zones it crosses
 * @property {{zone: string, from: number, to: number}[]} sail  the hours after setting out when it is in which zone
 * @property {string[]} harbours   the independent harbours on it that take a toll
 * @property {number} km
 * @property {number} hours        game hours on the way
 * @property {number} loss         share of the goods lost on the way, tolls included, 0–1
 * @property {number} toll         the part of it that goes to independent harbours
 */

/**
 * What a unit of each tradable resource is worth in gold, by how scarce it is on this map (D-143):
 * the average province's gold output ÷ its output of the resource (tools/maplib.py fair_values).
 * It depends only on the land, so it never changes during a game. A resource the map doesn't
 * produce keeps its economy.json resourceValue.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @returns {Record<string, number>}
 */
export function fairValues(rules, world) {
  let byWorld = valuesOf.get(rules);
  if (!byWorld) valuesOf.set(rules, byWorld = new WeakMap());
  if (!byWorld.has(world)) byWorld.set(world, Object.freeze(scarcity(rules, world)));
  return byWorld.get(world);
}
/** Worked out once: neither the rules nor the land change. */
const valuesOf = new WeakMap();

function scarcity(rules, world) {
  const { resourceValue, trade } = rules.data.economy;
  const sum = Object.fromEntries(trade.resources.map((r) => [r, 0]));
  for (const pid of world.provinceIds) {
    const out = baseProduction(rules.terrain, world.provinces[pid]);
    for (const r of trade.resources) sum[r] += out[r];
  }
  return Object.fromEntries(trade.resources.map((r) => [r, sum.gold > 0 && sum[r] > 0 ? sum.gold / sum[r] : resourceValue[r]]));
}

const worth = (values, goods) => Object.entries(goods ?? {}).reduce((total, [r, n]) => total + n * values[r], 0);

/** How much of `resource` is a fair price for these goods. Both sides lose the same share on the way, so the loss doesn't count. */
export const fairPrice = (values, goods, resource) => worth(values, goods) / values[resource];

/**
 * How fair a deal is for the one who gives `give`: what he gets ÷ what he gives, in fair value.
 * 1 is fair, above 1 is good for him; null for a gift.
 * @param {Record<string, number>} values  fairValues
 * @param {{give?: Record<string, number>, get?: Record<string, number>}} deal
 */
export function dealFairness(values, { give, get }) {
  const [out, back] = [worth(values, give), worth(values, get)];
  return out > 0 && back > 0 ? back / out : null;
}

/** Can goods of `realm` and its allies pass this province now? */
export function openToTrade(state, realm, pid) {
  const p = state.provinces[pid];
  return (p.owner === realm || allied(state, realm, p.owner)) && !p.occupation;
}

/** An independent town on the coast that takes foreign goods through its harbour; `harboursShut`: a player's view, where he may not see the siege. */
const harbourOpen = (state, pid) => {
  const { owner, occupation } = state.provinces[pid];
  return isMinor(owner) && owner !== REBELS && !occupation && !state.harboursShut?.includes(pid);
};

/** The independent harbours a siege closes: merchants carry that news to every realm, though not who besieges them (D-346). */
export const harboursShut = (world, state) => Object.keys(world.seas.ofProvince).filter((pid) => state.provinces[pid].occupation && isMinor(state.provinces[pid].owner)).sort();

/** Level × an effect, over a province's buildings. */
function effectAt(rules, state, pid, effect, levels = (n) => n) {
  let sum = 0;
  for (const [id, n] of Object.entries(state.provinces[pid].buildings ?? {})) sum += (rules.buildings.buildings[id]?.effects?.[effect] ?? 0) * levels(n);
  return sum;
}

const hasPort = (rules, state, pid) => portIn(rules, state.provinces[pid]);

/*
 * The search runs over places: a province id; a sea zone id; and for an independent harbour two, as
 * goods may only pass from land to sea ("in:") or from sea to land ("out:").
 */
const IN = "in:", OUT = "out:";
const provinceOf = (place) => (place.startsWith(IN) ? place.slice(IN.length) : place.startsWith(OUT) ? place.slice(OUT.length) : place);

/** Every step goods can take: steps(place) lists {to, km, hours, wear, zone}. wear: km as they count for the loss. */
function network(rules, world, state, realm) {
  const T = rules.data.economy.trade;
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  const { zones, ofProvince } = world.seas;
  const open = new Set(world.provinceIds.filter((pid) => openToTrade(state, realm, pid)));
  const isHarbour = (pid) => ofProvince[pid] !== undefined && harbourOpen(state, pid);
  const isPort = (pid) => open.has(pid) && hasPort(rules, state, pid);
  const weather = Object.fromEntries(Object.values(zones).map((z) => [z.id, seaWeather(rules.terrain, z.waters, season)]));
  const byLand = (to, km) => ({ to, km, hours: km / T.caravanSpeedKmh, wear: km, zone: null });
  const bySea = (to, km, zone, other = zone) => {
    const [a, b] = [weather[zone], weather[other]];
    return { to, km, hours: (km / 2 / a.speed + km / 2 / b.speed) / T.seaSpeedKmh, wear: (km * (a.loss + b.loss)) / 2, zone };
  };
  const out = (a, b) => greatCircleKm(a, b) * T.seaRouteDistanceFactor;
  /** Where a ship can land from a zone, and how far it is from a point. */
  const landings = (z, from, except) => z.coasts.filter((q) => q !== except && !portClosed(state, q, z.id)).flatMap((q) => {
    const to = isPort(q) ? q : isHarbour(q) ? OUT + q : null;
    return to ? [bySea(to, out(from, world.provinces[q]), z.id)] : [];
  });
  const steps = (place) => {
    if (zones[place]) return [...zones[place].lanes.map((l) => bySea(l.id, l.km, place, l.id)), ...landings(zones[place], zones[place])];
    const pid = provinceOf(place);
    const here = world.provinces[pid];
    const land = place.startsWith(IN) ? [] : here.neighbors.flatMap((n) => {
      if (open.has(n.id)) return [byLand(n.id, n.km)];
      return !place.startsWith(OUT) && isHarbour(n.id) ? [byLand(IN + n.id, n.km)] : [];
    });
    if (place.startsWith(OUT) || (place === pid && !isPort(pid))) return land;
    return [...land, ...(ofProvince[pid] ?? []).filter((z) => !portClosed(state, pid, z)).flatMap((z) => [bySea(z, out(here, zones[z]), z), ...landings(zones[z], here, pid)])];
  };
  return { open, steps };
}

/** Fewer harbours that take a toll, then less time. */
const better = (a, b) => a.tolls - b.tolls || a.hours - b.hours;

/**
 * The best open route between two allied realms' capitals, or null. Ties go to the lower id.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a member's view: allies see each other's land
 * @param {string} from
 * @param {string} to
 * @returns {TradeRoute|null}
 */
export function tradeRoute(rules, world, state, from, to) {
  const start = state.realms[from]?.capital;
  const goal = state.realms[to]?.capital;
  if (!start || !goal || !allied(state, from, to)) return null;
  const { open, steps } = network(rules, world, state, from);
  if (!open.has(start) || !open.has(goal)) return null;
  const best = { [start]: { tolls: 0, hours: 0, prev: null, step: null } };
  const front = new Set([start]);
  while (front.size) {
    let cur = null;
    for (const place of front) {
      const d = cur === null ? -1 : better(best[place], best[cur]);
      if (d < 0 || (d === 0 && place < cur)) cur = place;
    }
    if (cur === goal) return describe(rules, state, best, goal);
    front.delete(cur);
    best[cur].done = true;
    for (const step of steps(cur)) {
      const next = { tolls: best[cur].tolls + (step.to !== provinceOf(step.to) ? 1 : 0), hours: best[cur].hours + step.hours, prev: cur, step };
      if (best[step.to]?.done || (best[step.to] && better(best[step.to], next) <= 0)) continue;
      best[step.to] = next;
      front.add(step.to);
    }
  }
  return null;
}

/** The goods are in a zone from one hour to another. */
function sailIn(sail, zone, from, to) {
  if (sail.at(-1)?.zone === zone) sail.at(-1).to = to;
  else sail.push({ zone, from, to });
}

/** The route the search found, put together from its goal back. */
function describe(rules, state, best, goal) {
  const T = rules.data.economy.trade;
  const steps = [];
  for (let place = goal; place !== null; place = best[place].prev) steps.unshift({ place, step: best[place].step });
  const route = { path: [steps[0].place], sea: [], lanes: [], sail: [], harbours: [], km: 0, hours: best[goal].hours, loss: 0, toll: 0 };
  let wear = 0;
  let saved = 0; // wear at sea that a better Port makes good
  let leg = null; // the sea leg under way: {from, zones, wear}
  for (const { place, step } of steps.slice(1)) {
    route.km += step.km;
    wear += step.wear;
    if (step.zone) {
      leg ??= { from: route.path.at(-1), zones: [], wear: 0 };
      leg.wear += step.wear;
      const [t0, t1] = [best[place].hours - step.hours, best[place].hours];
      if (place.startsWith("sea_") && place !== step.zone) { sailIn(route.sail, step.zone, t0, (t0 + t1) / 2); sailIn(route.sail, place, (t0 + t1) / 2, t1); }
      else sailIn(route.sail, step.zone, t0, t1);
      for (const z of [step.zone, ...(place.startsWith("sea_") ? [place] : [])]) if (leg.zones.at(-1) !== z) leg.zones.push(z);
    }
    if (place.startsWith("sea_")) continue;
    const pid = provinceOf(place);
    route.path.push(pid);
    if (pid !== place) route.harbours.push(pid);
    if (!step.zone) continue;
    route.sea.push([leg.from, pid]);
    route.lanes.push(leg.zones);
    saved += leg.wear * Math.min(1, Math.max(...[leg.from, pid].map((p) => effectAt(rules, state, p, "seaRouteLossReductionPct", (n) => Math.max(0, n - 1)))));
    leg = null;
  }
  const posts = route.path.reduce((sum, pid) => sum + effectAt(rules, state, pid, "routeLossReductionPct"), 0);
  const carriage = wear > 0 ? Math.min(T.carriageLossCap, (wear / 500) * T.carriageLossPer500Km) * (1 - saved / wear) * (1 - Math.min(T.tradingPostMaxReduction, posts)) : 0;
  const left = (1 - carriage) * (1 - T.harbourToll) ** route.harbours.length;
  route.loss = 1 - left;
  route.toll = route.harbours.length ? 1 - carriage - left : 0;
  return route;
}

/**
 * What closes the way between two allies for now: the towns under siege and the Ports closed by ships on the
 * route they would have without. Empty when there is a route, or none even then.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a member's view
 * @param {string} from
 * @param {string} to
 * @returns {{sieges: string[], ports: string[]}}
 */
export function routeHindrance(rules, world, state, from, to) {
  const none = { sieges: [], ports: [] };
  if (!allied(state, from, to) || tradeRoute(rules, world, state, from, to)) return none;
  const provinces = Object.fromEntries(Object.entries(state.provinces).map(([pid, p]) => [pid, p.occupation ? { ...p, occupation: null } : p]));
  const route = tradeRoute(rules, world, { ...state, provinces, blockades: {}, harboursShut: [] }, from, to);
  if (!route) return none;
  const ends = route.sea.flatMap(([a, b], i) => [[a, route.lanes[i][0]], [b, route.lanes[i].at(-1)]]);
  return {
    sieges: route.path.filter((pid) => state.provinces[pid].occupation || state.harboursShut?.includes(pid)),
    ports: [...new Set(ends.filter(([pid, zone]) => portClosed(state, pid, zone)).map(([pid]) => pid))],
  };
}

/** The same in words, or "": "Navarre is under siege". @param {import("./world.js").World} world @param {{sieges: string[], ports: string[]}} hindrance */
export function hindranceText(world, { sieges, ports }) {
  const say = (pids, one, many) => {
    const names = pids.map((pid) => world.provinces[pid].name);
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} ${many}` : names.length ? `${names[0]} ${one}` : "";
  };
  return [say(sieges, "is under siege", "are under siege"), say(ports, "has its Port closed by ships", "have their Ports closed by ships")].filter(Boolean).join("; ");
}

/** Is a route found earlier still open? It may no longer be the best. */
export function routeOpen(rules, state, realm, route) {
  if (!route.lanes) return false; // from a save older than the sea lanes
  const harbour = (pid) => route.harbours.includes(pid);
  return route.path.every((pid) => (harbour(pid) ? harbourOpen(state, pid) : openToTrade(state, realm, pid)))
    && route.sea.flat().every((pid) => harbour(pid) || hasPort(rules, state, pid))
    && route.sea.every(([a, b], i) => !portClosed(state, a, route.lanes[i][0]) && !portClosed(state, b, route.lanes[i].at(-1)));
}

/**
 * The trade lanes that pay dues in a province's Port: the allies its owner has contracts with that go
 * through it now and are worth enough (D-187).
 * @returns {string[]}  their realm ids
 */
export function lanesAt(rules, world, state, pid) {
  const { owner } = state.provinces[pid];
  const value = {};
  for (const t of Object.values(state.trades ?? {})) {
    if ((t.from !== owner && t.to !== owner) || t.suspended !== null || !t.route?.sea.flat().includes(pid)) continue;
    const other = t.from === owner ? t.to : t.from;
    const values = fairValues(rules, world);
    value[other] = (value[other] ?? 0) + worth(values, t.give) + worth(values, t.get);
  }
  return Object.keys(value).filter((r) => value[r] >= rules.data.economy.trade.laneMinValuePerHour).sort();
}

/** Gold per game hour that trade lanes bring a province's Port. */
export function harbourDues(rules, world, state, pid) {
  const perLane = effectAt(rules, state, pid, "goldPerLane");
  return perLane && !state.provinces[pid].occupation ? perLane * lanesAt(rules, world, state, pid).length : 0;
}
