// Schema v2 → v3 (M4): every province gets a construction list (engine/orders/construction.js).
// v2 states had no construction, so every list starts empty.

/**
 * @param {any} state  a v2 state (not changed)
 * @returns {any} the v3 state
 */
export function v2ToV3(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, construction: [] };
  return { ...state, schemaVersion: 3, provinces };
}
