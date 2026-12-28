// Which province lies where, on a coarse grid of map units: quick to ask thousands of times, as the realm
// names do when they look for room (realmNames.js). Built once per map. Pure: no DOM.

/** Size of a cell in map units. */
export const CELL = 6;
/** What lies in a cell besides a province (its index in model.provinces). */
export const SEA = -1, ELSEWHERE = -2;

/**
 * @param {{proj: any, provinces: any[], mapData: any}} model
 * @returns {{columns: number, rows: number, cells: Int16Array}} each cell: the province's index, SEA or ELSEWHERE (other land), row by row
 */
export function createLandGrid({ proj, provinces, mapData }) {
  const width = Math.ceil(proj.width / CELL), height = Math.ceil(proj.height / CELL), cells = new Int16Array(width * height).fill(SEA);
  const fill = (rings, value) => {
    const xy = rings.map((r) => r.map(([lon, lat]) => proj.toXY(lon, lat)));
    const ys = xy.flat().map((p) => p[1]);
    for (let r = Math.max(0, Math.floor(Math.min(...ys) / CELL)); r < Math.min(height, Math.max(...ys) / CELL); r++) {
      const y = (r + 0.5) * CELL, cuts = [];
      for (const ring of xy) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y)) cuts.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let c = Math.max(0, Math.ceil(cuts[k] / CELL - 0.5)); c < width && (c + 0.5) * CELL < cuts[k + 1]; c++) cells[r * width + c] = value;
    }
  };
  for (const rings of Object.values(mapData.background?.offMap ?? {})) fill(rings, ELSEWHERE);
  provinces.forEach((p, i) => fill(p.polygon, i));
  return { columns: width, rows: height, cells };
}
