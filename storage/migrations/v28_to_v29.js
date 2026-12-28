// Schema v28 → v29 (D-241): Croatia's shore lies on the Lower Adriatic, where its nearest coast is. On the 1200 map
// (europe) its coast road to the Upper Adriatic is gone, and armies at sea on their way to it sail on to the
// other part. All Europe got new provinces at the same time, so its older saves don't load anyway. The state's shape is as before.

import { movedRoads } from "./movedRoads.js";

const [PROVINCE, OLD, NEW] = ["prov_croatia", "sea_upper_adriatic", "sea_lower_adriatic"];

/** An army at sea bound for the old shore: one zone further, unless it is landing already. */
function reroute(v) {
  if (v.dest !== PROVINCE || v.leg?.to === PROVINCE) return v;
  const last = v.path.at(-1) ?? v.leg?.to ?? v.at;
  return last === OLD ? { ...v, path: [...v.path, NEW] } : v;
}

/**
 * @param {any} state  a v28 state (not changed)
 * @returns {any} the v29 state
 */
export function v28ToV29(state) {
  if (state.mapId !== "europe") return { ...state, schemaVersion: 29 };
  const { [PROVINCE]: _closed, ...blockades } = state.blockades; // found anew on the next economy tick
  const voyages = Object.fromEntries(Object.entries(state.voyages).map(([id, v]) => [id, reroute(v)]));
  return { ...movedRoads(state, [`${PROVINCE}|${OLD}`], { [PROVINCE]: [OLD, NEW] }), voyages, blockades, schemaVersion: 29 };
}
