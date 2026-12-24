// Schema v20 → v21 (M12.7, D-176, D-177): realms have taxes, normal until changed, and armies can be on a
// forced march. Independents have no taxes: they are the realms without trust.

/**
 * @param {any} state  a v20 state (not changed)
 * @returns {any} the v21 state
 */
export function v20ToV21(state) {
  const map = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, x]) => [id, fn(x)]));
  return {
    ...state,
    schemaVersion: 21,
    realms: map(state.realms, (r) => ({ ...r, taxes: r.trust === null ? null : { level: "normal", since: null } })),
    armies: map(state.armies, (a) => ({ ...a, forced: false })),
    players: map(state.players, (p) => (p.steward ? { ...p, steward: { ...p.steward, taxes: "normal" } } : p)),
  };
}
