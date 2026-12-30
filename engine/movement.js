// Movement rules (M5, GDD §5a, §9, D-093): travel time per link for an army's slowest unit,
// where an army may go, route finding by travel time, and the route preview (ETA, attrition).
// Every number comes from terrain.json (movement, seasons, climate, road) and units.json (speed).
// Mirrors tools/maplib.py speed_in and link_hours.

import { greatWorkEffect } from "./greatWorks.js";
import { severity, scaledPenalty } from "./economy.js";
import { seasonAt } from "./seasons.js";
import { armyEffects } from "./characters.js";
import { armyLosses, armyProvince } from "./supply.js";
import { allied, atWar } from "./diplomacy.js";
import { straitClosed } from "./blockades.js";
import { isMinor } from "./world.js";
import { MS_PER_HOUR } from "./time.js";
import { paceOf } from "./pace.js";
import { forcedLand, forcedLoss } from "./forced.js";
import { packSpeed } from "./pack.js";
import { isSea, roadBetween } from "./coasts.js";
import { ROAD_EPS, legFraction, pointSide } from "./roads.js";

/**
 * Speed (km per game hour) of a unit class inside a province (maplib.speed_in). A Road removes
 * part of the terrain and season penalty, never a bonus.
 * @param {any} T          terrain.json
 * @param {{terrain: string, climate: string}} geo
 * @param {string} unitClass
 * @param {number} baseSpeed
 * @param {string} season
 * @param {number} [roadLevel]
 * @param {number} [winterShare]  how much of winter's penalty is felt (1 = all, Winter Campaigner less)
 * @param {number} [land]  multiplier for whose land it is and how the army marches (landSpeed)
 */
export function speedIn(T, geo, unitClass, baseSpeed, season, roadLevel = 0, winterShare = 1, land = 1) {
  const mUnit = T.movement[unitClass][geo.terrain];
  const mSeason = eased(scaledPenalty(T.seasons.movement[geo.terrain][season], severity(T, geo.climate, season)), season, winterShare);
  let m = mUnit * mSeason;
  if (roadLevel && m < 1) m = 1 - (1 - m) * (1 - T.construction.road.penaltyReductionPerLevel * roadLevel);
  return baseSpeed * m * land;
}

/**
 * Hours for one unit class to cross a link: half its km in each province (maplib.link_hours).
 * @param {any} T
 * @param {{terrain: string, climate: string}} a
 * @param {{terrain: string, climate: string}} b
 * @param {string} link   land, pass or strait
 * @param {number} km
 * @param {string} unitClass
 * @param {number} baseSpeed
 * @param {string} season
 * @param {number} [roadA]
 * @param {number} [roadB]
 * @param {number} [winterShare]
 * @param {number} [landA]
 * @param {number} [landB]
 */
export function linkHours(T, a, b, link, km, unitClass, baseSpeed, season, roadA = 0, roadB = 0, winterShare = 1, landA = 1, landB = 1) {
  const lm = eased(T.seasons.linkMovement[link][season], season, winterShare);
  return (km / 2) / (speedIn(T, a, unitClass, baseSpeed, season, roadA, winterShare, landA) * lm)
    + (km / 2) / (speedIn(T, b, unitClass, baseSpeed, season, roadB, winterShare, landB) * lm);
}

/** A winter multiplier below 1 with only a share of its penalty left. */
function eased(m, season, winterShare) {
  return season === "winter" && m < 1 && winterShare !== 1 ? 1 - (1 - m) * winterShare : m;
}

/**
 * The distinct (class, speed) pairs of an army's units: the army moves at its slowest per link.
 * @param {Record<string, any>} units  rules.units
 * @param {Record<string, number>} armyUnits
 */
export function movers(units, armyUnits) {
  const seen = new Map();
  for (const [uid, n] of Object.entries(armyUnits)) {
    const u = units[uid];
    if (!u || n <= 0) continue;
    seen.set(`${u.terrainClass}|${u.speed}`, { cls: u.terrainClass, speed: u.speed });
  }
  return [...seen.values()];
}

