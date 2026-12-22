// Schema v11 → v12 (M7): siege engines built on site (D-124) and sallies (D-125): no siege
// has had any yet. Armies get a standing siege order (D-126): blockade, what they did before.

/**
 * @param {any} state  a v11 state (not changed)
 * @returns {any} the v12 state
 */
export function v11ToV12(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) {
    provinces[id] = p.occupation ? { ...p, occupation: { ...p.occupation, works: [], salliedAt: null } } : p;
  }
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) armies[id] = { ...a, siegeOrder: "blockade" };
  return { ...state, schemaVersion: 12, provinces, armies };
}
