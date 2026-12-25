// The lines the roads follow on the map (D-204): straight from seat to seat, or bent where that would
// cross water (map.json `ways`, made by tools/build_ways.py). Pure functions (no DOM), tested in Node.
// The engine knows only distances: a share f of a road is drawn at the same share of the line's length.

/** @typedef {[number, number]} XY  a point in map units */
/**
 * @typedef {object} Ways
 * @property {(a: string, b: string) => XY[]|null} line  from a's seat to b's, both included; null for unknown places
 * @property {(a: string, b: string, f: number) => XY|null} at  the point a share f of the way from a to b
 * @property {(a: string, b: string, f0: number, f1: number) => XY[]} part  the stretch between two shares, backwards if f1 < f0
 * @property {(a: string, b: string) => [number, number][]} wet  the shares from a to b that lie on water
 */

const lerp = ([x, y], [u, v], f) => /** @type {XY} */ ([x + (u - x) * f, y + (v - y) * f]);

/**
 * @param {Record<string, XY>} seats
 * @param {{mapData: any, proj: any}|null} [model]  without it every road is straight
 * @returns {Ways}
 */
export function createWays(seats, model = null) {
  const bent = model?.mapData.ways ?? {};
  /** Lines by "a|b", with the length up to each point. @type {Map<string, {pts: XY[], sum: number[]}|null>} */
  const known = new Map();
  const get = (a, b) => {
    const key = `${a}|${b}`;
    if (known.has(key)) return known.get(key);
    let out = null;
    if (seats[a] && seats[b]) {
      const via = (bent[key]?.via ?? bent[`${b}|${a}`]?.via.toReversed() ?? []).map(([lon, lat]) => model.proj.toXY(lon, lat));
      const pts = [seats[a], ...via, seats[b]];
      const sum = [0];
      for (let i = 1; i < pts.length; i++) sum.push(sum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      out = { pts, sum };
    }
    known.set(key, out);
    return out;
  };
  /** The point at a share, and the index of the first point after it. */
  const spot = ({ pts, sum }, f) => {
    if (pts.length === 2) return { xy: lerp(pts[0], pts[1], f), next: 1 };
    const go = Math.max(0, Math.min(1, f)) * sum.at(-1);
    let i = 1;
    while (i < pts.length - 1 && sum[i] < go) i++;
    return { xy: lerp(pts[i - 1], pts[i], (go - sum[i - 1]) / (sum[i] - sum[i - 1] || 1)), next: i };
  };
  return {
    line: (a, b) => get(a, b)?.pts ?? null,
    at: (a, b, f) => { const w = get(a, b); return w && spot(w, f).xy; },
    part(a, b, f0, f1) {
      if (f1 < f0) return this.part(a, b, f1, f0).reverse();
      const w = get(a, b);
      if (!w) return [];
      const from = spot(w, f0), to = spot(w, f1);
      return [from.xy, ...w.pts.slice(from.next, to.next), to.xy];
    },
    wet: (a, b) => /** @type {[number, number][]} */ (bent[`${a}|${b}`]?.wet ?? (bent[`${b}|${a}`]?.wet ?? []).map(([x, y]) => [1 - y, 1 - x]).reverse()),
  };
}

/** Do two places share a road? Lines of a route bend only there. */
const samePair = (r, a, b) => (r.a === a && r.b === b) || (r.a === b && r.b === a);

/**
 * The line of a march over land.
 * @param {Ways} ways
 * @param {Record<string, XY>} seats
 * @param {{seat?: string|null, road?: {a: string, b: string, f: number}|null}} from  a city, or a point on a road
 * @param {string[]} path  the cities it comes to, in order
 * @param {{a: string, b: string, f: number}|null} [point]  the road point where it ends, if any
 * @returns {XY[]}
 */
export function marchLine(ways, seats, from, path, point = null) {
  const out = [];
  const add = (line) => { for (const p of line) if (!out.length || out.at(-1)[0] !== p[0] || out.at(-1)[1] !== p[1]) out.push(p); };
  let { seat = null, road = null } = from;
  if (road) add([ways.at(road.a, road.b, road.f)].filter(Boolean));
  else if (seats[seat]) add([seats[seat]]);
  for (const next of path) {
    if (road && (next === road.a || next === road.b)) add(ways.part(road.a, road.b, road.f, next === road.b ? 1 : 0));
    else add((seat && ways.line(seat, next)) || [seats[next]].filter(Boolean));
    seat = next;
    road = null;
  }
  if (point) {
    if (road && samePair(road, point.a, point.b)) add(ways.part(road.a, road.b, road.f, road.a === point.a ? point.f : 1 - point.f));
    else if (seat === point.a || seat === point.b) add(ways.part(point.a, point.b, seat === point.a ? 0 : 1, point.f));
    else add([ways.at(point.a, point.b, point.f)].filter(Boolean));
  }
  return out;
}