/** Road level that helps `realmId` in a province: roads work for their owner only. */
function roadFor(state, pid, realmId) {
  const p = state.provinces[pid];
  return p && p.owner === realmId ? p.buildings.road ?? 0 : 0;
}

/** Is a province the land of a realm this one is at war with? Armies march slower there (D-174). */
export function enemyLand(state, realmId, pid) {
  const owner = state.provinces[pid]?.owner;
  return Boolean(owner) && owner !== realmId && atWar(state, realmId, owner);
}

/** Multiplier on an army's speed in a province: slower in an enemy's, faster at home on a forced march or with a Great Bridge (D-310). */
function landSpeed(rules, world, state, army, pid) {
  if (enemyLand(state, army.owner, pid)) return rules.terrain.movement.enemyLand;
  const home = state.provinces[pid]?.owner === army.owner ? 1 + greatWorkEffect(rules, world, state, army.owner, "marchHomePct") : 1;
  return forcedLand(state, army, pid) ? rules.terrain.forcedMarch.speed * home : home;
}

/**
 * Hours for an army to cross from `a` to `b` (a neighbour) in `season`: its slowest unit. A coast road
 * counts as twice its way over land: an army walks only its first half (engine/coasts.js).
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {{owner: string, units: Record<string, number>}} army
 * @param {string} a
 * @param {string} b
 * @param {string} season
 */
export function armyLinkHours(rules, world, state, army, a, b, season) {
  const n = roadBetween(world, a, b);
  if (!n) return Infinity;
  if (n.coast) [a, b] = isSea(world, a) ? [b, b] : [a, a]; // all its land is the town's
  const ra = roadFor(state, a, army.owner);
  const rb = roadFor(state, b, army.owner);
  const [la, lb] = [landSpeed(rules, world, state, army, a), landSpeed(rules, world, state, army, b)];
  const winterShare = 1 + (armyEffects(rules, state, army).winterPenaltyPct ?? 0);
  let worst = 0;
  for (const { cls, speed } of movers(rules.units, army.units)) {
    worst = Math.max(worst, linkHours(rules.terrain, world.provinces[a], world.provinces[b], n.link, n.km, cls, speed, season, ra, rb, winterShare, la, lb));
  }
  worst /= paceOf(rules, state).marchSpeed * packSpeed(rules, army);
  // Raiders march slower, laden with loot (D-099).
  return army.raiding ? worst / (1 - rules.buildings.raiding.raiderSlowedPct) : worst;
}

/**
 * May `realmId`'s armies enter a province? Its own, those of realms it is at war with, and
 * independent minors' (D-093; allies' come with alliances in M10).
 * @param {any} state
 * @param {string} realmId
 * @param {string} pid
 */
export function canEnter(state, realmId, pid) {
  const owner = state.provinces[pid]?.owner;
  if (!owner) return false;
  return owner === realmId || isMinor(owner) || atWar(state, realmId, owner) || allied(state, realmId, owner);
}

/** May `realmId`'s armies go from one city to the next: into that land, and over that strait (D-197)? */
const passable = (rules, world, state, realmId, a, b) => canEnter(state, realmId, b) && !straitClosed(rules, world, state, realmId, a, b);

/**
 * Is an army where it may not be, e.g. in a former enemy's land after peace (D-139), or on its way
 * home from there? It can't stay: it may only leave, or go home. It may cross the land it is in, and a
 * third realm's only if there is no other way (D-273).
 */
export function homeward(state, army) {
  return Boolean(army.move?.passage) || !canEnter(state, army.owner, armyProvince(army, state.time));
}

/** Would a march to `dest` be such a way home? */
export const goesHome = (state, army, dest) => state.provinces[dest]?.owner === army.owner && homeward(state, army);

