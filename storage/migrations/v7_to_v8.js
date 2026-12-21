// Schema v7 → v8 (M5): standing orders (D-102). Every army gets `standing: null` (no standing
// order). A v7 state had none, so nothing else changes.

/**
 * @param {any} state  a v7 state (not changed)
 * @returns {any} the v8 state
 */
export function v7ToV8(state) {
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) armies[id] = { ...a, standing: null };
  return { ...state, schemaVersion: 8, armies };
}
