// Rivers that meet a road at a slant are bent a little, so that they pass under it squarely (D-309): then a
// bridge there (bridges.js) forms a cross with the river instead of lying along it. The river gives way, never
// the road: roads are shared, armies walk on them, and their lengths are part of the map. Where a river weaves
// over one road again and again, the needless crossings go. Worked out once per map; the same map always gives
// the same rivers. Pure: no DOM.

import { coastLinks, roadLinks } from "./roads.js";

/** @typedef {[number, number]} XY  a point in map units */
/** @typedef {{x: number, y: number, i: number, square: number, line: number, j: number}} Hit  a crossing: after point i of the river and point j of a road; square: degrees between the two, 90 = a cross */

/** From this angle on (degrees) a crossing looks like one. */
export const SQUARE = 55;
/** Over how much of road and river the angle is taken (map units to each side): about the length of a bridge. */
const REACH = 2.5;
/** How far beside the road a bent river may run, and how far from the crossing it leaves its old bed (map units). */
const BESIDE = [3.2, 4.6], AWAY = [5, 8, 12];
/** Crossings of a river closer together than this along it are bent as one (map units). */
const TOGETHER = 14;
/** Crossings closer than this are one: roads that share a stretch cross together. */
const SAME = 1.5;
/** Old points of the river this few course points from its new crossing go. */
const ROOM = 6;
/** Points nearer to the one before than this only make kinks (map units). */
const KINK = 3.5;
const calmed = (points) => points.reduce((out, p) => { if (!out.length || dist(out.at(-1), p) >= KINK) out.push(p); return out; }, /** @type {XY[]} */ ([]));
/** What each old point beyond a few costs that a new bed leaves out: long stretches keep their windings. */
const STRAIGHT = 0.8;
/** The river keeps this far from the towns (map units). */
const TOWN = 5;
/** A bend that costs at most this much more than no crossing trouble at all needs no better one. */
const FINE = 0.6;
const CELL = 20;
const DEG = 180 / Math.PI;