/**
 * Fastest route by travel time (Dijkstra), with each link timed in the season the army would
 * start it. Starts are {province, at}: one for a standing army, two for an army redirected
 * mid-link (back to where it came from, or on to where it was going). Every province after the
 * start must be enterable and no strait on the way closed. A way home out of closed land may go on
 * through that realm's land, and through any other land only if nothing else leads home (`trespass`).
 * To a place that is not hostile itself it goes through hostile land only if there is no other way (`hostile`, D-275).
 * Ties go to the lower province id, so routes are deterministic.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {{owner: string, units: Record<string, number>}} army
 * @param {{province: string, at: number}[]} starts  at = game ms when the army is there
 * @param {string} dest
 * @returns {{path: string[], arriveAt: number, trespass?: true, hostile?: true}|null}  path from the chosen start to dest
 */
export function findRoute(rules, world, state, army, starts, dest) {
  if (!world.provinces[dest] || !canEnter(state, army.owner, dest)) return null;
  const legal = (a, b) => passable(rules, world, state, army.owner, a, b);
  if (!goesHome(state, army, dest)) {
    const hostile = (pid) => enemyLand(state, army.owner, pid);
    if (!hostile(dest)) {
      const calm = starts.length > 1 ? starts.filter((s) => s.province === army.location || !hostile(s.province)) : starts;
      const around = search(rules, world, state, army, calm, dest, (a, b) => !hostile(b) && legal(a, b));
      if (around) return around;
    }
    const out = search(rules, world, state, army, starts, dest, legal);
    return out && !hostile(dest) && !hostile(armyProvince(army, state.time)) && out.path.slice(1).some(hostile) ? { ...out, hostile: true } : out;
  }
  const host = state.provinces[armyProvince(army, state.time)]?.owner;
  const out = search(rules, world, state, army, starts, dest, (a, b) => state.provinces[b].owner === host || legal(a, b));
  if (out) return out;
  const any = search(rules, world, state, army, starts, dest, () => true);
  return any && { ...any, trespass: true };
}

/** The search of findRoute; `open(a, b)`: may the army go from a on to b? */
function search(rules, world, state, army, starts, dest, may) {
  const startSeason = world.scenario.startSeason;
  const best = new Map();
  const prev = new Map();
  const open = [];
  for (const s of starts) {
    if (!best.has(s.province) || s.at < best.get(s.province)) {
      best.set(s.province, s.at);
      prev.set(s.province, null);
      open.push(s.province);
    }
  }
  const done = new Set();
  while (open.length) {
    open.sort((x, y) => best.get(x) - best.get(y) || (x < y ? -1 : 1));
    const cur = open.shift();
    if (done.has(cur)) continue;
    done.add(cur);
    if (cur === dest) break;
    const t = best.get(cur);
    const season = seasonAt(rules.terrain, t, startSeason);
    for (const n of world.provinces[cur].neighbors) {
      if (done.has(n.id) || !may(cur, n.id)) continue;
      const at = t + armyLinkHours(rules, world, state, army, cur, n.id, season) * MS_PER_HOUR;
      if (!best.has(n.id) || at < best.get(n.id)) {
        best.set(n.id, at);
        prev.set(n.id, cur);
        open.push(n.id);
      }
    }
  }
  if (!done.has(dest)) return null;
  const path = [];
  for (let p = dest; p !== null; p = prev.get(p)) path.unshift(p);
  return { path, arriveAt: best.get(dest) };
}

/**
 * Where an army can start a new route from at `time`, with the time it would get there: its
 * province if it stands in a city; both ends of its road if it is moving (turn back or go on) or
 * halted on a road (D-097). Ends it may no longer enter are left out, except where it stands.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {any} army
 * @param {number} time
 * @returns {{province: string, at: number}[]}
 */
export function armyStarts(rules, world, state, army, time) {
  const home = homeward(state, army);
  if (army.road) {
    const { a, b, f } = army.road;
    const ms = roadMs(rules, world, state, army, a, b, time);
    return [{ province: a, at: time + f * ms }, { province: b, at: time + (1 - f) * ms }]
      .filter((s) => !isSea(world, s.province) && (home || canEnter(state, army.owner, s.province)));
  }
  if (!army.move) return [{ province: army.location, at: time }];
  const { leg } = army.move;
  const f = legFraction(leg, time);
  const msPerFrac = (leg.endAt - leg.startAt) / Math.abs(leg.toFrac - leg.fromFrac || 1);
  return [{ province: leg.a, at: time + f * msPerFrac }, { province: leg.b, at: time + (1 - f) * msPerFrac }]
    .filter((s) => !isSea(world, s.province)).filter((s) => home || s.province === army.location || canEnter(state, army.owner, s.province));
}

