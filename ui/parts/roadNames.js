// Roads in words, shared by the panels: between two towns, or from a town to its shore (D-221).

import { canonPoint, isSea, placeName } from "../../engine/index.js";

/** "the road from Westmarch to Greenwood", or "the shore of Westmarch, towards the North Sea". */
export function roadName(world, road) {
  const p = canonPoint(road);
  return isSea(world, p.b) ? `the shore of ${placeName(world, p.a)}, towards the ${placeName(world, p.b)}` : `the road from ${placeName(world, road.a)} to ${placeName(world, road.b)}`;
}

/** What lies at the end of a road, with "the" before a sea. */
export const endName = (world, id) => (isSea(world, id) ? `the ${placeName(world, id)}` : placeName(world, id));

/** Where an army halted on a road stands: "Holding the road to Greenwood, on Westmarch's side". */
export function holdingText(world, road, side) {
  const p = canonPoint(road);
  if (isSea(world, p.b)) return `Holding ${roadName(world, road)}`;
  return `Holding the road to ${placeName(world, p.a === side ? p.b : p.a)}, on ${placeName(world, side)}'s side`;
}
