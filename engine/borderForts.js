// Border forts (GDD §7, D-208): small forts on the road to a neighbouring province, just inside the border.
// `province.borderForts = {neighbour or sea zone id: {level, f}}`, f: the share of the road from the province's own city.
//
//   A fort has no garrison. It works only while it is MANNED: a field army of the province's owner, or of its
//   ally, stands at its point on the road (an army halted on a road, D-097). Then
//     - its defenders take less damage (levels[].defenderBonus) from whoever attacks them there,
//     - the attackers need levels[].stormHours before the fighting begins: time for help to come,
//     - as long as it holds, enemies in front of it are not in the province yet (heldAtFort): it goes on
//       building and raising levies,
//     - it is a lookout: the army in it sees further than its soldiers do elsewhere (engine/vision.js, D-334).
//   Taken by storm, it loses a level (engine/orders/battles.js). Empty, it does nothing at all. A beaten army
//   on its way home stops at the first fort of its own on the last road (retreat, engine/orders/battles.js).
// One on a coast road (engine/coasts.js, D-222) guards the shore towards a sea zone. Enemies who land there from
// that sea are met in front of it, and it sees the seas next to that one as well (engine/fleets.js seaSight).
// Built through the province's construction queue (Build with building BORDER_FORT_ID and `toward`), no slot.
// Numbers: buildings.json `borderForts`. Pure reads.

import { coastRoads } from "./coasts.js";
import { allied } from "./diplomacy.js";
import { ROAD_EPS, canonPoint, legFraction, samePoint } from "./roads.js";
import { paceOf } from "./pace.js";
import { roundHalfEven } from "./buildings.js";

/** Building id used by Build and in the construction queue. */
export const BORDER_FORT_ID = "borderFort";

/** @param {any} buildingsData @param {number} level  null for 0 or out of range */
export const borderFortDef = (buildingsData, level) => buildingsData.borderForts.levels[level - 1] ?? null;

/** The neighbours a province can have a border fort towards: those by land or over a pass. */
export const fortBorders = (geo, buildingsData) => geo.neighbors.filter((n) => buildingsData.borderForts.links.includes(n.link)).map((n) => n.id);

/** The sea zones a province can have a coastal fort towards. */
export const fortCoasts = (geo, buildingsData) => (buildingsData.borderForts.links.includes("coast") ? coastRoads(geo) : []);

/** Everything a province can have a fort towards: neighbours, then seas. */
export const fortSites = (geo, buildingsData) => [...fortBorders(geo, buildingsData), ...fortCoasts(geo, buildingsData)];

/** Cost of a level: the listed cost × the terrain's construction multiplier, as for forts. */
export function borderFortCost(buildingsData, terrain, level, geo) {
  return Object.fromEntries(Object.entries(borderFortDef(buildingsData, level).cost).map(([r, v]) => [r, roundHalfEven(v * terrain.construction[geo.terrain])]));
}

/** Build time of a level outside winter, in game hours. */
export const borderFortHours = (buildingsData, terrain, level, geo) => borderFortDef(buildingsData, level).buildHours * terrain.construction[geo.terrain];

/** Upkeep per hour of a province's border forts. */
export function borderFortUpkeep(buildingsData, prov) {
  const out = {};
  for (const { level } of Object.values(prov.borderForts ?? {})) for (const [r, v] of Object.entries(borderFortDef(buildingsData, level).upkeep)) out[r] = (out[r] ?? 0) + v;
  return out;
}

/** The road point where a province's fort towards a neighbour stands, or null. */
export function fortPoint(state, pid, to) {
  const fort = state.provinces[pid]?.borderForts?.[to];
  return fort ? { a: pid, b: to, f: fort.f } : null;
}

/**
 * The border fort at a road point, or null.
 * @param {any} state
 * @param {{a: string, b: string, f: number}|null|undefined} point
 * @returns {{provinceId: string, to: string, level: number}|null}
 */
export function fortAt(state, point) {
  if (!point) return null;
  for (const [pid, to, f] of [[point.a, point.b, point.f], [point.b, point.a, 1 - point.f]]) {
    const fort = state.provinces[pid]?.borderForts?.[to];
    if (fort && Math.abs(fort.f - f) < ROAD_EPS) return { provinceId: pid, to, level: fort.level };
  }
  return null;
}