/**
 * The way to an army's nearest own province by marching time, except `skip`, or null. One it can reach without
 * crossing closed land comes first, then one where no enemy army stands (D-273).
 * @returns {{path: string[], arriveAt: number, startAt: number, dest: string}|null}
 */
export function nearestHome(rules, world, state, army, starts, skip = null) {
  const beset = new Set(Object.values(state.armies).filter((a) => a.role === "field" && !a.move && !a.road && !isMinor(a.owner) && atWar(state, army.owner, a.owner)).map((a) => a.location));
  const better = (x, y) => Boolean(x.trespass) - Boolean(y.trespass) || beset.has(x.dest) - beset.has(y.dest) || x.arriveAt - y.arriveAt || (x.dest < y.dest ? -1 : 1);
  let best = null;
  for (const [dest, p] of Object.entries(state.provinces)) {
    if (p.owner !== army.owner || dest === skip) continue;
    const found = findRoute(rules, world, state, army, starts, dest);
    const r = found && { ...found, dest };
    if (r && (!best || better(r, best) < 0)) best = r;
  }
  return best && { ...best, startAt: starts.find((s) => s.province === best.path[0]).at };
}

/** Game ms for an army to walk the whole road a → b, in the season at `time`. */
function roadMs(rules, world, state, army, a, b, time) {
  return armyLinkHours(rules, world, state, army, a, b, seasonAt(rules.terrain, time, world.scenario.startSeason)) * MS_PER_HOUR;
}

/**
 * The army's road and its share of the way from `p` toward `q`, if it is on that road now
 * (halted or moving), with the ms one share of the road takes it.
 */
function onRoad(rules, world, state, army, p, q, time) {
  if (army.road) {
    const { a, b, f } = army.road;
    if (!((a === p && b === q) || (a === q && b === p))) return null;
    return { f: a === p ? f : 1 - f, msPerFrac: roadMs(rules, world, state, army, p, q, time) };
  }
  const leg = army.move?.leg;
  if (!leg || !((leg.a === p && leg.b === q) || (leg.a === q && leg.b === p))) return null;
  const f = legFraction(leg, time);
  return { f: leg.a === p ? f : 1 - f, msPerFrac: (leg.endAt - leg.startAt) / Math.abs(leg.toFrac - leg.fromFrac || 1) };
}

/**
 * A march target: a province's city, or a point on the road from `province` toward its
 * neighbour `toward`, `frac` of the way (D-097). `via`: the stops to go through first, in this order: cities, or points
 * of roads to go along (D-275, D-299).
 * @typedef {{province: string, toward?: string, frac?: number, via?: import("./stops.js").Stop[]}} MoveTarget
 */

/**
 * The fastest way for an army to reach a target from where it is now. For a road point: straight
 * along the road if the army is already on it, or through either city at its ends.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {any} army
 * @param {number} time
 * @param {MoveTarget} target
 * @returns {{path: string[], arriveAt: number, startAt: number, point: {a: string, b: string, f: number}|null, direct: boolean}|null}
 *   path: the cities to pass, from the start the route leaves from (empty when direct);
 *   point: the last stretch from the last city onto the road (null for a city target)
 */
export function planMove(rules, world, state, army, time, target) {
  const starts = armyStarts(rules, world, state, army, time);
  if (!target.via?.length) return planFrom(rules, world, state, army, time, target, starts);
  /** @type {any} */
  let way = { path: [] };
  let from = starts;
  for (const stop of target.via) {
    const r = typeof stop === "string" ? findRoute(rules, world, state, army, from, stop) : alongRoad(rules, world, state, army, from, stop, from === starts ? time : null);
    if (!r) return null;
    way = joinWays(way, r);
    from = [{ province: r.path.at(-1), at: r.arriveAt }];
  }
  const last = planFrom(rules, world, state, { ...army, move: null, road: null, location: from[0].province }, time, target, from);
  return last && { ...last, ...joinWays(way, last), startAt: starts.find((s) => s.province === way.path[0]).at };
}

