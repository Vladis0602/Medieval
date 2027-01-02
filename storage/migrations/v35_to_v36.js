// Schema v35 → v36 (D-308): how many years a match lasts is chosen at the start and kept in it: `years`.
// Every match before that had one year.

/**
 * @param {any} state  a v35 state (not changed)
 * @returns {any} the v36 state
 */
export const v35ToV36 = (state) => ({ ...state, schemaVersion: 36, years: 1 });
