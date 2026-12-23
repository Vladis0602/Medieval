// The numbers of a player's own orders, "local_<n>". The engine takes every id once.

/** The highest number used so far: a loaded game counts on from there. */
export function lastOrderNumber(state, playerId) {
  let n = 0;
  for (const key of Object.keys(state.appliedOrders)) {
    const m = /^local_(\d+)$/.exec(key.startsWith(`${playerId}/`) ? key.slice(playerId.length + 1) : "");
    if (m) n = Math.max(n, Number(m[1]));
  }
  return n;
}
