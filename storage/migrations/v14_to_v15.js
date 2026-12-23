// Schema v14 → v15 (M10): offers, calls to arms, who attacked in a war, notice and expel votes in
// alliances (D-139), and trust (D-140), 50 for every realm at the start;
// trade contracts and shipments (D-142): none. The result (D-144): nobody has won. Wars under way have no known attacker; nobody is leaving an alliance.

/**
 * @param {any} state  a v14 state (not changed)
 * @returns {any} the v15 state
 */
export function v14ToV15(state) {
  const each = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, x]) => [id, fn(x)]));
  return {
    ...state,
    schemaVersion: 15,
    proposals: {},
    calls: {},
    trades: {},
    shipments: {},
    result: null,
    relations: each(state.relations, (r) => (r.status === "war" ? { ...r, attacker: null } : r)),
    alliances: each(state.alliances, (x) => ({ ...x, members: each(x.members, (m) => ({ ...m, leavesAt: null, scheduleId: null, expelVotes: {} })) })),
    realms: each(state.realms, (r) => ({ ...r, leftAlliance: null, trust: r.id.startsWith("minor_") ? null : 50 })),
  };
}
