// The landmark lakes and rivers of a map (D-254; map.json `waters`, made by tools/import_waters.py), with
// their names. Only drawn: the rules know neither. They never change, so they are part of the base map.
// Pure: no DOM.

import { esc } from "../html.js";
import { ringArea } from "./geometry.js";

const INK = "#4f7f84", RIVER = "#6d9a9d";
/** Width of a river (map units) by its size: they grow with the map, like the land. */
const RIVER_WIDTH = { 1: 1.4, 2: 0.85 };
/** Size of the names (map units), the most they take on screen (px), and from which zoom they can be read (px per map unit). */
const NAME = 4.6, NAME_PX = 15;
export const WATER_NAMES_PPU = 2.2;
/** Their size at a zoom, in map units: up close they stop growing. */
export const waterNameSize = (ppu) => Math.min(NAME, NAME_PX / ppu);
/** Average width of a letter as a share of the font size. */
const GLYPH = 0.5;
/** A long river is named again after this many map units. */
const NAME_EVERY = 260;
/** Lakes smaller than this (km²) are drawn without a name (D-261). */
const LAKE_NAMED_KM2 = 430;
/** And one waits for its name until it is this long on the map, as a share of the name. */
const LAKE_FITS = 1;
const KM_PER_DEGREE = 111.2;
/** How much a stretch may wind to be written on. */
const MOST_TURN = 3;

const of = (model) => ({ lakes: model.mapData.waters?.lakes ?? [], rivers: model.mapData.waters?.rivers ?? [] });

