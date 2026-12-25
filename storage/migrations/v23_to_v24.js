// Schema v23 → v24 (D-189 to D-192): ships and fleets. Nobody has any yet. Goods already on their way sail
// on without a note of their zones, so raiders can't touch them.

/**
 * @param {any} state  a v23 state (not changed)
 * @returns {any} the v24 state
 */
export function v23ToV24(state) {
  const each = (map, fn) => Object.fromEntries(Object.entries(map ?? {}).map(([id, x]) => [id, fn(x)]));
  return {
    ...state,
    schemaVersion: 24,
    fleets: {},
    seaBattles: {},
    provinces: each(state.provinces, (p) => ({ ...p, slipway: [] })),
    shipments: each(state.shipments, (s) => ({ ...s, sail: [], raided: [] })),
    trades: each(state.trades, (t) => ({ ...t, route: t.route && { ...t.route, sail: [] } })),
  };
}
