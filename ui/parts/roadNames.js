// Roads in words, shared by the panels: between two towns, or from a town to its shore (D-221).

import { canonPoint, isSea, placeName, portSeas } from "../../engine/index.js";

/** "the road from Westmarch to Greenwood", or "the shore of Westmarch, towards the North Sea". */
export function roadName(world, road) {
  const p = canonPoint(road);
  return isSea(world, p.b) ? `the shore of ${placeName(world, p.a)}, towards ${endName(world, p.b, p.a)}` : `the road from ${placeName(world, road.a)} to ${placeName(world, road.b)}`;
}

/** The seas a province's port serves, in words: "Gulf of Finland and North Baltic" (D-253). For anything but a sea its name. */
export function seasName(world, id, pid) {
  if (!isSea(world, id)) return placeName(world, id);
  const names = portSeas(world.provinces[pid], id).map((z) => placeName(world, z));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

/** What lies at the end of a road from `pid`, with "the" before a sea. */
export const endName = (world, id, pid) => (isSea(world, id) ? `the ${seasName(world, id, pid)}` : placeName(world, id));

/** Where an army halted on a road stands: "Holding the road to Greenwood, on Westmarch's side". */
export function holdingText(world, road, side) {
  const p = canonPoint(road);
  if (isSea(world, p.b)) return `Holding ${roadName(world, road)}`;
  return `Holding the road to ${placeName(world, p.a === side ? p.b : p.a)}, on ${placeName(world, side)}'s side`;
}
