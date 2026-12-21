// Schema v4 → v5 (M5): battles under way are kept in `state.battles` (engine/orders/battles.js,
// D-096). v4 states had no battles, so the list starts empty. Army unit counts may now be
// fractional (damaged companies), which needs no change to old saves.
// Armies can halt on roads (D-097): every army gets `road: null` (standing in its city), and a
// moving army's plan gets `point: null` (its target is a city). Realms' free fort garrisons
// (D-097) are not added to old saves: a migration doesn't read the rules; a province gets its
// garrison when its next fort level is finished.

/**
 * @param {any} state  a v4 state (not changed)
 * @returns {any} the v5 state
 */
export function v4ToV5(state) {
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) {
    armies[id] = { ...a, road: null, move: a.move ? { ...a.move, point: null } : null };
  }
  return { ...state, schemaVersion: 5, battles: {}, armies };
}
