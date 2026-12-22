// Diplomatic relations between realm pairs. v1 starts with war / peace only (starting wars from
// the scenario); truces, alliance orders and trust come in M10. The rules already ask allied() (joint
// sieges, D-123), but until M10 nothing in the game makes two realms allies. Peace is the default and is not stored.

/**
 * Key of a realm pair in state.relations: the two ids sorted and joined by "|".
 * @param {string} a
 * @param {string} b
 * @returns {string}
 */
export function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Current status between two realms.
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 * @returns {"war"|"peace"|"alliance"}
 */
export function relationStatus(state, a, b) {
  return state.relations[pairKey(a, b)]?.status ?? "peace";
}

/**
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 */
export function atWar(state, a, b) {
  return relationStatus(state, a, b) === "war";
}

/**
 * Are two realms allies? The one place that knows how an alliance is stored: M10 brings alliance
 * objects and changes only this. A realm is not its own ally.
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 */
export function allied(state, a, b) {
  return a !== b && relationStatus(state, a, b) === "alliance";
}
