// Schema v5 → v6 (M5): province capture (D-098). Every province gets `occupation: null` (no
// hostile army holds its city), `penalties: []` (no capture, pillage or raze penalty running) and
// `captureChoice: null`. A v5 state had no captures, so nothing else changes.

/**
 * @param {any} state  a v5 state (not changed)
 * @returns {any} the v6 state
 */
export function v5ToV6(state) {
  const provinces = {};
  for (const [id, p] of Object.entries(state.provinces ?? {})) {
    provinces[id] = { ...p, occupation: null, penalties: [], captureChoice: null };
  }
  return { ...state, schemaVersion: 6, provinces };
}
