// The stops a player sets on an army's way (D-275, D-299): a town by its id, or a point on a road, {a, b, f}.
// At a point on a road the army goes along that road, from one town to the other. What is left of them is kept
// in army.move.via, for the player to change. Pure reads; the routes are worked out in engine/movement.js.

/** @typedef {string|{a: string, b: string, f: number}} Stop */

/** Does a leg from town a to town b go along the road of this stop? */
const alongRoad = (stop, a, b) => (stop.a === a && stop.b === b) || (stop.a === b && stop.b === a);

/** The provinces a stop lies in, both ends of its road. @param {Stop} stop @returns {string[]} */
export const stopProvinces = (stop) => (typeof stop === "string" ? [stop] : [stop.a, stop.b]);

/**
 * The stops still ahead of an army that has come to town `here`, along the road from `from` (null: it stood there).
 * @param {Stop[]} via @param {string|null} from @param {string} here
 */
export function stopsAhead(via, from, here) {
  let i = 0;
  if (from !== null && via.length && typeof via[0] !== "string" && alongRoad(via[0], from, here)) i = 1;
  while (via[i] === here) i++;
  return via.slice(i);
}
