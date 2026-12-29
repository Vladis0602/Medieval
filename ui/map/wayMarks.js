// What a drawn way tells besides its line: which stretches lead through enemy land, where each new day
// finds the army, and where the arrow sits at the end. Pure functions (no DOM), tested in Node; routeLayer.js draws.

import { MS_PER_DAY } from "../../engine/time.js";

/** @typedef {[number, number]} XY  a point in map units */
/** @typedef {{a: string, b: string, f0: number, f1: number, t0: number|null, t1: number|null}} Stretch  a part of one road, and from when to when (game ms) */

/**
 * The roads of a march, one after another.
 * @param {{seat?: string|null, road?: {a: string, b: string, f: number}|null}} from
 * @param {string[]} path  the cities, with or without the one it stands in
 * @param {{a: string, b: string, f: number}|null} [point]  the road point where it ends
 * @param {{now?: number|null, startAt?: number|null, times?: number[]}} [clock]  startAt: when it is at path[0]; times: then at each later city, and at the point
 * @returns {Stretch[]}
 */
export function routeStretches({ seat = null, road = null }, path, point = null, { now = null, startAt = null, times = [] } = {}) {
  const out = [];
  let at = seat, t = now;
  const go = (a, b, f0, f1, until) => { out.push({ a, b, f0, f1, t0: t, t1: until ?? null }); t = until ?? null; };
  let rest = path;
  if (road && path.length) {
    if (path[0] === road.a || path[0] === road.b) go(road.a, road.b, road.f, path[0] === road.b ? 1 : 0, startAt);
    [at, ...rest] = path;
  } else if (path[0] === seat) { rest = path.slice(1); t = startAt ?? now; }
  rest.forEach((city, i) => { go(at, city, 0, 1, times[i]); at = city; });
  if (!point) return out;
  const same = (a, b) => point.a === a && point.b === b;
  if (road && !path.length && (same(road.a, road.b) || same(road.b, road.a))) go(road.a, road.b, road.f, same(road.a, road.b) ? point.f : 1 - point.f, times.at(-1));
  else if (at === point.a) go(point.a, point.b, 0, point.f, times[rest.length]);
  else if (at === point.b) go(point.b, point.a, 0, 1 - point.f, times[rest.length]);
  return out;
}

/**
 * The line of each stretch, cut where a border is crossed: the first half of a road lies in one land, the second in the other.
 * @param {Stretch[]} stretches
 * @param {import("./ways.js").Ways} ways
 * @returns {{province: string, points: XY[]}[]}
 */
export function wayParts(stretches, ways) {
  return stretches.flatMap(({ a, b, f0, f1 }) => {
    const crosses = Math.min(f0, f1) < 0.5 && Math.max(f0, f1) > 0.5;
    return (crosses ? [[f0, 0.5], [0.5, f1]] : [[f0, f1]]).map(([x, y]) => ({ province: (x + y) / 2 < 0.5 ? a : b, points: ways.part(a, b, x, y) }));
  }).filter((p) => p.points.length > 1);
}

/** Where the army is as each new day begins. @returns {{day: number, at: XY}[]} */
export function dayMarks(stretches, ways) {
  const out = [];
  for (const { a, b, f0, f1, t0, t1 } of stretches) {
    if (t0 === null || t1 === null || t1 <= t0) continue;
    for (let d = Math.floor(t0 / MS_PER_DAY) + 1; d * MS_PER_DAY < t1; d++) {
      const at = ways.at(a, b, f0 + ((f1 - f0) * (d * MS_PER_DAY - t0)) / (t1 - t0));
      if (at) out.push({ day: d + 1, at });
    }
  }
  return out;
}

/**
 * A line without its last `length` map units, and the direction it had there.
 * @param {XY[]} points
 * @param {number} length
 * @returns {{points: XY[], tip: XY, angle: number}|null}  angle in degrees; null when nothing is left
 */
export function trimEnd(points, length) {
  let left = length;
  for (let i = points.length - 1; i > 0; i--) {
    const [x, y] = points[i], [u, v] = points[i - 1];
    const d = Math.hypot(x - u, y - v);
    if (d <= left) { left -= d; continue; }
    const tip = /** @type {XY} */ ([x + ((u - x) * left) / d, y + ((v - y) * left) / d]);
    return { points: [...points.slice(0, i), tip], tip, angle: (Math.atan2(y - v, x - u) * 180) / Math.PI };
  }
  return null;
}
