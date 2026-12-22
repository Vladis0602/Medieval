// Schema v9 → v10 (M6): foraging (D-120). Every province gets foraged: {}, so armies already abroad
// start with fresh land.

/**
 * @param {any} state  a v9 state (not changed)
 * @returns {any} the v10 state
 */
export function v9ToV10(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, foraged: {} };
  return { ...state, schemaVersion: 10, provinces };
}
