// Schema v27 → v28 (D-237): on the 1200 map (europe) two crossings are gone, and Croatia's and Zara's
// shores each lie on the other part of the Adriatic. An army on such a road stands in the town it last
// was in, without a march; a battle there is called off. A coastal fort faces the new sea. The state's shape is as before.

import { movedRoads } from "./movedRoads.js";

const GONE = ["prov_jutland|prov_zealand", "prov_rugen|prov_zealand", "prov_croatia|sea_upper_adriatic", "prov_zara|sea_lower_adriatic"];
const SHORES = { prov_croatia: ["sea_upper_adriatic", "sea_lower_adriatic"], prov_zara: ["sea_lower_adriatic", "sea_upper_adriatic"] };

/**
 * @param {any} state  a v27 state (not changed)
 * @returns {any} the v28 state
 */
export function v27ToV28(state) {
  return { ...(state.mapId === "europe" ? movedRoads(state, GONE, SHORES) : state), schemaVersion: 28 };
}
