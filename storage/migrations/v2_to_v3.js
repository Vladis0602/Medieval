// Schema v2 → v3 (M4): every province gets a construction list (engine/orders/construction.js),
// and every realm that pays upkeep gets upkeepUnpaid (engine/upkeep.js). v2 states had neither
// construction nor upkeep, so lists start empty and upkeep starts paid. Minors (no capital) pay
// no upkeep and get no flag; neither do the bare test states of engine/state.js.

/**
 * @param {any} state  a v2 state (not changed)
 * @returns {any} the v3 state
 */
export function v2ToV3(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) provinces[id] = { ...p, construction: [] };
  const realms = {};
  for (const [id, r] of Object.entries(state.realms ?? {})) realms[id] = r.capital ? { ...r, upkeepUnpaid: false } : r;
  return { ...state, schemaVersion: 3, provinces, realms };
}
