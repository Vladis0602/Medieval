// Roads on the map (M5, D-097): the straight lines between the seats of neighbouring provinces,
// where armies march and can stop to hold a road. Pure functions (no DOM), tested in Node; the
// base map draws the lines once (mapSvg.js) and mapView.js uses roadAt to aim at a point on one.
//
// A road point is {a, b, f}: f is the share of the way from a's seat to b's seat. The engine
// measures f by marching time, the map by distance on the line; both go from 0 at a to 1 at b,
// so a point is drawn and aimed at the same share of the line.

/** Ends of a road this close to a seat (share of the line) count as the city, not the road. */
export const ROAD_END = 0.12;

/**
 * Every road once (a < b), with its kind of link (land, pass, strait).
 * @param {{provinces: {id: string, neighbors: {id: string, link: string}[]}[]}} mapData
 * @returns {{a: string, b: string, link: string}[]}
 */
export function roadLinks(mapData) {
  const out = [];
  for (const p of mapData.provinces) {
    for (const n of p.neighbors ?? []) if (p.id < n.id) out.push({ a: p.id, b: n.id, link: n.link });
  }
  return out;
}

/**
 * Where a road point is on the map, in map units.
 * @param {Record<string, [number, number]>} seats
 * @param {{a: string, b: string, f: number}} p
 * @returns {[number, number]|null}
 */
export function pointXY(seats, p) {
  const pa = seats[p.a], pb = seats[p.b];
  if (!pa || !pb) return null;
  return [pa[0] + (pb[0] - pa[0]) * p.f, pa[1] + (pb[1] - pa[1]) * p.f];
}

/**
 * The road point under a screen point, or null: the nearest road within `radius` px, away from
 * its two cities (they are aimed at as provinces).
 * @param {{a: string, b: string}[]} links
 * @param {Record<string, [number, number]>} seats
 * @param {(x: number, y: number) => [number, number]} toScreen  map units → box px
 * @param {number} sx
 * @param {number} sy
 * @param {number} radius  px
 * @returns {{a: string, b: string, f: number}|null}
 */
export function roadAt(links, seats, toScreen, sx, sy, radius) {
  let best = null;
  let bestD = radius;
  for (const { a, b } of links) {
    if (!seats[a] || !seats[b]) continue;
    const [ax, ay] = toScreen(...seats[a]);
    const [bx, by] = toScreen(...seats[b]);
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) continue;
    const f = ((sx - ax) * dx + (sy - ay) * dy) / len2;
    if (f < ROAD_END || f > 1 - ROAD_END) continue;
    const d = Math.hypot(ax + dx * f - sx, ay + dy * f - sy);
    if (d <= bestD) { best = { a, b, f: Math.round(f * 1000) / 1000 }; bestD = d; }
  }
  return best;
}

/** "prov_a|prov_b|0.42": a road point as a button's data value, and back. */
export const roadKey = (p) => `${p.a}|${p.b}|${p.f}`;
export function parseRoadKey(s) {
  const [a, b, f] = String(s).split("|");
  const n = Number(f);
  return a && b && Number.isFinite(n) ? { a, b, f: n } : null;
}

/** A march target for the engine's Move order: a province, or a road point. */
export function targetPayload(target) {
  return target.road ? { provinceId: target.road.a, toward: target.road.b, frac: target.road.f } : { provinceId: target.province };
}