/**
 * The fastest way from these starts along a whole road, whichever end comes first (D-299). An army that is on that
 * road already (`now`: the time, for its first stop) goes on past the point.
 */
function alongRoad(rules, world, state, army, starts, { a, b, f }, now) {
  const options = [];
  const cur = now === null ? null : onRoad(rules, world, state, army, a, b, now);
  const ahead = cur && starts.find((s) => s.province === (f >= cur.f ? b : a));
  if (ahead) options.push({ path: [ahead.province], arriveAt: ahead.at });
  for (const [end, other] of [[a, b], [b, a]]) {
    if (!roadBetween(world, end, other) || isSea(world, other) || !canEnter(state, army.owner, other) || straitClosed(rules, world, state, army.owner, end, other)) continue;
    const r = findRoute(rules, world, state, army, starts, end);
    if (r) options.push({ ...r, path: [...r.path, other], arriveAt: r.arriveAt + roadMs(rules, world, state, army, end, other, r.arriveAt) });
  }
  const calm = options.filter((o) => !o.hostile);
  return (calm.length ? calm : options).reduce((best, o) => (!best || o.arriveAt < best.arriveAt ? o : best), null);
}

/** One way after another: the second starts where the first ends. */
const joinWays = (a, b) => ({ path: a.path.length ? [...a.path, ...b.path.slice(1)] : b.path, arriveAt: b.arriveAt, ...((a.hostile || b.hostile) && { hostile: true }) });

/** planMove from these starts, straight to the target. */
function planFrom(rules, world, state, army, time, target, starts) {
  const startAt = (path) => starts.find((s) => s.province === path[0]).at;
  if (target.toward === undefined) {
    const r = findRoute(rules, world, state, army, starts, target.province);
    return r && { ...r, startAt: startAt(r.path), point: null, direct: false };
  }
  const { province: p, toward: q, frac: f } = target;
  if (!world.provinces[p] || !roadBetween(world, p, q)) return null;
  if (!canEnter(state, army.owner, pointSide({ a: p, b: q, f }))) return null;
  const options = [];
  const cur = onRoad(rules, world, state, army, p, q, time);
  if (cur) options.push({ path: [], arriveAt: time + Math.abs(f - cur.f) * cur.msPerFrac, startAt: time, point: null, direct: true });
  for (const [end, other, share] of [[p, q, f], [q, p, 1 - f]]) {
    const r = findRoute(rules, world, state, army, starts, end); // null from the sea
    if (!r || straitClosed(rules, world, state, army.owner, end, other)) continue;
    const arriveAt = r.arriveAt + share * roadMs(rules, world, state, army, end, other, r.arriveAt);
    options.push({ path: r.path, arriveAt, startAt: startAt(r.path), point: { a: end, b: other, f: share }, direct: false, ...(r.hostile && { hostile: true }) });
  }
  let best = null;
  const calm = options.filter((o) => !o.hostile);
  for (const o of calm.length ? calm : options) if (!best || o.arriveAt < best.arriveAt) best = o;
  return best;
}

/** How often a departure is worked out again: the marching time depends on the season it falls in. */
const DEPARTURE_TRIES = 4;

/**
 * When an army must leave to reach a target at `arriveAt` (D-171), counted from where it is now, standing.
 * Where the season turns in between there may be no exact answer: then it is rather early than late.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {any} army
 * @param {number} time
 * @param {MoveTarget} target
 * @param {number} arriveAt
 * @returns {{leaveAt: number, plan: NonNullable<ReturnType<typeof planMove>>}|null}  leaveAt is `time` when
 *   it can't be there earlier than that, or may not wait where it is; null without a route
 */
