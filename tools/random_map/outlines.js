// The outlines of a paper map as SVG paths. Corners between cells are smoothed all together, so two neighbours
// always share exactly the same line.

const SMOOTH = 5;

/** Every stretch of border between two cells of different owners, as pairs of corner points. */
export function borderEdges(cells, { columns, rows }) {
  const at = (x, y) => (x < 0 || y < 0 || x >= columns || y >= rows ? -1 : cells[y * columns + x]), corner = (x, y) => y * (columns + 1) + x, out = [];
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
    if (x < columns && at(x, y - 1) !== at(x, y)) out.push({ p: corner(x, y), q: corner(x + 1, y), a: at(x, y), b: at(x, y - 1) });
    if (y < rows && at(x - 1, y) !== at(x, y)) out.push({ p: corner(x, y), q: corner(x, y + 1), a: at(x - 1, y), b: at(x, y) });
  }
  return out; // a lies to the right on the way from p to q, b to the left
}

export function smoothed(edges, columns) {
  const next = new Map();
  for (const { p, q } of edges) { next.set(p, [...(next.get(p) ?? []), q]); next.set(q, [...(next.get(q) ?? []), p]); }
  let pos = new Map([...next.keys()].map((v) => [v, [v % (columns + 1), Math.floor(v / (columns + 1))]]));
  for (let k = 0; k < SMOOTH; k++) pos = new Map([...pos].map(([v, [x, y]]) => {
    const near = next.get(v).map((n) => pos.get(n));
    return [v, [(x + near.reduce((s, n) => s + n[0], 0) / near.length) / 2, (y + near.reduce((s, n) => s + n[1], 0) / near.length) / 2]];
  }));
  return { next, pos };
}

/** Lines out of loose edges: from fork to fork, or round. @returns {number[][]} */
function chains(edges) {
  const from = new Map();
  edges.forEach((e, i) => { for (const [v, to] of [[e.p, e.q], [e.q, e.p]]) from.set(v, [...(from.get(v) ?? []), { i, to }]); });
  const used = new Set(), out = [];
  const walk = (start, first) => {
    const line = [start];
    for (let step = first; step; step = from.get(line.at(-1)).length === 2 ? from.get(line.at(-1)).find((s) => !used.has(s.i)) : undefined) { used.add(step.i); line.push(step.to); }
    out.push(line);
  };
  for (const [v, steps] of from) if (steps.length !== 2) for (const s of steps) if (!used.has(s.i)) walk(v, s);
  for (const [v, steps] of from) if (!used.has(steps[0].i)) walk(v, steps[0]);
  return out;
}

/** Closed rings round one owner, the land always on the same side. */
export function rings(edges) {
  const from = new Map();
  for (const [p, q] of edges) from.set(p, [...(from.get(p) ?? []), q]);
  const out = [];
  for (const start of from.keys()) while (from.get(start).length) {
    const ring = [start];
    for (let v = from.get(start).pop(); v !== start; v = from.get(v).pop()) ring.push(v);
    out.push(ring);
  }
  return out;
}

/**
 * @param {any} map  makePaperMap
 * @returns {{provinces: string[], borders: string, realms: string, coast: string}}
 */
export function outlines({ cells, size, owner }) {
  const { columns } = size, edges = borderEdges(cells, size), { next, pos } = smoothed(edges, columns);
  const keep = (v) => next.get(v).length !== 2 || (v % (columns + 1) + Math.floor(v / (columns + 1))) % 3 === 0;
  const point = (v) => pos.get(v).map((n) => Math.round(n * 10) / 10).join(" ");
  const line = (vs) => { const kept = vs.filter((v, i) => i === 0 || i === vs.length - 1 || keep(v)); return `M${kept.map(point).join("L")}`; };
  const realm = (k) => (k < 0 ? "sea" : owner[k] < 0 ? `free ${k}` : `realm ${owner[k]}`);
  const own = Array.from({ length: owner.length }, () => []);
  for (const { p, q, a, b } of edges) { if (a >= 0) own[a].push([p, q]); if (b >= 0) own[b].push([q, p]); }
  const draw = (test) => chains(edges.filter(test)).map(line).join("");
  return {
    provinces: own.map((e) => rings(e).map((r) => { const kept = r.filter(keep); return kept.length > 2 ? `M${kept.map(point).join("L")}Z` : ""; }).join("")),
    borders: draw((e) => e.a >= 0 && e.b >= 0 && realm(e.a) === realm(e.b)),
    realms: draw((e) => e.a >= 0 && e.b >= 0 && realm(e.a) !== realm(e.b)),
    coast: draw((e) => e.a < 0 || e.b < 0),
  };
}
