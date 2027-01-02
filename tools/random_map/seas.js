// The seas of a finished map: the water round the land shared out into zones, who lies on which, and the lanes.

import { neighboursOf, pieces, spread } from "./grid.js";

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {any} map  makePaperMap
 * @returns {{frame: number[], zones: {at: [number, number], coasts: number[]}[], links: [number, number][]}}  frame:
 *   left, top, right, bottom in grid units; it may lie outside the grid
 */
export function makeSeas(rng, recipe, { cells, size, coastal }) {
  const rule = recipe.seas, { margin } = recipe.shapes, box = [Infinity, Infinity, -Infinity, -Infinity];
  cells.forEach((k, c) => { if (k < 0) return; const x = c % size.columns, y = Math.floor(c / size.columns); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); });
  const frame = [box[0] - margin, box[1] - margin, box[2] + margin, box[3] + margin], big = { columns: frame[2] - frame[0], rows: frame[3] - frame[1] };
  const spot = (c) => [(c % big.columns) + frame[0], Math.floor(c / big.columns) + frame[1]], beside = neighboursOf(big);
  const land = Array.from({ length: big.columns * big.rows }, (_, c) => { const [x, y] = spot(c); return x < 0 || y < 0 || x >= size.columns || y >= size.rows ? -1 : cells[y * size.columns + x]; });
  const water = pieces(beside, (c) => land[c] < 0)[0], wet = new Set(water), cost = (c) => (wet.has(c) ? 1 : Infinity);
  // how far every cell lies from the land, and from the edge of the picture
  const { way: off } = spread(beside, water.filter((c) => beside[c].some((n) => land[n] >= 0)), cost);
  const edge = (c) => { const x = c % big.columns, y = Math.floor(c / big.columns); return Math.min(x, y, big.columns - 1 - x, big.rows - 1 - y); };
  const count = Math.max(3, Math.round(water.length / rule.cellsPerZone));
  let middles = [], area = null;
  while (middles.length < count) { const c = rng.pick(water); if (!middles.includes(c)) middles.push(c); }
  for (let k = 0; k <= rule.evenings; k++) {
    area = spread(beside, middles, cost).owner;
    if (k === rule.evenings) break;
    const sum = middles.map(() => [0, 0, 0]);
    for (const c of water) { const s = sum[area[c]], [x, y] = spot(c); s[0] += x; s[1] += y; s[2] += 1; }
    middles = sum.map(([sx, sy, n], z) => {
      let best = middles[z], least = Infinity;
      for (const c of water) if (area[c] === z) {
        const [x, y] = spot(c), d = Math.sqrt((x - sx / n) ** 2 + (y - sy / n) ** 2) + 6 * Math.max(0, rule.offLand - off[c]) + 4 * Math.max(0, 5 - edge(c));
        if (d < least) { least = d; best = c; }
      }
      return best;
    });
  }
  const shore = new Map(), common = new Map();
  for (const c of water) for (const n of beside[c]) {
    if (land[n] >= 0) { const at = shore.get(land[n]) ?? Array(count).fill(0); at[area[c]] += 1; shore.set(land[n], at); }
    else if (area[n] > area[c]) { const key = `${area[c]}|${area[n]}`; common.set(key, (common.get(key) ?? 0) + 1); }
  }
  const zones = middles.map((c) => ({ at: /** @type {[number, number]} */ (spot(c).map((v) => v + 0.5)), coasts: [] }));
  coastal.forEach((yes, p) => { if (yes) (shore.get(p) ?? []).forEach((n, z, all) => { if (n >= rule.shoreCells || n === Math.max(...all)) zones[z].coasts.push(p); }); });
  return { frame, zones, links: [...common].filter(([, n]) => n >= rule.join).map(([key]) => /** @type {[number, number]} */ (key.split("|").map(Number))) };
}
