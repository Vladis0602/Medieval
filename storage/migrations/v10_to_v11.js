// Schema v10 → v11 (M7): siege stances (D-121). Sieges under way go on as blockades, and battles
// under way are field battles, not assaults. A starving garrison no longer records its old size.

/**
 * @param {any} state  a v10 state (not changed)
 * @returns {any} the v11 state
 */
export function v10ToV11(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) {
    provinces[id] = p.occupation ? { ...p, occupation: { ...p.occupation, starving: p.occupation.starving && { lost: p.occupation.starving.lost }, stance: "blockade" } } : p;
  }
  const battles = {};
  for (const [id, b] of Object.entries(state.battles ?? {})) battles[id] = { ...b, assault: null };
  return { ...state, schemaVersion: 11, provinces, battles };
}
