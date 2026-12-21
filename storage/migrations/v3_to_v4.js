// Schema v3 → v4 (M5): every province gets a recruitment list (engine/orders/recruitment.js) and
// every army a `move` field (engine/orders/movement.js). v3 states had neither recruitment nor
// movement, so lists start empty and every army stands still.

/**
 * @param {any} state  a v3 state (not changed)
 * @returns {any} the v4 state
 */
export function v3ToV4(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, recruitment: [] };
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) armies[id] = { ...a, move: null };
  return { ...state, schemaVersion: 4, provinces, armies };
}
