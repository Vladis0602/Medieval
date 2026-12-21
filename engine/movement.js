// Movement rules (M5, GDD §5a, §9, D-093): travel time per link for an army's slowest unit,
// where an army may go, route finding by travel time, and the route preview (ETA, attrition).
// Every number comes from terrain.json (movement, seasons, climate, road) and units.json (speed).
// Mirrors tools/maplib.py speed_in, link_hours and attrition.

import { seasonAt, severity, scaledPenalty } from "./economy.js";
import { atWar } from "./diplomacy.js";
import { MINOR_PREFIX } from "./world.js";
import { MS_PER_HOUR } from "./time.js";

/**
 * Speed (km per game hour) of a unit class inside a province (maplib.speed_in). A Road removes
 * part of the terrain and season penalty, never a bonus.
 * @param {any} T          terrain.json
 * @param {{terrain: string, climate: string}} geo
 * @param {string} unitClass
 * @param {number} baseSpeed
 * @param {string} season
 * @param {number} [roadLevel]
 */
export function speedIn(T, geo, unitClass, baseSpeed, season, roadLevel = 0) {
  const mUnit = T.movement[unitClass][geo.terrain];
  const mSeason = scaledPenalty(T.seasons.movement[geo.terrain][season], severity(T, geo.climate, season));
  let m = mUnit * mSeason;
  if (roadLevel && m < 1) m = 1 - (1 - m) * (1 - T.construction.road.penaltyReductionPerLevel * roadLevel);
  return baseSpeed * m;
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
 */
export function linkHours(T, a, b, link, km, unitClass, baseSpeed, season, roadA = 0, roadB = 0) {
  const lm = T.seasons.linkMovement[link][season];
  return (km / 2) / (speedIn(T, a, unitClass, baseSpeed, season, roadA) * lm)
    + (km / 2) / (speedIn(T, b, unitClass, baseSpeed, season, roadB) * lm);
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

/**
 * Hours for an army to cross from `a` to `b` (a neighbour) in `season`: its slowest unit.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {{owner: string, units: Record<string, number>}} army
 * @param {string} a
 * @param {string} b
 * @param {string} season
 */
export function armyLinkHours(rules, world, state, army, a, b, season) {
  const n = world.provinces[a].neighbors.find((x) => x.id === b);
  if (!n) return Infinity;
  const ra = roadFor(state, a, army.owner);
  const rb = roadFor(state, b, army.owner);
  let worst = 0;
  for (const { cls, speed } of movers(rules.units, army.units)) {
    worst = Math.max(worst, linkHours(rules.terrain, world.provinces[a], world.provinces[b], n.link, n.km, cls, speed, season, ra, rb));
  }
  return worst;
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
  return owner === realmId || owner.startsWith(MINOR_PREFIX) || atWar(state, realmId, owner);
}

/**
 * Fastest route by travel time (Dijkstra), with each link timed in the season the army would
 * start it. Starts are {province, at}: one for a standing army, two for an army redirected
 * mid-link (back to where it came from, or on to where it was going). Every province after the
 * start must be enterable. Ties go to the lower province id, so routes are deterministic.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {{owner: string, units: Record<string, number>}} army
 * @param {{province: string, at: number}[]} starts  at = game ms when the army is there
 * @param {string} dest
 * @returns {{path: string[], arriveAt: number}|null}  path from the chosen start to dest
 */
export function findRoute(rules, world, state, army, starts, dest) {
  if (!world.provinces[dest] || !canEnter(state, army.owner, dest)) return null;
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
      if (done.has(n.id) || !canEnter(state, army.owner, n.id)) continue;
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
 * % HP per game hour an army's unit class loses to weather outside its own territory
 * (maplib.attrition); 0 at home. Over-supply attrition comes with supply (M6).
 * @param {any} T
 * @param {{terrain: string, climate: string}} geo
 * @param {string} season
 * @param {string} unitClass
 * @param {boolean} ownTerritory
 */
export function weatherAttrition(T, geo, season, unitClass, ownTerritory) {
  if (ownTerritory) return 0;
  let a = T.seasons.attrition[geo.terrain][season] * severity(T, geo.climate, season);
  if (season === "summer" && T.climate.summerHeatClasses.includes(unitClass)) a += T.climate.effects[geo.climate].summerHeat;
  return a;
}

/**
 * Route preview for an army (the ETA preview of GDD §21): each step's arrival time and the
 * weather attrition the army would suffer in each province it enters, at the season it gets
 * there. Unit-specific attrition multipliers (Druzhina) apply. Supply warnings come with M6.
 * @param {any} rules
 * @param {any} world
 * @param {any} state
 * @param {{owner: string, units: Record<string, number>}} army
 * @param {{province: string, at: number}[]} starts
 * @param {string} dest
 * @returns {{path: string[], arriveAt: number, steps: {province: string, arriveAt: number, season: string, attritionPctPerHour: number}[]}|null}
 */
export function previewRoute(rules, world, state, army, starts, dest) {
  const route = findRoute(rules, world, state, army, starts, dest);
  if (!route) return null;
  const startSeason = world.scenario.startSeason;
  const start = starts.find((s) => s.province === route.path[0]);
  let t = start.at;
  const steps = [];
  for (let i = 1; i < route.path.length; i++) {
    const [a, b] = [route.path[i - 1], route.path[i]];
    t += armyLinkHours(rules, world, state, army, a, b, seasonAt(rules.terrain, t, startSeason)) * MS_PER_HOUR;
    const season = seasonAt(rules.terrain, t, startSeason);
    const own = state.provinces[b].owner === army.owner;
    steps.push({ province: b, arriveAt: t, season, attritionPctPerHour: armyAttrition(rules, world.provinces[b], season, army.units, own) });
  }
  return { ...route, steps };
}

/** Worst weather attrition among an army's units in a province (unit multipliers included). */
function armyAttrition(rules, geo, season, armyUnits, own) {
  let worst = 0;
  for (const [uid, n] of Object.entries(armyUnits)) {
    const u = rules.units[uid];
    if (!u || n <= 0) continue;
    const mult = u.attritionMultiplier?.[geo.terrain] ?? 1;
    worst = Math.max(worst, weatherAttrition(rules.terrain, geo, season, u.terrainClass, own) * mult);
  }
  return worst;
}
