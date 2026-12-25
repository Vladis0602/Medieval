// Schema v22 → v23 (D-185, D-186): a trade contract's route knows its sea lanes and the independent
// harbours on it. An old sea route was a straight line, even over land, so it counts as closed
// (lanes: null) and the engine looks for a real one at the next tick; land routes stay.

/**
 * @param {any} state  a v22 state (not changed)
 * @returns {any} the v23 state
 */
export function v22ToV23(state) {
  const route = (r) => r && { ...r, lanes: r.sea.length ? null : [], harbours: [], toll: 0 };
  return {
    ...state,
    schemaVersion: 23,
    trades: Object.fromEntries(Object.entries(state.trades ?? {}).map(([id, t]) => [id, { ...t, route: route(t.route) }])),
  };
}
