// Map projection: lon/lat → SVG user units. The same equal-scale projection tools/build_shapes.py
// uses (longitude scaled by cos of the frame's middle latitude), so the game draws exactly what the
// shape tool previews. Pure: no DOM.

/** SVG user-unit width of the whole map frame (the height follows from the frame). */
export const MAP_WIDTH = 1400;

/** Margin (degrees of latitude) around the provinces when a map has no background frame. */
const FALLBACK_MARGIN_DEG = 0.5;

/**
 * @typedef {object} Frame
 * @property {number} lonMin
 * @property {number} lonMax
 * @property {number} latMin
 * @property {number} latMax
 */

/**
 * The area to draw: map.json → background.frame, or the provinces' extent plus a margin.
 * @param {any} mapData  parsed map.json
 * @returns {Frame}
 */
export function frameOf(mapData) {
  const f = mapData.background?.frame;
  if (f) return { lonMin: f.lonMin, lonMax: f.lonMax, latMin: f.latMin, latMax: f.latMax, ...(f.scaleLat !== undefined && { scaleLat: f.scaleLat }) }; // scaleLat: a cut-out keeps the scale of the big map (D-239)
  let lonMin = Infinity, lonMax = -Infinity, latMin = Infinity, latMax = -Infinity;
  for (const p of mapData.provinces) {
    const pts = [[p.lon, p.lat], ...(p.polygon ?? []).flat()];
    for (const [lon, lat] of pts) {
      lonMin = Math.min(lonMin, lon); lonMax = Math.max(lonMax, lon);
      latMin = Math.min(latMin, lat); latMax = Math.max(latMax, lat);
    }
  }
  const kx = Math.cos(((latMin + latMax) / 2) * Math.PI / 180);
  const m = FALLBACK_MARGIN_DEG;
  return { lonMin: lonMin - m / kx, lonMax: lonMax + m / kx, latMin: latMin - m, latMax: latMax + m };
}

/**
 * @typedef {object} Projection
 * @property {number} width
 * @property {number} height
 * @property {number} unitsPerDegLat  SVG units per degree of latitude
 * @property {number} kx              cos(middle latitude): degrees of longitude are this much shorter
 * @property {(lon: number, lat: number) => [number, number]} toXY
 * @property {(x: number, y: number) => [number, number]} toLonLat
 */

/**
 * @param {Frame} frame
 * @param {number} [width]
 * @returns {Projection}
 */
export function createProjection(frame, width = MAP_WIDTH) {
  const kx = Math.cos((frame.scaleLat ?? (frame.latMin + frame.latMax) / 2) * Math.PI / 180);
  const s = width / ((frame.lonMax - frame.lonMin) * kx);
  return {
    width,
    height: Math.round((frame.latMax - frame.latMin) * s),
    unitsPerDegLat: s,
    kx,
    toXY: (lon, lat) => [(lon - frame.lonMin) * kx * s, (frame.latMax - lat) * s],
    toLonLat: (x, y) => [frame.lonMin + x / (kx * s), frame.latMax - y / s],
  };
}
