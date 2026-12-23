// Schema v19 → v20 (M12.6, D-173): a match has a pace. Older games were all played at the classic one.

/**
 * @param {any} state  a v19 state (not changed)
 * @returns {any} the v20 state
 */
export function v19ToV20(state) {
  return { ...state, schemaVersion: 20, pace: "classic" };
}
