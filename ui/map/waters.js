// The landmark lakes and rivers of a map (D-254; map.json `waters`, made by tools/import_waters.py), with
// their names. Only drawn: the rules know neither. They never change, so they are part of the base map.
// Pure: no DOM.

import { esc } from "../html.js";

const INK = "#4f7f84", RIVER = "#6d9a9d";
/** Width of a river (map units) by its size: they grow with the map, like the land. */
const RIVER_WIDTH = { 1: 1.4, 2: 0.85 };
/** Size of the names (map units), the most they take on screen (px), and from which zoom they can be read (px per map unit). */
const NAME = 4.6, NAME_PX = 15;
export const WATER_NAMES_PPU = 1.9;
/** Their size at a zoom, in map units: up close they stop growing. */
export const waterNameSize = (ppu) => Math.min(NAME, NAME_PX / ppu);
/** Average width of a letter as a share of the font size. */
const GLYPH = 0.5;
/** A long river is named again after this many map units. */
const NAME_EVERY = 260;
/** Room kept free around towns and the names of provinces (map units). */
const ROOM = { x: 13, y: 6 };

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
/** `data-box`: x0 y0 x1 y1 in map units, for inView.js. */
const boxed = (points) => { const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]); return `data-box="${[Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => v.toFixed(1)).join(" ")}"`; };

/** Lakes and rivers; those out of view are left out (inView.js). */
export function waterMarks(model, sea) {
  const { lakes, rivers } = of(model), xy = (line) => line.map(([x, y]) => model.proj.toXY(x, y));
  return rivers.map((r) => `<g class="river" stroke-width="${RIVER_WIDTH[r.size] ?? RIVER_WIDTH[2]}" fill="none" stroke="${RIVER}">${r.lines.flatMap((l) => pieces(xy(l))).map((l) => `<path ${boxed(l)} d="${roundPath(l, false)}"/>`).join("")}</g>`).join("")
    + lakes.map((l) => { const ring = xy(l.ring); return `<path class="lake" ${boxed(ring)} d="${roundPath(ring, true)}" fill="${sea}" stroke="${INK}" stroke-width="0.7"/>`; }).join("");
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

/**
 * Where to write a river's name: on its straightest stretches clear of towns and names, left to right.
 * @param {[number, number][]} points  the river in map units
 * @param {string} name
 * @param {[number, number][]} busy    what to keep clear of
 * @returns {[number, number][][]} the lines to write on
 */
export function riverNameLines(points, name, busy) {
  const step = 3, line = calm(points, step), need = Math.ceil((name.length * GLYPH * NAME + 6) / step), out = [];
  const parts = Math.max(1, Math.round((line.length * step) / NAME_EVERY)), size = Math.floor(line.length / parts);
  for (let part = 0; part < parts; part++) {
    let best = null, least = Infinity;
    for (let i = part * size; i + need < (part + 1) * size; i++) {
      const w = line.slice(i, i + need + 1);
      let turn = 0;
      for (let k = 2; k < w.length; k++) {
        const a = Math.atan2(w[k][1] - w[k - 1][1], w[k][0] - w[k - 1][0]) - Math.atan2(w[k - 1][1] - w[k - 2][1], w[k - 1][0] - w[k - 2][0]);
        turn += Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      }
      const steep = Math.abs(w.at(-1)[1] - w[0][1]) / (need * step);
      const cost = turn + steep * 0.6 + 3 * busy.filter(([x, y]) => w.some((p) => Math.abs(p[0] - x) < ROOM.x && Math.abs(p[1] - y) < ROOM.y)).length;
      if (cost < least) { least = cost; best = w; }
    }
    if (best && least < 3) out.push(best[0][0] <= best.at(-1)[0] ? best : best.toReversed());
  }
  return out;
}

/**
 * The names, written along the rivers and on or under the lakes, each with where it is, so that only those in
 * view are put on the page (inView.js).
 * @returns {{id: string, x: number, y: number, svg: string}[]}
 */
export function waterNameMarks(model) {
  const { lakes, rivers } = of(model), { proj } = model;
  if (!lakes.length && !rivers.length) return [];
  const busy = model.provinces.flatMap((p) => [proj.toXY(p.lon, p.lat), proj.toXY(...model.labels[p.id].at)]);
  const f = (v) => v.toFixed(1);
  const along = rivers.flatMap((r, i) => riverNameLines(r.lines[0].map(([x, y]) => proj.toXY(x, y)), r.name, busy).map((line, j) =>
    ({ id: `r${i}-${j}`, x: line[line.length >> 1][0], y: line[line.length >> 1][1], svg: `<path id="river-${i}-${j}" d="M${line.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}" stroke="none" fill="none"/><text dy="-0.3em"><textPath href="#river-${i}-${j}" startOffset="50%">${esc(r.name)}</textPath></text>` })));
  const on = lakes.map((l, i) => {
    const xy = l.ring.map(([x, y]) => proj.toXY(x, y)), xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const inside = x1 - x0 > l.name.length * GLYPH * NAME * 1.5 && y1 - y0 > NAME * 2;
    return { id: `l${i}`, x: (x0 + x1) / 2, y: y1, svg: `<text x="${f((x0 + x1) / 2)}" y="${f(inside ? (y0 + y1) / 2 : y1)}" dy="${inside ? "0.35em" : "1em"}">${esc(l.name)}</text>` };
  });
  return [...along, ...on];
}
