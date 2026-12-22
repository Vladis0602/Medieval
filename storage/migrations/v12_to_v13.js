// Schema v12 → v13 (M8): lords can ride to an army to take command of it (D-129); none is on the way
// yet. Commanders generated before D-128 keep what they have.

/**
 * @param {any} state  a v12 state (not changed)
 * @returns {any} the v13 state
 */
export function v12ToV13(state) {
  const characters = {};
  for (const [id, c] of Object.entries(state.characters ?? {})) characters[id] = { ...c, travel: null };
  return { ...state, schemaVersion: 13, characters };
}
