// Schema v3 → v4 (M5): every province gets a recruitment list (engine/orders/recruitment.js).
// v3 states had no recruitment, so the lists start empty.

/**
 * @param {any} state  a v3 state (not changed)
 * @returns {any} the v4 state
 */
export function v3ToV4(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, recruitment: [] };
  return { ...state, schemaVersion: 4, provinces };
}
