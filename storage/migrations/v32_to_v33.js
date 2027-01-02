// Schema v32 → v33 (D-301): a fleet can lie on the way between two places: `fleet.spot`; one under way may stop
// there: `move.stop` and `move.leg.stopAt`. In an older save all lie at a place and sail to one.

/**
 * @param {any} state  a v32 state (not changed)
 * @returns {any} the v33 state
 */
export function v32ToV33(state) {
  const fleets = Object.fromEntries(Object.entries(state.fleets ?? {}).map(([id, f]) => [id, {
    ...f, spot: null, move: f.move ? { ...f.move, stop: null, leg: f.move.leg && { ...f.move.leg, stopAt: null } } : null,
  }]));
  return { ...state, schemaVersion: 33, fleets };
}
