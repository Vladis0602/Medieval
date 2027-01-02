// Schema v30 → v31 (D-298): armies may take pack horses along: `pack`. None does in an older save.

/**
 * @param {any} state  a v30 state (not changed)
 * @returns {any} the v31 state
 */
export function v30ToV31(state) {
  const armies = Object.fromEntries(Object.entries(state.armies ?? {}).map(([id, a]) => [id, { ...a, pack: false }]));
  const voyages = Object.fromEntries(Object.entries(state.voyages ?? {}).map(([id, v]) => [id, { ...v, army: { ...v.army, pack: false } }]));
  return { ...state, schemaVersion: 31, armies, voyages };
}
