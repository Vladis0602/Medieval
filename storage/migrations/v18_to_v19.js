// Schema v18 → v19 (M12.5, D-171): an army can wait to leave, so that it arrives at a set time. None does yet.

/**
 * @param {any} state  a v18 state (not changed)
 * @returns {any} the v19 state
 */
export function v18ToV19(state) {
  return { ...state, schemaVersion: 19, armies: Object.fromEntries(Object.entries(state.armies ?? {}).map(([id, a]) => [id, { ...a, wait: null }])) };
}