const dist = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1]; return Math.sqrt(x * x + y * y); };
const mid = (a, b) => /** @type {XY} */ ([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);

/** A river as it is drawn, in short straight steps: the same curves as roundPath() in waters.js. @param {XY[]} p @returns {XY[]} */
export function roundCourse(p) {
  const n = p.length, points = [p[0]];
  for (let i = 1, from = p[0]; i < n - 1; i++) {
    const to = i === n - 2 ? p[n - 1] : mid(p[i], p[i + 1]);
    for (const t of [1 / 3, 2 / 3, 1]) points.push(/** @type {XY} */ ([0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * p[i][k] + t * t * to[k])));
    from = to;
  }
  if (n === 2) points.push(p[1]);
  return points;
}

/** The roads and coast roads as lines, without their ferries. @returns {XY[][]} */
export const dryRoads = (model) => [
  ...roadLinks(model.mapData).flatMap(({ a, b }) => {
    const shares = [0, ...model.ways.wet(a, b).flat(), 1];
    return shares.flatMap((from, i) => (i % 2 || shares[i + 1] - from < 0.01 ? [] : [model.ways.part(a, b, from, shares[i + 1])]));
  }),
  ...coastLinks(model.mapData).map(({ a, b }) => model.ways.part(a, b, 0, 0.5)),
];

/** The point `far` along a line from p, which lies between its points i and i + 1; forwards or back. */
function along(line, i, p, far, step) {
  let at = p, left = far;
  for (let k = step > 0 ? i + 1 : i; k >= 0 && k < line.length; k += step) {
    const d = dist(at, line[k]);
    if (d >= left) return { at: /** @type {XY} */ ([at[0] + ((line[k][0] - at[0]) * left) / d, at[1] + ((line[k][1] - at[1]) * left) / d]), i: step > 0 ? k - 1 : k };
    left -= d;
    at = line[k];
  }
  return { at, i: step > 0 ? line.length - 1 : 0, end: true };
}
/** Which way a line runs at a point, as a unit vector over REACH to both sides. */
function heading(line, i, p) {
  const a = along(line, i, p, REACH, -1).at, b = along(line, i, p, REACH, 1).at, d = dist(a, b) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}

/** The same in degrees. */
export const headingAt = (line, i, p) => { const [h, v] = heading(line, i, p); return Math.atan2(v, h) * DEG; };

/** Finds the crossings of a river with the roads. @param {XY[][]} roads @returns {(course: XY[]) => Hit[]} */
export function crossingFinder(roads) {
  const cells = new Map(), at = (v) => Math.floor(v / CELL);
  const eachCell = (a, b, f) => {
    for (let i = at(Math.min(a[0], b[0])); i <= at(Math.max(a[0], b[0])); i++) for (let j = at(Math.min(a[1], b[1])); j <= at(Math.max(a[1], b[1])); j++) f(i * 100000 + j);
  };
  roads.forEach((road, line) => { for (let j = 1; j < road.length; j++) eachCell(road[j - 1], road[j], (k) => { const there = cells.get(k); if (there) there.push([line, j - 1]); else cells.set(k, [[line, j - 1]]); }); });
  return (course) => {
    const out = /** @type {Hit[]} */ ([]);
    for (let i = 0; i + 1 < course.length; i++) {
      const [ax, ay] = course[i], [bx, by] = course[i + 1], rx = bx - ax, ry = by - ay, here = [], one = at(ax) === at(bx) && at(ay) === at(by);
      let seen = one ? cells.get(at(ax) * 100000 + at(ay)) : null;
      if (one && !seen) continue;
      if (!one) { seen = new Set(); eachCell(course[i], course[i + 1], (k) => { for (const s of cells.get(k) ?? []) seen.add(s); }); }
      for (const [line, j] of seen) {
        const c = roads[line][j], d = roads[line][j + 1], cx = c[0], cy = c[1], dx = d[0], dy = d[1];
        if ((cx < ax && cx < bx && dx < ax && dx < bx) || (cx > ax && cx > bx && dx > ax && dx > bx) || (cy < ay && cy < by && dy < ay && dy < by) || (cy > ay && cy > by && dy > ay && dy > by)) continue;
        const sx = dx - cx, sy = dy - cy, det = rx * sy - ry * sx;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((cx - ax) * sy - (cy - ay) * sx) / det, u = ((cx - ax) * ry - (cy - ay) * rx) / det;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const p = /** @type {XY} */ ([ax + rx * t, ay + ry * t]);
        const [h, v] = heading(course, i, p), [q, w] = heading(roads[line], j, p);
        here.push({ x: p[0], y: p[1], t, i, line, j, square: Math.asin(Math.min(1, Math.abs(h * w - v * q))) * DEG });
      }
      // A point of the river right on the road is found from both sides, but is one crossing.
      for (const h of here.sort((a, b) => a.t - b.t)) if (!out.some((o, k) => k >= out.length - 4 && o.line === h.line && Math.abs(o.x - h.x) + Math.abs(o.y - h.y) < 0.01)) out.push(h);
    }
    return out;
  };
}

/** The same place counts once, by its worst angle. @param {Hit[]} hits */
function places(hits) {
  const out = /** @type {Hit[]} */ ([]);
  for (const h of hits) {
    const same = out.findIndex((o) => Math.hypot(o.x - h.x, o.y - h.y) < SAME);
    if (same < 0) out.push(h); else if (h.square < out[same].square) out[same] = h;
  }
  return out;
}
/** How bad crossings look: each counts a little, a slanting one much more. */
const cost = (hits) => places(hits).reduce((s, h) => s + 1 + (h.square < SQUARE ? 2 + (SQUARE - h.square) / 10 : 0), 0);

/** The point of a road nearest to p, looked for around its stretch j; how far it is and on which side of the road p lies. */
function beside(road, j, p) {
  let best = { d: Infinity, side: 1, at: road[j], k: j };
  for (let k = Math.max(0, j - 8); k < Math.min(road.length - 1, j + 9); k++) {
    const [a, b] = [road[k], road[k + 1]], l = dist(a, b) ** 2 || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
    const at = /** @type {XY} */ ([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]), d = dist(at, p);
    if (d < best.d) best = { d, at, k, side: Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) || 1 };
  }
  return best;
}

/**
 * New beds for a river around some crossings of one road: from course point `from` to `to`, square over the road at
 * a hit, or past it. `old` are the river's points there: over a long stretch they stay, but on their side of the road.
 */
