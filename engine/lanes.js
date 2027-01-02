// Points on the lanes of the sea (D-301): where a fleet lies or sails between two places, and when two of them
// meet. Pure reads. A point is {at, to, f}: the share `f` of the way from the sea `at` to its neighbour `to`, another sea or a
// town on its coast. It belongs to the nearer sea, on the way to a town to the only one: there a fleet guards, raids, sees and
// fights as if it lay in the middle of it, so nothing else needs to know that it lies elsewhere.

/** @typedef {{at: string, to: string, f: number}} LanePoint */

const isZone = (world, place) => Object.hasOwn(world.seas.zones, place);

/** Is there a way for ships between a sea and a place next to it? Not along a lane that leaves the map. */
export const nextTo = (world, zone, place) => isZone(world, zone) && (isZone(world, place) ? world.seas.zones[zone].lanes.some((l) => l.id === place && l.name === null) : world.seas.zones[zone].coasts.includes(place));

/** The same point, told from the sea it belongs to. @param {LanePoint} p @returns {LanePoint} */
export function lanePoint(world, { at, to, f }) {
  const turn = !isZone(world, at) || (isZone(world, to) && (f > 0.5 || (f === 0.5 && to < at)));
  return turn ? { at: to, to: at, f: 1 - f } : { at, to, f };
}

/** The point where a fleet lies, or null: it lies at a place, or sails. @returns {LanePoint|null} */
export const lyingAt = (fleet) => (fleet.spot && !fleet.move ? { at: fleet.at, ...fleet.spot } : null);

/** Where the point is on the way from `a` to `b`, or null if it isn't on that way. @param {LanePoint|null} p */
export const shareFrom = (p, a, b) => (!p ? null : p.at === a && p.to === b ? p.f : p.at === b && p.to === a ? 1 - p.f : null);

/** The share of its stretch a ship has sailed. */
export const sailed = ({ startedAt, arriveAt }, time) => (time - startedAt) / Math.max(1, arriveAt - startedAt);

/** Do two fleets lie together: in the same sea, Port or point of a way? */
export const sameSpot = (a, b) => !a.move && !b.move && a.at === b.at && (a.spot?.to ?? null) === (b.spot?.to ?? null) && Math.abs((a.spot?.f ?? 0) - (b.spot?.f ?? 0)) < 1e-6;

/** Where a fleet is on the lane from a to b, how fast (share per ms) and until when; null if it isn't on it. */
function onLane(fleet, a, b, time) {
  const lying = shareFrom(lyingAt(fleet), a, b);
  if (lying !== null) return { x: lying, v: 0, until: Infinity };
  const leg = fleet.move?.leg;
  if (!leg || !((leg.from === a && leg.to === b) || (leg.from === b && leg.to === a))) return null;
  const v = 1 / Math.max(1, leg.arriveAt - leg.startedAt), x = sailed(leg, time), until = leg.stopAt ?? leg.arriveAt;
  return leg.from === a ? { x, v, until } : { x: 1 - x, v: -v, until };
}

/** The two ends of the way a fleet is on, or null. @returns {[string, string]|null} */
export const laneOf = (fleet) => (fleet.move?.leg ? [fleet.move.leg.from, fleet.move.leg.to] : fleet.spot && !fleet.move ? [fleet.at, fleet.spot.to] : null);

/** When two fleets that go on as they do now meet between two places, or null. @returns {number|null} */
export function meetingAt(p, q, time) {
  const [a, b] = laneOf(p) ?? [];
  const one = a && onLane(p, a, b, time), two = a && onLane(q, a, b, time);
  if (!one || !two || Math.abs(one.x - two.x) < 1e-6 || one.v === two.v) return null;
  const at = time + (two.x - one.x) / (one.v - two.v);
  return at > time && at <= Math.min(one.until, two.until) ? Math.ceil(at) : null;
}

/** The point where two fleets are side by side now, or null. @returns {LanePoint|null} */
export function sideBySide(world, p, q, time) {
  const [a, b] = laneOf(p) ?? [];
  const one = a && onLane(p, a, b, time), two = a && onLane(q, a, b, time);
  if (!one || !two || Math.abs(one.x - two.x) > 1e-4) return null;
  return lanePoint(world, { at: a, to: b, f: Math.max(1e-4, Math.min(1 - 1e-4, one.x)) });
}
