// Schema v6 → v7 (M5): raiding the countryside (D-099). Every army gets `raiding: false` (not in
// the Pillage stance) and every province `raid: null` (not being raided). A v6 state had no raids,
// so nothing else changes.

/**
 * @param {any} state  a v6 state (not changed)
 * @returns {any} the v7 state
 */
export function v6ToV7(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, raid: null };
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) armies[id] = { ...a, raiding: false };
  return { ...state, schemaVersion: 7, provinces, armies };
}
