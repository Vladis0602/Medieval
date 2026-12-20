// Schema v1 → v2 (M3): diplomatic relations between realm pairs. v1 states never held wars, so
// every pair starts at peace (peace is not stored).

/**
 * @param {any} state  a v1 state (not changed)
 * @returns {any} the v2 state
 */
export function v1ToV2(state) {
  return { ...state, schemaVersion: 2, relations: {} };
}
