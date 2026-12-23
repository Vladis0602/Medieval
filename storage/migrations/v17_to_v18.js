// Schema v17 → v18 (M12, D-167): players can have standing orders for their whole realm. Nobody has any yet.

/**
 * @param {any} state  a v17 state (not changed)
 * @returns {any} the v18 state
 */
export function v17ToV18(state) {
  return { ...state, schemaVersion: 18, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, realmOrders: [] }])) };
}
