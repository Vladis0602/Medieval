// Route editor (D-278): measuring lines of [lon, lat] points in km, as tools/forks.py and tools/untangle.py do.
// Pure functions, no DOM.

/** @typedef {[number, number]} LonLat */
/** @typedef {LonLat[]} Line */

const RAD = Math.PI / 180;
/** Km per degree of latitude, as in the map tools. */
export const KM_DEG = 111.2;
/** Nearer than this is one line (forks.py SAME_KM). */
const SAME_KM = 0.8;

/** Km between two points. @param {LonLat} p @param {LonLat} q */
export const dist = (p, q) => Math.hypot((p[0] - q[0]) * KM_DEG * Math.cos((p[1] + q[1]) / 2 * RAD), (p[1] - q[1]) * KM_DEG);
/** @param {Line} line */
export const kmOf = (line) => line.reduce((sum, p, i) => (i ? sum + dist(line[i - 1], p) : 0), 0);
/** Three decimals, as map.json has them. @param {LonLat} p @returns {LonLat} */
export const round3 = ([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
export const samePoint = (p, q) => p[0] === q[0] && p[1] === q[1];

/** The point s km along a line, and the segment it is on. @param {Line} line @param {number} s @returns {{at: LonLat, i: number}} */
export function atKm(line, s) {
  let left = s;
  for (let i = 0; i < line.length - 1; i++) {
    const [p, q] = [line[i], line[i + 1]], d = dist(p, q);
    if (left <= d && d) return { at: [p[0] + (q[0] - p[0]) * left / d, p[1] + (q[1] - p[1]) * left / d], i };
    left -= d;
  }
  return { at: [...line.at(-1)], i: line.length - 2 };
}

/** How far a point is from a line, how far along it that is, and on which segment. @param {LonLat} p @param {Line} line */
export function nearest(p, line) {
  const kx = KM_DEG * Math.cos(p[1] * RAD);
  let best = { km: Infinity, along: 0, i: 0 }, done = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i][0] - p[0]) * kx, ay = (line[i][1] - p[1]) * KM_DEG, dx = (line[i + 1][0] - p[0]) * kx - ax, dy = (line[i + 1][1] - p[1]) * KM_DEG - ay;
    const n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0;
    const km = Math.hypot(ax + dx * t, ay + dy * t), long = Math.sqrt(n);
    if (km < best.km) best = { km, along: done + long * t, i };
    done += long;
  }
  return best;
}

/** How far along A, from their common start, two lines are one (forks.py `shared`). @param {Line} A @param {Line} B */
export function sharedKm(A, B) {
  let i = 0;
  while (i + 1 < Math.min(A.length, B.length) && samePoint(A[i + 1], B[i + 1])) i++;
  let s = Math.floor(kmOf(A.slice(0, i + 1)));
  const end = kmOf(A);
  while (s + 1 <= end && nearest(atKm(A, s + 1).at, B).km < SAME_KM * (s < 1 ? 0.35 : 1)) s++;
  return s > 3 ? s : 0;
}

/** Fewer points, none of the old line further than `km` away (Douglas-Peucker). `keep`: points that stay. @param {Line} line @param {number} km @param {LonLat[]} [keep] */
export function thinned(line, km, keep = []) {
  const stay = new Set([0, line.length - 1]);
  line.forEach((p, i) => { if (keep.some((k) => samePoint(k, p))) stay.add(i); });
  const fixed = [...stay].sort((a, b) => a - b);
  const split = (a, b) => {
    let far = km, at = -1;
    for (let i = a + 1; i < b; i++) { const d = nearest(line[i], [line[a], line[b]]).km; if (d > far) { far = d; at = i; } }
    if (at < 0) return;
    stay.add(at); split(a, at); split(at, b);
  };
  for (let k = 1; k < fixed.length; k++) split(fixed[k - 1], fixed[k]);
  return line.filter((_, i) => stay.has(i));
}

const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

/** Where line a cuts line b (untangle.py `cuts`). @param {Line} a @param {Line} b @returns {LonLat[]} */
export function cuts(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const p = a[i - 1], q = a[i], r = b[j - 1], s = b[j];
    if (Math.max(p[0], q[0]) < Math.min(r[0], s[0]) || Math.max(r[0], s[0]) < Math.min(p[0], q[0]) || Math.max(p[1], q[1]) < Math.min(r[1], s[1]) || Math.max(r[1], s[1]) < Math.min(p[1], q[1])) continue;
    const d3 = side(r, s, p), d4 = side(r, s, q);
    if (side(p, q, r) * side(p, q, s) < -1e-15 && d3 * d4 < -1e-15) { const f = d3 / (d3 - d4); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
  }
  return out;
}

// ---- Two routes from one place that are too close (forks.py `closeness`) ----
const SPREAD = 0.42, LOOK_KM = [20, 40], SHARE = 0.6, SHORT_KM = 18, APART_KM = 6, STEP_KM = 3;

/** 0 for two routes from one place that are well apart, else how badly they aren't. @param {Line} A @param {Line} B */
export function closeness(A, B) {
  if (kmOf(A) > kmOf(B)) [A, B] = [B, A];
  const f = sharedKm(A, B), end = kmOf(A), left = end - f;
  if (left < SHORT_KM) return 0;
  const off = (s) => nearest(atKm(A, s).at, B).km;
  let bad = 0, look = 0;
  for (look of [...new Set(LOOK_KM.map((k) => Math.min(k, SHARE * left)))].sort((x, y) => x - y)) {
    const d = off(f + look);
    if (d < SPREAD * look) bad += look - d / SPREAD;
  }
  for (let s = f + look + STEP_KM; s < end;) {
    const d = off(s);
    if (d < APART_KM) { bad += STEP_KM; s += STEP_KM; } else s += STEP_KM * Math.max(1, Math.ceil((d - APART_KM) / STEP_KM));
  }
  return bad;
}
