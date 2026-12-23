// Schema v16 → v17 (M12, D-163): a human player's difficulty is remembered. Older games were all normal.

/**
 * @param {any} state  a v16 state (not changed)
 * @returns {any} the v17 state
 */
export function v16ToV17(state) {
  return { ...state, schemaVersion: 17, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, difficulty: p.kind === "bot" ? null : "normal" }])) };
}
