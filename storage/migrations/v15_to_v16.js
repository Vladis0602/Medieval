// Schema v15 → v16 (M11, D-158): every player rules his realm himself, no steward.

/**
 * @param {any} state  a v15 state (not changed)
 * @returns {any} the v16 state
 */
export function v15ToV16(state) {
  return { ...state, schemaVersion: 16, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, steward: null }])) };
}
