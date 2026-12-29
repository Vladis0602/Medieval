// The provinces of a random map: towns spread evenly over the land, borders with a natural wobble, and who is
// whose neighbour, by land or over a narrow strait.

import { noise, pieces, spread } from "./grid.js";

/** Every piece of land gets towns for its size, at least one. */
function firstTowns(rng, lands, count) {
  const all = lands.reduce((n, l) => n + l.length, 0);
  const share = lands.map((l) => Math.max(1, Math.floor((l.length / all) * count)));
  for (let k = 0; share.reduce((a, b) => a + b, 0) < count; k = (k + 1) % lands.length) share[k] += 1;
  return lands.flatMap((cells, k) => {
    const taken = new Set(); // two towns on one spot would leave one without land
    while (taken.size < share[k]) taken.add(rng.pick(cells));
    return [...taken];
  });
}

/** The cell of each province that lies nearest to its middle. */
function middles(owner, count, columns) {
  const sum = Array.from({ length: count }, () => [0, 0, 0]);
  owner.forEach((k, i) => { if (k >= 0) { const s = sum[k]; s[0] += i % columns; s[1] += Math.floor(i / columns); s[2] += 1; } });
  const best = Array(count).fill(-1), near = Array(count).fill(Infinity);
  owner.forEach((k, i) => {
    if (k < 0) return;
    const [sx, sy, n] = sum[k], d = (i % columns - sx / n) ** 2 + (Math.floor(i / columns) - sy / n) ** 2;
    if (d < near[k]) { near[k] = d; best[k] = i; }
  });
  return best;
}

/** Fewest links between two provinces. */
function linksBetween(near, from, to) {
  const far = new Map([[from, 0]]), queue = [from];
  for (const p of queue) {
    if (p === to) return far.get(p);
    for (const n of near[p]) if (!far.has(n)) { far.set(n, far.get(p) + 1); queue.push(n); }
  }
  return Infinity;
}

/** Narrow water between two provinces: the narrowest places first. @returns {{a: number, b: number, km: number}[]} */
function narrows(owner, beside, reach, kmPerCell) {
  const from = new Int16Array(owner.length).fill(-1), steps = new Int16Array(owner.length), found = new Map();
  const queue = [];
  owner.forEach((k, i) => { if (k < 0) for (const n of beside[i]) if (owner[n] >= 0 && from[i] < 0) { from[i] = owner[n]; steps[i] = 1; queue.push(i); } });
  for (const c of queue) for (const n of beside[c]) {
    if (owner[n] >= 0 && owner[n] !== from[c]) note(from[c], owner[n], steps[c]);
    if (owner[n] >= 0) continue;
    if (from[n] < 0 && steps[c] < reach) { from[n] = from[c]; steps[n] = steps[c] + 1; queue.push(n); } else if (from[n] >= 0 && from[n] !== from[c]) note(from[c], from[n], steps[c] + steps[n]);
  }
  function note(p, q, wide) {
    const [a, b] = p < q ? [p, q] : [q, p], key = `${a}|${b}`;
    if (wide <= reach && wide < (found.get(key)?.wide ?? Infinity)) found.set(key, { a, b, wide, km: wide * kmPerCell });
  }
  return [...found.values()].sort((x, y) => x.wide - y.wide || x.a - y.a || x.b - y.b);
}

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {Uint8Array} isLand
 * @param {number[][]} beside
 * @returns {{owner: Int16Array, towns: number[], links: {a: number, b: number, kind: "land"|"strait", km: number, border: number}[], coastal: boolean[]}}
 */
export function makeProvinces(rng, recipe, isLand, beside) {
  const { size, provinces: rule } = recipe, { columns, kmPerCell } = size;
  const count = recipe.realms * recipe.provincesPerRealm + recipe.independents;
  const lands = pieces(beside, (c) => isLand[c] === 1);
  const wild = noise(rng, size, { wave: 14, octaves: 3 });
  const cost = (c) => (isLand[c] ? 1 + rule.wobble * Math.max(0, wild[c] + 0.5) : Infinity);
  let towns = firstTowns(rng, lands, count), owner;
  for (let k = 0; k < rule.evenings; k++) {
    ({ owner } = spread(beside, towns, cost));
    towns = middles(owner, count, columns);
  }
  ({ owner } = spread(beside, towns, cost));
  towns = middles(owner, count, columns);

  const border = new Map(), coastal = Array(count).fill(false);
  owner.forEach((k, i) => {
    if (k < 0) return;
    for (const n of beside[i]) {
      if (owner[n] < 0) coastal[k] = true;
      else if (owner[n] > k) border.set(`${k}|${owner[n]}`, (border.get(`${k}|${owner[n]}`) ?? 0) + 1);
    }
  });
  const between = (a, b) => Math.round(Math.sqrt((towns[a] % columns - towns[b] % columns) ** 2 + (Math.floor(towns[a] / columns) - Math.floor(towns[b] / columns)) ** 2) * kmPerCell);
  const near = Array.from({ length: count }, () => []), links = [];
  const join = (a, b, kind, cells) => { links.push({ a, b, kind, km: between(a, b), border: cells * kmPerCell }); near[a].push(b); near[b].push(a); };
  for (const [key, cells] of border) { const [a, b] = key.split("|").map(Number); if (cells * kmPerCell >= rule.borderKm) join(a, b, "land", cells); }
  for (const s of narrows(owner, beside, Math.floor(rule.straitKm / kmPerCell), kmPerCell)) if (linksBetween(near, s.a, s.b) > rule.detour) join(s.a, s.b, "strait", 0);
  return { owner, towns, links, coastal };
}
