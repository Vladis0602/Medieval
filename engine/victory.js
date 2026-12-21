// Victory points (M4, GDD §20, D-088). Every province is worth victory.points.province, a realm's
// scenario capital adds .capital and a scenario stronghold adds .stronghold. The values are fixed
// by the scenario (world.provinces[id].vp), so the map's total never changes: building forts adds
// none, and a captured capital or stronghold keeps its VP for whoever holds it. The early-win and
// alliance checks come with M10/M12.

/**
 * Victory points held by every owner (realms and minors), from the current owners.
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, number>} owner id → VP (owners with none are listed with 0)
 */
export function realmVp(world, state) {
  /** @type {Record<string, number>} */
  const out = Object.fromEntries(world.realmIds.map((id) => [id, 0]));
  for (const pid of world.provinceIds) {
    const owner = state.provinces[pid].owner;
    out[owner] = (out[owner] ?? 0) + world.provinces[pid].vp;
  }
  return out;
}

/**
 * Share of the map's fixed VP total held by every owner (0–1).
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, number>}
 */
export function vpShares(world, state) {
  const vp = realmVp(world, state);
  return Object.fromEntries(Object.entries(vp).map(([id, n]) => [id, n / world.vpTotal]));
}
