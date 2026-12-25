// Schema v26 → v27 (D-208): border forts. Nobody has one yet; a job may face a neighbour, a battle may be for a fort.

const mapOf = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([id, x]) => [id, fn(x)]));

/**
 * @param {any} state  a v26 state (not changed)
 * @returns {any} the v27 state
 */
export const v26ToV27 = (state) => ({
  ...state,
  schemaVersion: 27,
  provinces: mapOf(state.provinces, (p) => ({ ...p, borderForts: {}, construction: p.construction.map((j) => ({ ...j, toward: null })) })),
  battles: mapOf(state.battles, (b) => ({ ...b, fort: null })),
});
