// Schema v25 → v26 (D-198): armies cross the sea. None is at sea or boarding yet.

/**
 * @param {any} state  a v25 state (not changed)
 * @returns {any} the v26 state
 */
export const v25ToV26 = (state) => ({ ...state, schemaVersion: 26, voyages: {}, embarks: {} });
