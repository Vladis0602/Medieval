// Schema v33 → v34 (D-302): armies and fleets can note each company or ship: `men`. Optional: where it is missing all
// are equally strong and without experience, as in every older save.

/**
 * @param {any} state  a v33 state (not changed)
 * @returns {any} the v34 state
 */
export const v33ToV34 = (state) => ({ ...state, schemaVersion: 34 });