/** Can this realm's armies man a province's border forts: its own, or an ally's? */
export function canMan(state, realmId, pid) {
  const { owner } = state.provinces[pid];
  return owner === realmId || allied(state, owner, realmId);
}

/** The field armies manning a province's fort towards a neighbour. */
export function mannedBy(state, pid, to) {
  const point = fortPoint(state, pid, to);
  if (!point) return [];
  return Object.values(state.armies).filter((a) => a.role === "field" && !a.move && a.road && samePoint(a.road, point) && canMan(state, a.owner, pid));
}

/** Is an army on the road into a province held up by a manned fort there: in front of it, or storming it? */
export function heldAtFort(state, army, pid) {
  const forts = state.provinces[pid]?.borderForts;
  const on = army.road ?? army.move?.leg;
  if (!forts || !on || (on.a !== pid && on.b !== pid)) return false;
  const to = on.a === pid ? on.b : on.a;
  if (!forts[to]) return false;
  const f = army.road ? army.road.f : legFraction(army.move.leg, state.time);
  return (on.a === pid ? f : 1 - f) >= forts[to].f - ROAD_EPS && mannedBy(state, pid, to).length > 0;
}

/** Game hours the attackers of a fort need before they can storm it, at the match's pace. */
export const stormHours = (rules, state, level) => borderFortDef(rules.buildings, level).stormHours / paceOf(rules, state).marchSpeed;

/** The fort that helps the defending realm in a battle at a road point, or null. */
export function defendedFort(state, road, defender) {
  const fort = fortAt(state, road);
  return fort && canMan(state, defender, fort.provinceId) ? fort : null;
}

/**
 * Hostile manned forts on a march, in the order it comes to them. Only armies the state shows count.
 * @param {any} state
 * @param {any} army
 * @param {string[]} path  the cities of the plan (engine/movement.js planMove), its starting point first
 * @param {{a: string, b: string, f: number}|null} [point]  where it halts on a road, if it does
 * @param {(a: string, b: string) => boolean} hostileTo
 * @returns {{provinceId: string, to: string, level: number, point: {a: string, b: string, f: number}}[]}
 */
export function fortsOnWay(state, army, path, point, hostileTo) {
  /** Stretches: [from, to, share it starts at, share it ends before]. @type {[string, string, number, number][]} */
  const legs = [];
  const on = army.road ?? army.move?.leg;
  if (on && path.length && (path[0] === on.a || path[0] === on.b)) {
    const f = army.road ? army.road.f : legFraction(army.move.leg, state.time);
    legs.push(path[0] === on.b ? [on.a, on.b, f, 1] : [on.b, on.a, 1 - f, 1]);
  }
  for (let i = 1; i < path.length; i++) legs.push([path[i - 1], path[i], 0, 1]);
  if (point) {
    const last = path.at(-1);
    if (last === point.a) legs.push([point.a, point.b, 0, point.f]);
    else if (last === point.b) legs.push([point.b, point.a, 0, 1 - point.f]);
  }
  const out = [];
  for (const [a, b, f0, f1] of legs) {
    for (const [pid, to] of [[a, b], [b, a]]) {
      const at = fortPoint(state, pid, to);
      if (!at) continue;
      const f = pid === a ? at.f : 1 - at.f;
      if (f <= f0 + ROAD_EPS || f >= f1 - ROAD_EPS || !mannedBy(state, pid, to).some((x) => hostileTo(army.owner, x.owner))) continue;
      out.push({ provinceId: pid, to, level: state.provinces[pid].borderForts[to].level, point: canonPoint(at) });
    }
  }
  return out;
}

/**
 * Where a beaten army on its way home stops: the fort of its own realm on the road into the last province,
 * or null. `path`: the cities of its way; `on`: the road it is on now, if it only has to reach path[0].
 */
export function refuge(state, army, path) {
  const home = path.at(-1);
  if (path.length > 1) return fortPoint(state, home, path.at(-2));
  const on = army.road;
  if (!on || (on.a !== home && on.b !== home)) return null;
  const to = on.a === home ? on.b : on.a;
  const at = fortPoint(state, home, to);
  return at && at.f < (on.a === home ? on.f : 1 - on.f) - ROAD_EPS ? at : null;
}
