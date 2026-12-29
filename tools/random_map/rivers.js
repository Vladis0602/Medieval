// Rivers and lakes of a random map. A river takes the easiest way from the high land to the sea, so two that meet
// go on as one. Of many sets the one is kept that gives every realm about as many river provinces.

import { noise, spread } from "./grid.js";

/** From every land cell the next one on the way down to the sea; the sea itself is reached at last. */
function downhill(rng, map, { size, rivers: rule }) {
  const bends = noise(rng, size, { wave: rule.bend, octaves: 2 });
  const { cells, beside, towns, heights } = map, town = new Set(towns.flatMap((t) => [t, ...beside[t]])), start = [];
  cells.forEach((k, c) => { if (k < 0 && beside[c].some((n) => cells[n] >= 0)) start.push(c); });
  // not through a town, and rather through the low land; small rises everywhere, which it winds round
  const { way } = spread(beside, start, (c) => (cells[c] < 0 ? Infinity : 1 + 3 * Math.max(0, heights[c] + 0.4) + rule.winding * Math.max(0, bends[c] + 0.3) + (town.has(c) ? 12 : 0)));
  const next = beside.map((near, c) => (cells[c] < 0 ? -1 : near.reduce((a, b) => (way[b] < way[a] ? b : a), near[0])));
  return next;
}

const outside = (x, [least, most]) => Math.max(0, least - x) + Math.max(0, x - most);

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {{cells: Int16Array, beside: number[][], towns: number[], owner: number[], heights: Float64Array}} map
 * @returns {{rivers: {cells: number[], into: number}[], lakes: number[], river: boolean[]}}  cells: from the source down
 *   to the sea, or to the river it runs `into` (its number, else -1); lakes: their middle cells; river: who has one
 */
export function makeRivers(rng, recipe, map) {
  const rule = recipe.rivers, { columns } = recipe.size, { cells, owner } = map, next = downhill(rng, map, recipe);
  const land = [...cells.keys()].filter((c) => cells[c] >= 0), apart = (a, b) => Math.sqrt((a % columns - b % columns) ** 2 + (Math.floor(a / columns) - Math.floor(b / columns)) ** 2);
  /** One set of rivers. */
  const draw = () => {
    const taken = new Map(), rivers = [], mouths = [];
    for (let k = 0; k < rule.count * 12 && rivers.length < rule.count; k++) {
      const line = [rng.pick(land)];
      while (cells[line.at(-1)] >= 0 && !taken.has(line.at(-1))) line.push(next[line.at(-1)]);
      const end = line.at(-1), into = taken.get(end) ?? -1;
      if (line.length < rule.cells || (into < 0 && mouths.some((m) => apart(m, end) < rule.apart))) continue;
      if (rivers.some((r) => apart(r.cells[0], line[0]) < rule.apart / 2)) continue;
      if (into < 0) mouths.push(end);
      for (const c of line) if (cells[c] >= 0) taken.set(c, rivers.length);
      rivers.push({ cells: line, into });
    }
    return rivers;
  };
  const wetted = (rivers) => {
    const n = Array(owner.length).fill(0);
    for (const r of rivers) for (const c of new Set(r.cells)) if (cells[c] >= 0) n[cells[c]] += 1;
    return n.map((x) => x >= rule.feature);
  };
  let best = null, least = Infinity;
  for (let k = 0; k < rule.tries; k++) {
    const rivers = draw(), river = wetted(rivers), per = Array(recipe.realms).fill(0);
    river.forEach((w, p) => { if (w && owner[p] >= 0) per[owner[p]] += 1; });
    const cost = per.reduce((n, x) => n + outside(x, rule.perRealm), 0) + 0.4 * (rule.count - rivers.length);
    if (cost < least) { least = cost; best = { rivers, river }; }
  }
  return { ...best, lakes: makeLakes(rng, recipe, map, best.rivers, apart) };
}

/** Lakes lie on a river, well inside one province and away from the towns. */
function makeLakes(rng, recipe, { cells, towns, beside }, rivers, apart) {
  const rule = recipe.rivers, out = [], edge = new Set([...cells.keys()].filter((c) => beside[c].some((n) => cells[n] !== cells[c])));
  const inside = (c) => ![...edge].some((e) => apart(e, c) < rule.lakeCells + 1);
  const spots = rivers.flatMap((r) => r.cells.slice(5, -8)).filter((c) => towns.every((t) => apart(t, c) > rule.clear + rule.lakeCells) && inside(c));
  for (let k = 0; k < 200 && spots.length && out.length < rule.lakes; k++) { const c = rng.pick(spots); if (out.every((o) => apart(o, c) > 30)) out.push(c); }
  return out;
}
