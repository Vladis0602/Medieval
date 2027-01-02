// Schema v36 → v37 (D-310): the realms' Great Works, `greatWorks`: nobody has begun one.

/**
 * @param {any} state  a v36 state (not changed)
 * @returns {any} the v37 state
 */
export const v36ToV37 = (state) => ({ ...state, schemaVersion: 37, greatWorks: {} });