function* beds(course, road, hits, from, to, old) {
  const start = beside(road, hits[0].j, course[from]).side, end = beside(road, hits.at(-1).j, course[to]).side;
  const off = (at, i, way) => { const [h, v] = heading(road, i, at); return /** @type {XY} */ ([at[0] - v * way, at[1] + h * way]); };
  // Which way the river goes along the road.
  const middle = hits[hits.length >> 1], [h, v] = heading(road, middle.j, [middle.x, middle.y]);
  const run = (course[to][0] - course[from][0]) * h + (course[to][1] - course[from][1]) * v >= 0 ? 1 : -1;
  /** The old points between two course points, none nearer to the road than c or on its other side. */
  const kept = (a, b, side, c) => calmed(old.filter((o) => o.i > a && o.i < b).map((o) => {
    const near = beside(road, middle.j, o.p);
    return near.side === side && near.d >= c ? o.p : off(near.at, near.k, side * c);
  }));
  for (const c of BESIDE) for (const hit of hits) {
    const x = /** @type {XY} */ ([hit.x, hit.y]);
    if (start === end) { yield kept(from, to, start, c); yield [off(x, hit.j, start * c)]; continue; }
    for (const slide of [0, 2, -2, 4, -4]) {
      const over = along(road, hit.j, x, Math.abs(slide), slide * run < 0 ? -1 : 1);
      const i = Math.max(0, Math.min(road.length - 2, over.i)), p = over.at;
      if (over.end) continue;
      const before = along(road, i, p, 2, -run), after = along(road, i, p, 2, run), on = (o) => Math.max(0, Math.min(road.length - 2, o.i));
      if (hits.length > 1) yield [...kept(from, hit.i - ROOM, start, c), off(p, i, start * c), off(p, i, start * 0.6), off(p, i, end * 0.6), off(p, i, end * c), ...kept(hit.i + ROOM, to, end, c)];
      // Straight over the road, with the bed coming from and leaving on its old side.
      yield [off(p, i, start * c), off(p, i, start * 0.6), off(p, i, end * 0.6), off(p, i, end * c)];
      yield [off(before.at, on(before), start * c), off(p, i, start * c * 0.8), off(p, i, start * 0.6), off(p, i, end * 0.6), off(p, i, end * c * 0.8), off(after.at, on(after), end * c)];
    }
  }
}

/**
 * One river, bent where it slants over a road.
 * @param {XY[]} river  as map.json has it, in map units
 * @param {XY[][]} roads
 * @param {ReturnType<typeof crossingFinder>} find
 * @param {(p: XY) => boolean} allowed  may a river run here?
 * @returns {XY[]}
 */
export function bentRiver(river, roads, find, allowed) {
  // Long rivers a stretch at a time, each reaching back into the one before.
  let line = river;
  for (let s = 0; s === 0 || s + OVERLAP < line.length;) {
    const bent = bentStretch(line.slice(s, s + STRETCH), roads, find, allowed), end = s + STRETCH >= line.length;
    line = [...line.slice(0, s), ...bent, ...line.slice(s + STRETCH)];
    if (end) break;
    s += bent.length - OVERLAP;
  }
  return line;
}
function bentStretch(river, roads, find, allowed) {
  let line = river;
  const tried = new Set();
  for (let round = 0; round < 400; round++) {
    const course = roundCourse(line), hits = find(course), sums = [0];
    for (let i = 1; i < course.length; i++) sums.push(sums[i - 1] + dist(course[i - 1], course[i]));
    const far = (a, b) => Math.abs(sums[a.i] - sums[b.i]);
    const key = (h) => `${h.x.toFixed(0)},${h.y.toFixed(0)},${h.line}`;
    const bad = hits.find((h) => !tried.has(key(h)) && (h.square < SQUARE || hits.some((o) => o !== h && o.line === h.line && far(o, h) < TOGETHER)));
    if (!bad) return line;
    tried.add(key(bad));
    // The crossings of that road close by belong together.
    const all = hits.filter((h) => h.line === bad.line), k = all.indexOf(bad);
    let a = k, b = k;
    while (a > 0 && far(all[a - 1], all[a]) < TOGETHER) a--;
    while (b < all.length - 1 && far(all[b], all[b + 1]) < TOGETHER) b++;
    let best = null;
    for (const [first, last] of a === b ? [[a, b]] : [[a, b], [k, k]]) for (const away of AWAY) {
      // Point 3i of the course is where the curve around point i ends; the bend replaces what lies between two of the old points.
      let from = all[first].i, to = all[last].i + 1;
      while (from > 0 && sums[all[first].i] - sums[from] < away) from--;
      while (to < course.length - 1 && sums[to] - sums[all[last].i] < away) to++;
      const p = Math.floor(from / 3), q = Math.min(line.length - 1, Math.ceil(to / 3) + 1);
      const lo = Math.max(0, p - 5), hi = Math.min(line.length, q + 6);
      const old = find(roundCourse(line.slice(lo, hi))), was = cost(old);
      // What stays of it when this place is as good as can be.
      const group = all.slice(first, last + 1), rest = cost(old.filter((o) => group.every((g) => Math.hypot(g.x - o.x, g.y - o.y) >= SAME))) + (group.length % 2);
      if (best && was - best.gain <= rest + FINE) break;
      const bends = line.slice(p + 1, q).map((at, k) => ({ p: at, i: 3 * (p + 1 + k) }));
      for (const bed of beds(course, roads[bad.line], group, from, to, bends)) {
        const next = [...line.slice(lo, p + 1), ...bed, ...line.slice(q, hi)], c = cost(find(roundCourse(next))) + Math.max(0, bends.length - bed.length - 4) * STRAIGHT + wind(next.slice(Math.max(0, p - lo - 1), p - lo + bed.length + 3));
        if (was - c > (best?.gain ?? 0.5) && bed.every(allowed)) best = { gain: was - c, line: [...line.slice(0, p + 1), ...bed, ...line.slice(q)] };
      }
    }
    if (best) line = best.line;
  }
  return line;
}
/** Sharp turns look unlike a river: what they cost. */
function wind(p) {
  let sum = 0;
  for (let i = 2; i < p.length; i++) {
    const t = Math.abs(Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]) - Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0])), turn = Math.min(t, 2 * Math.PI - t) * DEG;
    if (turn > 80) sum += (turn - 80) / 25;
  }
  return sum;
}

