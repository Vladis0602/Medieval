// Schema v34 → v35 (D-306): realms have agents and counter-spies: `espionage`. Nobody has sent one in an older save.

/**
 * @param {any} state  a v34 state (not changed)
 * @returns {any} the v35 state
 */
export const v34ToV35 = (state) => ({ ...state, schemaVersion: 35, espionage: {} });
