// Schema v13 → v14 (M10): alliances exist (D-138); nobody is in one yet. Wars stay as they are.

/**
 * @param {any} state  a v13 state (not changed)
 * @returns {any} the v14 state
 */
export function v13ToV14(state) {
  return { ...state, schemaVersion: 14, alliances: {} };
}