export function planDeparture(rules, world, state, army, time, target, arriveAt) {
  const now = planMove(rules, world, state, army, time, target);
  if (!now) return null;
  const atOnce = { leaveAt: time, plan: now };
  if (now.arriveAt >= arriveAt || !canEnter(state, army.owner, armyProvince(army, time))) return atOnce;
  const standing = army.move ? { ...army, move: null, ...standingAt(army, time) } : army;
  let best = null;
  let leaveAt = Math.floor(time + arriveAt - now.arriveAt);
  for (let i = 0; i < DEPARTURE_TRIES && leaveAt > time; i++) {
    const plan = planMove(rules, world, state, standing, leaveAt, target);
    if (!plan) return atOnce;
    if (plan.arriveAt <= arriveAt && (!best || leaveAt > best.leaveAt)) best = { leaveAt, plan };
    const next = Math.floor(leaveAt + arriveAt - plan.arriveAt);
    if (next === leaveAt) break;
    leaveAt = next;
  }
  return best ?? atOnce;
}

/** Where a marching army would stand if it halted now: `road` between two cities, else null, and its province. */
export function standingAt(army, time) {
  const { leg } = army.move;
  const f = legFraction(leg, time);
  if (nearCity(f)) return { road: null, location: f <= ROAD_EPS ? leg.a : leg.b };
  const road = { a: leg.a, b: leg.b, f };
  return { road, location: pointSide(road) };
}

/**
 * Route preview for any target, a city or a road point (the ETA preview of GDD §21): the plan, and for each
 * city entered on the way its arrival time, the season then and the strength the army would lose there per
 * hour, to weather and to going over the supply limit with its realm's armies there now (engine/supply.js).
 * @returns {(ReturnType<typeof planMove> & {steps: {province: string, arriveAt: number, season: string, losses: ReturnType<typeof armyLosses>}[]})|null}
 */
export function previewMove(rules, world, state, army, time, target) {
  const plan = planMove(rules, world, state, army, time, target);
  if (!plan) return null;
  const startSeason = world.scenario.startSeason;
  let t = plan.startAt;
  const steps = [];
  for (let i = 1; i < plan.path.length; i++) {
    const [a, b] = [plan.path[i - 1], plan.path[i]];
    t += armyLinkHours(rules, world, state, army, a, b, seasonAt(rules.terrain, t, startSeason)) * MS_PER_HOUR;
    steps.push(marchStep(rules, world, state, army, b, t));
  }
  return { ...plan, steps };
}

/**
 * What a forced march along a plan costs, in % of the army's strength (D-177): the hours in land where
 * it can hurry × the loss there, taken hour by hour from what is left. Half of every road lies in each province, as in linkHours.
 */
export function forcedCost(rules, world, state, army, time, plan) {
  if (!army.forced) return 0;
  const pctIn = (a, b, ms) => (ms / MS_PER_HOUR) * (forcedLoss(rules, state, army, a) + forcedLoss(rules, state, army, b)) / 2;
  const here = armyProvince(army, time);
  const { path, point } = plan;
  const worn = (sum) => 100 * (1 - Math.exp(-sum / 100));
  if (plan.direct) return worn(pctIn(here, here, plan.arriveAt - time));
  let pct = pctIn(here, here, plan.startAt - time);
  let t = plan.startAt;
  for (let i = 1; i < path.length; i++) {
    const ms = roadMs(rules, world, state, army, path[i - 1], path[i], t);
    pct += pctIn(path[i - 1], path[i], ms);
    t += ms;
  }
  if (point) pct += pctIn(point.a, pointSide(point), plan.arriveAt - t);
  return worn(pct);
}

/** Is a road point too close to a city to be a road position? */
function nearCity(f) {
  return f <= ROAD_EPS || f >= 1 - ROAD_EPS;
}

/** One province entered on a march: when, in which season, and what the army would lose there. */
function marchStep(rules, world, state, army, province, arriveAt) {
  const season = seasonAt(rules.terrain, arriveAt, world.scenario.startSeason);
  return { province, arriveAt, season, losses: armyLosses(rules, world, state, { ...army, move: null }, province, season) };
}
