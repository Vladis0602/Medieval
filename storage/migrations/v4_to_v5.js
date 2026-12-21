// Schema v4 → v5 (M5): battles under way are kept in `state.battles` (engine/orders/battles.js,
// D-096). v4 states had no battles, so the list starts empty. Army unit counts may now be
// fractional (damaged companies), which needs no change to old saves.

/**
 * @param {any} state  a v4 state (not changed)
 * @returns {any} the v5 state
 */
export function v4ToV5(state) {
  return { ...state, schemaVersion: 5, battles: {} };
}
