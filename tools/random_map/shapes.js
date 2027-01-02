// The shapes of a finished map: the outlines of the provinces with ragged coasts and borders, the rivers and the
// lakes, in degrees. Two neighbours share every point of their border.

import { seed as stream } from "../../engine/rng.js";
import { borderEdges, rings, smoothed } from "./outlines.js";

/** A line between two points made ragged: the middle of every stretch moves aside, again and again. Both ends stay. */
function ragged(rng, a, b, share, halvings) {
  if (!halvings) return [];
  const off = rng.range(-share, share), mid = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * off, (a[1] + b[1]) / 2 + (b[0] - a[0]) * off];
  return [...ragged(rng, a, mid, share, halvings - 1), mid, ...ragged(rng, mid, b, share, halvings - 1)];
}

/** Whether two stretches cut through each other. */
const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const cut = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/** The names of the lines that cut through another one. lines: name -> points. */
function tangled(lines) {
  const boxes = new Map(), out = new Set();
  for (const [name, pts] of lines) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], near = new Set();
    for (let x = Math.floor(Math.min(a[0], b[0])); x <= Math.max(a[0], b[0]); x++) for (let y = Math.floor(Math.min(a[1], b[1])); y <= Math.max(a[1], b[1]); y++) near.add(`${x}|${y}`);
    for (const key of near) {
      const here = boxes.get(key) ?? [];
      for (const o of here) if (cut(a, b, o.a, o.b)) { out.add(name); out.add(o.name); }
      boxes.set(key, [...here, { name, a, b }]);
    }
  }
  return out;
}

/**
 * The provinces in grid units: a list of rings each.
 * @param {any} map  makePaperMap
 * @param {any} rule  recipe.shapes
 */
export function provinceRings({ number, cells, size, owner }, rule) {
  const { columns } = size, edges = borderEdges(cells, size), { next, pos } = smoothed(edges, columns);
  const keep = (v) => next.get(v).length !== 2 || (v % (columns + 1) + Math.floor(v / (columns + 1))) % 3 === 0;
  const shore = new Set(edges.filter((e) => e.a < 0 || e.b < 0).map((e) => [e.p, e.q].sort((x, y) => x - y).join()));
  const own = Array.from({ length: owner.length }, () => []), lines = new Map();
  for (const { p, q, a, b } of edges) { if (a >= 0) own[a].push([p, q]); if (b >= 0) own[b].push([q, p]); }
  // every ring as stretches between the corners that are kept; both neighbours find the same stretch by its name
  const shapes = own.map((e) => rings(e).map((ring) => {
    const from = ring.findIndex(keep), all = [...ring.slice(from), ...ring.slice(0, from + 1)], out = [];
    let part = [all[0]];
    for (const v of all.slice(1)) {
      part.push(v);
      if (!keep(v)) continue;
      const back = part[0] > v || (part[0] === v && part[1] > part.at(-2)), path = back ? [...part].reverse() : part, name = path.slice(0, 2).concat(path.at(-1)).join();
      if (!lines.has(name)) lines.set(name, { path, coast: shore.has([path[0], path[1]].sort((x, y) => x - y).join()) });
      out.push({ name, back });
      part = [v];
    }
    return out;
  }));
  const drawn = new Map([...lines].map(([name, { path, coast }]) => {
    const [a, b] = [pos.get(path[0]), pos.get(path.at(-1))];
    return [name, [a, ...ragged(stream(number, `random_map/line ${name}`), a, b, coast ? rule.coast : rule.border, rule.halvings), b]];
  }));
  // a stretch that got in the way of another one is drawn as smooth as it was
  for (let k = 0; k < 4; k++) for (const name of tangled(drawn)) drawn.set(name, lines.get(name).path.map((v) => pos.get(v)));
  return { rings: shapes.map((list) => list.map((ring) => ring.flatMap(({ name, back }) => { const l = drawn.get(name); return (back ? [...l].reverse() : l).slice(0, -1); })).filter((r) => r.length > 2)), tangled: tangled(drawn).size };
}

/** Corners cut off, twice: a staircase becomes a bend. */
function eased(line) {
  let out = line.filter((_, i) => i % 4 === 0 || i === line.length - 1);
  for (let k = 0; k < 2; k++) out = [out[0], ...out.slice(1).flatMap((b, i) => { const a = out[i]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }), out.at(-1)];
  return out;
}

const inRing = (ring, [x, y]) => ring.reduce((odd, [ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd; }, false);

/** The rivers in grid units, from the source to the point where they reach the sea or another river. */
export function riverLines({ number, size, rivers }, provinces, rule) {
  const { columns } = size, middle = (c) => [(c % columns) + 0.5, Math.floor(c / columns) + 0.5], out = [];
  rivers.rivers.forEach((r, k) => {
    const rng = stream(number, `random_map/river ${k}`), line = eased(r.cells.map(middle));
    if (r.into >= 0) { // it ends on the drawn line of the other one
      const end = line.at(-1), other = out[r.into];
      line[line.length - 1] = other.reduce((a, b) => ((b[0] - end[0]) ** 2 + (b[1] - end[1]) ** 2 < (a[0] - end[0]) ** 2 + (a[1] - end[1]) ** 2 ? b : a));
    }
    const bent = [line[0], ...line.slice(1).flatMap((b, i) => [...ragged(rng, line[i], b, rule.river, 1), b])];
    if (r.into < 0) { // cut off at the coast
      const dry = (p) => provinces.some((rings) => rings.filter((x) => inRing(x, p)).length % 2 === 1);
      while (bent.length > 2 && !dry(bent.at(-2))) bent.pop();
      let a = bent.at(-2), b = bent.at(-1);
      if (!dry(b)) { for (let i = 0; i < 12; i++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (dry(m)) a = m; else b = m; } bent[bent.length - 1] = b; }
    }
    out.push(bent);
  });
  return out;
}

/** The lakes in grid units: longer than wide, with a ragged shore. */
export function lakeRings({ number, size, rivers }, rule, half) {
  const { columns } = size;
  return rivers.lakes.map((c, k) => {
    const rng = stream(number, `random_map/lake ${k}`), x = (c % columns) + 0.5, y = Math.floor(c / columns) + 0.5, wide = rng.range(0.45, 0.7), lean = rng.range(-0.5, 0.5);
    const round = [[1, 0], [0.71, 0.71], [0, 1], [-0.71, 0.71], [-1, 0], [-0.71, -0.71], [0, -1], [0.71, -0.71]].map(([u, v]) => { const r = half * rng.range(0.82, 1.1); return [x + u * r, y + (v * wide + u * lean) * r]; });
    return round.flatMap((a, i) => [a, ...ragged(rng, a, round[(i + 1) % round.length], rule.coast, 2)]);
  });
}
