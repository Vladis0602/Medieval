// Schema v31 → v32 (D-299): a march knows the stops its player set that are still ahead: `move.via`. A march of
// an older save has none; it goes on along the same towns.

/**
 * @param {any} state  a v31 state (not changed)
 * @returns {any} the v32 state
 */
export function v31ToV32(state) {
  const armies = Object.fromEntries(Object.entries(state.armies ?? {}).map(([id, a]) => [id, a.move ? { ...a, move: { ...a.move, via: [] } } : a]));
  return { ...state, schemaVersion: 32, armies };
}
