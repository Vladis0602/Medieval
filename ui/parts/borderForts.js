// Border forts in words (D-208), shared by the panels: their names, who holds them, and the value a button
// or a tile carries for one ("borderFort:prov_x": the fort towards prov_x).

import { endName } from "./roadNames.js";
import { isSea, BORDER_FORT_ID, borderFortDef, fortAt, mannedBy } from "../../engine/index.js";

/** @param {any} rules @param {number} level */
export const borderFortName = (rules, level) => borderFortDef(rules.buildings, level)?.name ?? "Border fort";

/** A building order as a button's value, and back: "farmland" or "borderFort:prov_x". */
export const buildKey = (building, toward) => (toward ? `${building}:${toward}` : building);
export function buildPayload(provinceId, key) {
  const [building, toward] = key.split(":");
  return { provinceId, building, ...(toward && { toward }) };
}
export const isBorderFort = (building) => building === BORDER_FORT_ID;

/** The fort at a road point: "Blockhouse on the road to Ironhold", or "" if there is none. */
export function fortText(rules, world, state, point) {
  const f = fortAt(state, point);
  return f ? `${borderFortName(rules, f.level)} on the ${isSea(world, f.to) ? "shore towards" : "road to"} ${endName(world, f.to, f.provinceId)}` : "";
}

/** Who holds a province's fort towards a neighbour, as far as the player sees: realm names, or [] if nobody is seen there. */
export function crewOf(world, state, pid, to) {
  return [...new Set(mannedBy(state, pid, to).map((a) => world.realms[a.owner]?.name ?? a.owner))];
}
