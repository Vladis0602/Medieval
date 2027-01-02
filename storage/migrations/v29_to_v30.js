// Schema v29 → v30 (D-289, D-291): provinces remember their conquest: `conquest: null`, or the penalty on morale that
// fades. Land taken before the change is at rest: nothing is held against its owner afterwards.
// Fleets know in which port of a province they lie: `port`, null for the one nearest to the city.

/**
 * @param {any} state  a v29 state (not changed)
 * @returns {any} the v30 state
 */
export function v29ToV30(state) {
  const provinces = Object.fromEntries(Object.entries(state.provinces ?? {}).map(([id, p]) => [id, { ...p, conquest: null }]));
  const fleets = Object.fromEntries(Object.entries(state.fleets ?? {}).map(([id, f]) => [id, { ...f, port: null }]));
  return { ...state, schemaVersion: 30, provinces, fleets };
}
