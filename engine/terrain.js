// Terrain facts about a province that come straight from engine/data/terrain.json.
// Mirrors tools/maplib.py (climate); production, supply and movement formulas join here in M4/M5.

/**
 * Climate zone of a province: its explicit `climate` if the map sets one, otherwise the first
 * zone in terrain.json whose latitude bounds hold the seat's latitude (maplib.climate).
 * @param {any} terrainData  terrain.json
 * @param {{lat: number, climate?: string}} province
 * @returns {string}
 */
export function climateZone(terrainData, { lat, climate }) {
  if (climate) return climate;
  for (const z of terrainData.climate.zones) {
    if ("minLat" in z && lat < z.minLat) continue;
    if ("maxLat" in z && lat > z.maxLat) continue;
    return z.id;
  }
  throw new Error(`terrain.json: no climate zone holds latitude ${lat}`);
}
