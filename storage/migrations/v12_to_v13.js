// Schema v12 → v13 (M8): lords can ride to an army to take command of it (D-129); none is on the way
// yet. Battles won now count toward martial, and the sides of a battle carry their commander's effects (D-130);
// battles under way are finished without them. Nobody is a captive yet, and no realm has deeds that
// count (D-131).

/**
 * @param {any} state  a v12 state (not changed)
 * @returns {any} the v13 state
 */
export function v12ToV13(state) {
  const characters = {};
  for (const [id, c] of Object.entries(state.characters ?? {})) characters[id] = { ...c, travel: null, captivity: null, wins: 0 };
  const battles = {};
  for (const [id, b] of Object.entries(state.battles ?? {})) {
    const { a, b: d } = b.combat?.sides ?? {};
    battles[id] = !a ? b : { ...b, combat: { ...b.combat, sides: { a: { ...a, effects: {} }, b: { ...d, effects: {} } } } };
  }
  const realms = {};
  for (const [id, r] of Object.entries(state.realms ?? {})) realms[id] = { ...r, deeds: [] };
  return { ...state, schemaVersion: 13, characters, battles, realms };
}
