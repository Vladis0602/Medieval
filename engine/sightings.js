// What a player remembers of armies he lost sight of (M9, GDD §5a, D-137). The view itself has no
// memory (engine/vision.js), so whoever hands out views (the host, later the server) keeps the last
// one and this plain JSON memory. Pure. Numbers: terrain.json `vision.lastSeenDays`.

import { allied } from "./diplomacy.js";
import { armySpot } from "./places.js";
import { armyProvince } from "./supply.js";
import { MS_PER_DAY } from "./time.js";
import { armiesHidden } from "./vision.js";

/**
 * An army as it was when last seen. `leg` is the road it was on, `at` the first moment it was out of sight: by
 * then it must have been a little further along that road, outside the circle it left (D-334). `province` is where that is.
 * @typedef {{id: string, owner: string, units: Record<string, number>|null, size: string|null, province: string,
 *   location: string, road: any, leg: any, at: number}} Sighting
 */

/**
 * The memory after a new view: armies that vanished into the unknown are added; those seen again,
 * too old, of a fallen realm, or missing from a province that now shows its armies are dropped.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {Record<string, Sighting>} lastSeen
 * @param {any} before  the view before, or null
 * @param {any} view    the new one
 * @returns {Record<string, Sighting>}
 */
export function updateLastSeen(rules, world, lastSeen, before, view) {
  const keep = rules.terrain.vision.lastSeenDays * MS_PER_DAY;
  const out = {};
  const add = (s) => {
    // Allies' armies are always in sight: one that is gone is at sea, disbanded or beaten (D-291).
    if (view.armies[s.id] || view.voyages?.[s.id] || allied(view, view.viewer, s.owner) || view.time - s.at >= keep || !armiesHidden(rules, world, view, s.province, armySpot(world, { ...s, move: s.leg && { leg: s.leg } }, s.at))) return;
    if (view.realms[s.owner]?.status !== "eliminated") out[s.id] = s;
  };
  for (const s of Object.values(lastSeen)) add(s);
  for (const a of Object.values(before?.armies ?? {})) {
    if (a.owner === view.viewer || a.role !== "field" || view.armies[a.id]) continue;
    add({
      id: a.id, owner: a.owner, units: a.units, size: a.size ?? null, province: armyProvince(a, view.time),
      location: a.location, road: a.road, leg: a.move?.leg ?? null, at: view.time,
    });
  }
  return out;
}
