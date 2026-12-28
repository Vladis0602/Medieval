// Polygon geometry for the map: SVG paths, point-in-province hit-testing, shared borders and
// label points. Works on map.json polygons (lists of rings of [lon, lat]; several rings = islands
// or holes, read with the even-odd rule). Pure: no DOM.

/** Format an SVG coordinate (0.1 unit is far below a screen pixel at any planned zoom). */
const num = (v) => (Math.round(v * 10) / 10).toString();

/**
 * SVG path data for a set of rings.
 * @param {number[][][]} rings
 * @param {import("./projection.js").Projection} proj
 */
export function ringsPath(rings, proj) {
  return rings.map((ring) => "M" + ring.map(([lon, lat]) => {
    const [x, y] = proj.toXY(lon, lat);
    return `${num(x)},${num(y)}`;
  }).join("L") + "Z").join("");
}

/**
 * SVG path data for open polylines.
 * @param {number[][][]} lines  each a list of [lon, lat]
 * @param {import("./projection.js").Projection} proj
 */
export function linesPath(lines, proj) {
  return lines.map((line) => "M" + line.map(([lon, lat]) => {
    const [x, y] = proj.toXY(lon, lat);
    return `${num(x)},${num(y)}`;
  }).join("L")).join("");
}

/**
 * Is the point inside the rings (even-odd rule, so holes and islands both work)?
 * @param {number[][][]} rings
 * @param {number} lon
 * @param {number} lat
 */
export function pointInRings(rings, lon, lat) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Bounds of a province's rings: [west, south, east, north] in degrees. */
export function bbox(rings) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/**
 * A hit-tester over the provinces' polygons.
 * @param {any} mapData  parsed map.json
 * @returns {(lon: number, lat: number) => string | null}  province id under the point, or null (sea, off-map)
 */
export function createHitTester(mapData) {
  const items = mapData.provinces.filter((p) => p.polygon?.length).map((p) => ({ id: p.id, rings: p.polygon, box: bbox(p.polygon) }));
  return (lon, lat) => {
    for (const { id, rings, box } of items) {
      if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) continue;
      if (pointInRings(rings, lon, lat)) return id;
    }
    return null;
  };
}

/** Signed area (shoelace, in degrees²); the sign gives the ring direction. */
export function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

/**
 * Where to put a province's name: the centroid of its largest ring if that lies inside the
 * province, otherwise the seat.
 * @param {{lon: number, lat: number, polygon?: number[][][]}} province
 * @returns {[number, number]} [lon, lat]
 */
export function labelPoint(province) {
  const rings = province.polygon ?? [];
  if (!rings.length) return [province.lon, province.lat];
  const ring = rings.reduce((best, r) => (Math.abs(ringArea(r)) > Math.abs(ringArea(best)) ? r : best));
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
  }
  if (a === 0) return [province.lon, province.lat];
  const c = [cx / (3 * a), cy / (3 * a)];
  return pointInRings(rings, c[0], c[1]) ? c : [province.lon, province.lat];
}

const ptKey = ([x, y]) => `${x},${y}`;

/**
 * @typedef {object} Border
 * @property {string} a          province id
 * @property {string|null} b     the province or off-map land on the other side ("offmap:<name>"), null = sea or frame edge
 * @property {number[][][]} lines  polylines of [lon, lat]
 */

/**
 * Every border of every province, grouped by the pair of regions it separates and joined into
 * polylines. Needs shapes whose neighbours share exact vertices (tools/build_shapes.py, D-070).
 * Each shared border appears once (a < b); coasts appear with b = null.
 * @param {any} mapData
 * @returns {Border[]}
 */
export function bordersOf(mapData) {
  /** edge key → {regions, from, to} */
  const edges = new Map();
  const addRings = (region, rings) => {
    for (const ring of rings ?? []) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const kp = ptKey(p), kq = ptKey(q);
        const key = kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
        const e = edges.get(key) ?? { regions: [], p, q };
        e.regions.push(region);
        edges.set(key, e);
      }
    }
  };
  for (const p of mapData.provinces) addRings(p.id, p.polygon);
  for (const [name, rings] of Object.entries(mapData.background?.offMap ?? {})) addRings(`offmap:${name}`, rings);

  /** pair key → segments */
  const groups = new Map();
  const isProvince = (r) => !r.startsWith("offmap:");
  for (const e of edges.values()) {
    // Provinces first, sorted; then off-map land; a lone region borders the sea (null).
    const [a, b = null] = [...e.regions].sort((x, y) => Number(isProvince(y)) - Number(isProvince(x)) || (x < y ? -1 : 1));
    if (!isProvince(a)) continue; // between off-map regions, or an off-map coast
    if (b === a) continue; // a province touching itself across a one-pixel channel: nothing to draw
    const key = `${a}|${b}`;
    if (!groups.has(key)) groups.set(key, { a, b, segs: [] });
    groups.get(key).segs.push([e.p, e.q]);
  }
  return [...groups.values()].map(({ a, b, segs }) => ({ a, b, lines: joinSegments(segs) }));
}

/** Join unordered segments into as few polylines as possible. */
export function joinSegments(segs) {
  const byPoint = new Map();
  segs.forEach((s, i) => {
    for (const end of s) {
      const k = ptKey(end);
      if (!byPoint.has(k)) byPoint.set(k, []);
      byPoint.get(k).push(i);
    }
  });
  const used = new Array(segs.length).fill(false);
  const extend = (line) => {
    for (;;) {
      const tail = line[line.length - 1];
      const next = (byPoint.get(ptKey(tail)) ?? []).find((i) => !used[i]);
      if (next === undefined) return;
      used[next] = true;
      const [p, q] = segs[next];
      line.push(ptKey(p) === ptKey(tail) ? q : p);
    }
  };
  const lines = [];
  segs.forEach(([p, q], i) => {
    if (used[i]) return;
    used[i] = true;
    const line = [p, q];
    extend(line); // forwards from q…
    line.reverse();
    extend(line); // …and backwards from p
    lines.push(line);
  });
  return lines;
}

/**
 * A quick test of what lies inside a shape, for asking about many points: its edges are sorted into rows,
 * so each question looks at a few edges instead of all of them. Same answer as pointInRings.
 * @param {[number, number][][]} rings
 * @returns {(x: number, y: number) => boolean}
 */
export function insideTest(rings) {
  const edges = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]])), ys = edges.map(([p]) => p[1]);
  const top = ys.reduce((a, b) => Math.min(a, b), Infinity), bottom = ys.reduce((a, b) => Math.max(a, b), -Infinity);
  const count = Math.max(1, Math.ceil(edges.length / 4)), high = (bottom - top) / count || 1;
  const row = (y) => Math.min(count - 1, Math.floor((y - top) / high));
  const rows = Array.from({ length: count }, () => []);
  for (const e of edges) for (let i = row(Math.min(e[0][1], e[1][1])); i <= row(Math.max(e[0][1], e[1][1])); i++) rows[i].push(e);
  return (x, y) => {
    if (y < top || y > bottom) return false;
    let inside = false;
    for (const [[ax, ay], [bx, by]] of rows[row(y)]) if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    return inside;
  };
}
