// Schema v29 → v30 (D-289): provinces remember their conquest: `conquest: null`, or the penalty on morale that
// fades. Land taken before the change is at rest: nothing is held against its owner afterwards.

/**
 * @param {any} state  a v29 state (not changed)
 * @returns {any} the v30 state
 */
export function v29ToV30(state) {
  const provinces = Object.fromEntries(Object.entries(state.provinces ?? {}).map(([id, p]) => [id, { ...p, conquest: null }]));
  return { ...state, schemaVersion: 30, provinces };
}