/** Path data through the middles between the points, so that banks and bends are round. */
function roundPath(points, closed) {
  const mid = (a, b) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`, at = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const n = points.length;
  if (closed) return `M${mid(points[n - 1], points[0])}${points.map((p, i) => `Q${at(p)} ${mid(p, points[(i + 1) % n])}`).join("")}Z`;
  return `M${at(points[0])}${points.slice(1, -1).map((p, i) => `Q${at(p)} ${i === n - 3 ? at(points[n - 1]) : mid(p, points[i + 2])}`).join("")}${n === 2 ? `L${at(points[1])}` : ""}`;
}

/** Longest piece of a river drawn as one element (points): long ones are cut, so only what is in view is drawn. */
const PIECE = 60;
const pieces = (line) => Array.from({ length: Math.ceil((line.length - 1) / PIECE) }, (_, i) => line.slice(i * PIECE, (i + 1) * PIECE + 1));
/** x0 y0 x1 y1 of points. */
const boxOf = (points) => points.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [Infinity, Infinity, -Infinity, -Infinity]);
/** `data-box` in map units, for inView.js. */
const boxed = (points) => `data-box="${boxOf(points).map((v) => v.toFixed(1)).join(" ")}"`;

/** Lakes and rivers; those out of view are left out (inView.js). */
export function waterMarks(model, sea) {
  const { lakes, rivers } = of(model), xy = (line) => line.map(([x, y]) => model.proj.toXY(x, y));
  return rivers.map((r) => `<g class="river" stroke-width="${RIVER_WIDTH[r.size] ?? RIVER_WIDTH[2]}" fill="none" stroke="${RIVER}">${r.lines.flatMap((l) => pieces(xy(l))).map((l) => `<path ${boxed(l)} d="${roundPath(l, false)}"/>`).join("")}</g>`).join("")
    + lakes.map((l) => { const ring = xy(l.ring); return `<path class="lake" ${boxed(ring)} d="${roundPath(ring, true)}" fill="${sea}" stroke="${INK}" stroke-width="0.7"/>`; }).join("");
}

/** The rivers as they are drawn, bends included, in map units with their width there. @returns {{width: number, points: [number, number][]}[]} */
export function riverCourses(model) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return of(model).rivers.flatMap((r) => r.lines.flatMap((l) => pieces(l.map(([x, y]) => model.proj.toXY(x, y)))).map((p) => {
    const n = p.length, points = [p[0]];
    // The same curves as roundPath(), in short straight steps.
    for (let i = 1, from = p[0]; i < n - 1; i++) {
      const to = i === n - 2 ? p[n - 1] : mid(p[i], p[i + 1]);
      for (const t of [1 / 3, 2 / 3, 1]) points.push([0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * p[i][k] + t * t * to[k]));
      from = to;
    }
    if (n === 2) points.push(p[1]);
    return { width: RIVER_WIDTH[r.size] ?? RIVER_WIDTH[2], points };
  }));
}

/** Points every `step` along a line, each the middle of its neighbours: a calm line to write on. */
function calm(points, step = 3, reach = 5) {
  const even = [points[0]];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1];
    const [u, v] = points[i];
    let d = Math.hypot(u - x, v - y);
    while (d >= left) {
      x += (u - x) * left / d; y += (v - y) * left / d; d -= left;
      even.push([x, y]); left = step;
    }
    left -= d;
  }
  return even.map((_, i) => {
    const near = even.slice(Math.max(0, i - reach), i + reach + 1);
    return [0, 1].map((k) => near.reduce((s, p) => s + p[k], 0) / near.length);
  });
}

const touches = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Stretches of a river its name can be written on, left to right: for every part of a long river a list, the
 * straightest first. They never change; which one is taken depends on what lies there at a zoom.
 * @param {[number, number][]} points  the river in map units
 * @param {string} name
 * @returns {[number, number][][][]}
 */
export function riverStretches(points, name) {
  const step = 3, line = calm(points, step), need = Math.ceil((name.length * GLYPH * NAME + 10) / step), out = [];
  const parts = Math.max(1, Math.round((line.length * step) / NAME_EVERY)), size = Math.floor(line.length / parts);
  for (let part = 0; part < parts; part++) {
    const found = [];
    for (let i = part * size; i + need < (part + 1) * size; i++) {
      const w = line.slice(i, i + need + 1);
      let turn = 0;
      for (let k = 2; k < w.length; k++) {
        const a = Math.atan2(w[k][1] - w[k - 1][1], w[k][0] - w[k - 1][0]) - Math.atan2(w[k - 1][1] - w[k - 2][1], w[k - 1][0] - w[k - 2][0]);
        turn += Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      }
      const cost = turn + (Math.abs(w.at(-1)[1] - w[0][1]) / (need * step)) * 0.6;
      if (cost < MOST_TURN) found.push({ cost, w: w[0][0] <= w.at(-1)[0] ? w : w.toReversed() });
    }
    if (found.length) out.push(found.sort((a, b) => a.cost - b.cost).map((f) => f.w));
  }
  return out;
}

/** The room the letters take along a line, as small boxes: the text stands over the line, in its middle. */
export function letterBoxes(line, name, size) {
  const half = (name.length * GLYPH * size) / 2 + size * 0.3, long = line.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
  const out = [];
  let at = 0;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]], d = Math.hypot(bx - ax, by - ay) || 1;
    // Points close enough that no letter slips between two boxes.
    for (let s = 0; s < d; s += size * 0.45) {
      if (Math.abs(at + s - long / 2) > half) continue;
      const x = ax + ((bx - ax) * s) / d + ((by - ay) / d) * size * 0.55, y = ay + ((by - ay) * s) / d - ((bx - ax) / d) * size * 0.55, r = size * 0.55;
      out.push([x - r, y - r, x + r, y + r]);
    }
    at += d;
  }
  return out;
}

const f1 = (v) => v.toFixed(1);
/** Everything that can bear a name, worked out once per map. */
export function waterPlaces(model) {
  const { lakes, rivers } = of(model), { proj } = model, km2 = (KM_PER_DEGREE / proj.unitsPerDegLat) ** 2;
  return {
    rivers: rivers.flatMap((r, i) => riverStretches(r.lines[0].map(([x, y]) => proj.toXY(x, y)), r.name).map((lines, j) => ({ id: `r${i}-${j}`, name: r.name, lines, box: boxOf(lines.flat()) }))),
    lakes: lakes.map((l, i) => {
      const xy = l.ring.map(([x, y]) => proj.toXY(x, y));
      return { id: `l${i}`, name: l.name, km2: Math.abs(ringArea(xy)) * km2, box: boxOf(xy) };
    }).filter((l) => l.km2 >= LAKE_NAMED_KM2).sort((a, b) => b.km2 - a.km2),
  };
}

/** A lake's name in it, under it or over it. */
function lakeName({ id, name, box: [x0, y0, x1, y1] }, size, busy) {
  const x = (x0 + x1) / 2, half = (name.length * GLYPH * size) / 2, inside = x1 - x0 > half * 2.2 && y1 - y0 > size * 1.6;
  if (Math.max(x1 - x0, y1 - y0) < 2 * half * LAKE_FITS) return null;
  for (const y of [...(inside ? [(y0 + y1) / 2] : []), y1 + size * 0.7, y0 - size * 0.7]) {
    const box = [x - half, y - size * 0.6, x + half, y + size * 0.6];
    if (busy.some((b) => touches(box, b))) continue;
    return { id: `${id}@${f1(y)}`, x, y, boxes: [box], svg: `<text x="${f1(x)}" y="${f1(y)}" dy="0.35em">${esc(name)}</text>` };
  }
  return null;
}

/**
 * The names at a zoom: along the rivers and at the large lakes, only where nothing else is written or drawn
 * (D-261). Each with where it is, so that only those in view are put on the page (inView.js).
 * @param {ReturnType<typeof waterPlaces>} places
 * @param {number} ppu  screen px per map unit
 * @param {number[][]} taken  what comes first: towns, names, coins, ports; boxes x0 y0 x1 y1 in map units
 * @returns {{id: string, x: number, y: number, boxes: number[][], svg: string}[]}
 */
export function waterNameMarks(places, ppu, taken) {
  const size = waterNameSize(ppu), busy = [...taken], out = [];
  const put = (n) => { if (n) { out.push(n); busy.push(...n.boxes); } };
  for (const l of places.lakes) put(lakeName(l, size, busy));
  for (const { id, name, lines, box: [x0, y0, x1, y1] } of places.rivers) {
    const near = busy.filter((b) => touches(b, [x0 - 2 * size, y0 - 2 * size, x1 + 2 * size, y1 + 2 * size]));
    for (const [i, line] of lines.entries()) {
      const boxes = letterBoxes(line, name, size);
      if (boxes.some((b) => near.some((o) => touches(b, o)))) continue;
      const [x, y] = line[line.length >> 1];
      put({ id: `${id}@${i}`, x, y, boxes, svg: `<path id="river-${id}" d="M${line.map(([u, v]) => `${f1(u)} ${f1(v)}`).join("L")}" stroke="none" fill="none"/><text dy="-0.3em"><textPath href="#river-${id}" startOffset="50%">${esc(name)}</textPath></text>` });
      break;
    }
  }
  return out;
}
