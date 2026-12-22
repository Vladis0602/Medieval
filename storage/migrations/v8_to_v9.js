// Schema v8 → v9 (M6): levies (D-114). Every province gets its levy pool and a muster list, every
// army the homes of its levies. A migration doesn't read the rules, so pools start empty and
// regrow in play; levies already serving have no home, like a new game's starting armies.

/**
 * @param {any} state  a v8 state (not changed)
 * @returns {any} the v9 state
 */
export function v8ToV9(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, levyPool: 0, muster: [] };
  const armies = {};
  for (const [id, a] of Object.entries(state.armies ?? {})) armies[id] = { ...a, homes: {} };
  return { ...state, schemaVersion: 9, provinces, armies };
}
