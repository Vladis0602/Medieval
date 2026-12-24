// Schema v21 → v22 (M12.8, D-179 to D-181): armies know what strength they have lost, provinces what
// buildings lie in ruins and when a new garrison comes. Nothing of that was written down before, so
// armies count as full with what they have.

/**
 * @param {any} state  a v21 state (not changed)
 * @returns {any} the v22 state
 */
export function v21ToV22(state) {
  const map = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, x]) => [id, fn(x)]));
  return {
    ...state,
    schemaVersion: 22,
    armies: map(state.armies, (a) => ({ ...a, lost: {} })),
    provinces: map(state.provinces, (p) => ({ ...p, ruins: {}, garrisonDue: null, construction: (p.construction ?? []).map((j) => ({ ...j, repair: false })) })),
  };
}
