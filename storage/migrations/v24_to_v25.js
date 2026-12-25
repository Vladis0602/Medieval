// Schema v24 → v25 (D-195): blockades. None stands yet; the next economy tick looks for them.

/**
 * @param {any} state  a v24 state (not changed)
 * @returns {any} the v25 state
 */
export const v24ToV25 = (state) => ({ ...state, schemaVersion: 25, blockades: {} });
