// Coast roads (GDD §7, §9, D-221, D-222): the way from a coastal town to the point where a sea route meets
// its land (map.json `seas.shores`, made by tools/build_shores.py). For armies it is a road like any other,
// written {a: province, b: sea zone, f}. Its first half (f < 0.5) is land, the second water, just as the first
// half of a road between two towns lies in one province. So an army can stand on the land half and hold it, a
// border fort can guard it (engine/borderForts.js), and nobody marches past the shore.
//
//   Whoever holds a coast road meets the enemies who land there from that sea: they fight at that point
//   and not in the city (engine/orders/voyages.js land). With nobody on it, a landing goes on to the city.
// Pure reads.

import { hostile } from "./battles.js";
import { canonPoint } from "./roads.js";

/** Is this end of a road a sea zone? */
export const isSea = (world, id) => Object.hasOwn(world.seas?.zones ?? {}, id);

/** The sea zones a province has a coast road to. */
export const coastRoads = (geo) => Object.keys(geo?.coast ?? {});

/** The kind and length of the road between two neighbours, or from a town to a sea (its half on land counts, as for all roads); null without one. */
export function roadBetween(world, a, b) {
  const [town, other] = isSea(world, a) ? [b, a] : [a, b];
  const km = world.provinces[town]?.coast?.[other];
  if (km !== undefined) return { id: other, link: "land", km: 2 * km, coast: true };
  return world.provinces[a]?.neighbors.find((n) => n.id === b) ?? null;
}

/**
 * Where a realm's army that lands in a province from a sea zone meets enemies who hold the coast road there:
 * the point nearest the water, or null if nobody does.
 * @returns {{a: string, b: string, f: number}|null}
 */
export function heldShore(state, realmId, pid, zone) {
  let best = null;
  for (const a of Object.values(state.armies)) {
    if (a.role !== "field" || a.move || !a.road || !hostile(state, realmId, a.owner)) continue;
    const p = canonPoint(a.road);
    if (p.a === pid && p.b === zone && (!best || p.f > best.f)) best = p;
  }
  return best;
}
