// The player's commanders on their way to an army (D-274): each rides along the roads like an army marches, as a round
// mark with a rider instead of a shield. The state only knows when he arrives; his road is the one he set out on.

import { rideTo } from "../../engine/index.js";
import { restOfLine } from "./fleets.js";
import { marchLine } from "./ways.js";

/** Size on screen (px): how far a click may be off, by mouse and by touch. */
export const RIDER = Object.freeze({ radius: 12, hitMouse: 14, hitTouch: 22 });
const PREFIX = "ride:";
/** The commander behind the id of such a mark, or null. */
export const riderOf = (id) => (id?.startsWith(PREFIX) ? id.slice(PREFIX.length) : null);

/**
 * @param {{rules: any, world: any, seats: Record<string, [number, number]>, ways: any}} o
 * @returns {(view: any) => {id: string, characterId: string, armyId: string, owner: string, x: number, y: number, line: [number, number][]}[]}
 */
export function createRiders({ rules, world, seats, ways }) {
  /** Each one's road, worked out once per ride. @type {Map<string, {since: number, line: [number, number][]}>} */
  const rides = new Map();
  function rideOf(view, c) {
    const set = view.events.findLast((e) => e.type === "CommanderSetOut" && e.payload.characterId === c.id);
    if (!set) return null;
    const known = rides.get(c.id);
    if (known?.since === set.time) return known;
    const { from, provinceId: to } = set.payload;
    const way = rideTo(rules, world, view, { ...c, armyId: null, location: from }, { owner: c.realmId, location: to, move: null, road: null });
    const ride = { since: set.time, line: way?.path ? marchLine(ways, seats, { seat: way.path[0] }, way.path.slice(1)) : [seats[from], seats[to]] };
    rides.set(c.id, ride);
    return ride;
  }
  return (view) => Object.values(view.characters ?? {}).filter((c) => c.travel).flatMap((c) => {
    const ride = rideOf(view, c);
    if (!ride) return [];
    const line = restOfLine(ride.line, (view.time - ride.since) / Math.max(1, c.travel.arriveAt - ride.since)), [x, y] = line[0];
    return [{ id: PREFIX + c.id, characterId: c.id, armyId: c.travel.armyId, owner: c.realmId, x, y, line }];
  });
}