/** Points of a river bent at a time, and how many of them again with the next. */
const STRETCH = 48, OVERLAP = 14;

/** How near a river's end lies to another river that it flows into (map units). */
const MOUTH = 1.5;
/** The point of a course nearest to p. */
function nearestOn(course, p) {
  let best = { d: Infinity, at: p };
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1], b = course[i], l = dist(a, b) ** 2 || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
    const at = /** @type {XY} */ ([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]), d = dist(at, p);
    if (d < best.d) best = { d, at };
  }
  return best;
}
/** Rivers that flowed into another still do when that one has moved. @param {XY[][]} before @param {XY[][]} after @returns {XY[][]} */
export function joined(before, after) {
  const was = before.map(roundCourse), now = after.map(roundCourse);
  const reach = (line, i, end) => {
    const k = was.findIndex((c, j) => j !== i && nearestOn(c, end).d < MOUTH), { d, at } = k < 0 ? { d: 0, at: end } : nearestOn(now[k], end);
    return d > 0.3 && d < 4 * MOUTH ? [at] : [];
  };
  return after.map((line, i) => [...reach(line, i, line[0]), ...line, ...reach(line, i, line.at(-1))]);
}

/** By map data: what was worked out for it beforehand. @type {WeakMap<any, any>} */
const kept = new WeakMap();
/** Give a map the rivers of its rivers.json (host/loadGame.js loadRivers). @param {any} mapData @param {any} file */
export function keepRivers(mapData, file) { if (file) kept.set(mapData, file); }

/** Changes with anything in the map: rivers worked out for another state of it are not used (FNV-1a). @param {any} mapData */
export function riversKey(mapData) {
  const text = JSON.stringify(mapData);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}
const EXACT = 100;
/** What rivers.json holds: each line as x, y, x, y … in hundredths of a map unit. @param {any} model */
export const riversFile = (model) => ({ key: riversKey(model.mapData), rivers: drawnRivers(model).map((r) => r.lines.map((l) => l.flatMap((p) => p.map((v) => Math.round(v * EXACT))))) });
/** @returns {XY[][][]|null} */
function fromFile(model) {
  const file = kept.get(model.mapData);
  if (!file || file.key !== riversKey(model.mapData)) return null;
  return file.rivers.map((lines) => lines.map((l) => Array.from({ length: l.length / 2 }, (_, i) => /** @type {XY} */ ([l[2 * i] / EXACT, l[2 * i + 1] / EXACT]))));
}

/** By map: its rivers. @type {WeakMap<any, any[]>} */
const known = new WeakMap();

/**
 * The rivers of a map as they are drawn: in map units, bent where they slant over a road.
 * @param {any} model  mapSvg.js createMapModel()
 * @returns {{name: string, size: number, lines: XY[][]}[]}
 */
export function drawnRivers(model) {
  const have = known.get(model);
  if (have) return have;
  const ready = fromFile(model);
  const out = ready ? (model.mapData.waters?.rivers ?? []).map((r, i) => ({ name: r.name, size: r.size, lines: ready[i] })) : bentRivers(model);
  known.set(model, out);
  return out;
}
/** The same, worked out: about 0.3 s for All Europe. */
function bentRivers(model) {
  const roads = dryRoads(model), find = crossingFinder(roads), seats = model.mapData.provinces.map((p) => model.proj.toXY(p.lon, p.lat));
  const lakes = (model.mapData.waters?.lakes ?? []).map((l) => l.ring.map(([x, y]) => model.proj.toXY(x, y))).map((r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))]);
  const allowed = (p) => seats.every((s) => dist(s, p) >= TOWN) && !lakes.some((b) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]) && model.hitTest(...model.proj.toLonLat(p[0], p[1])) !== null;
  const rivers = model.mapData.waters?.rivers ?? [], old = rivers.flatMap((r) => r.lines.map((l) => l.map(([x, y]) => model.proj.toXY(x, y))));
  const lines = joined(old, old.map((l) => bentRiver(l, roads, find, allowed)));
  return rivers.map((r) => ({ name: r.name, size: r.size, lines: lines.splice(0, r.lines.length) }));
}
