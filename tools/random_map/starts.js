// The starting places: ten groups of five connected provinces, as alike as possible. A first guess is improved
// step by step: a realm gives up one province and takes another, or moves its capital.

import { emptyLand, gifts, unfairPlaces, placeMeasures } from "./fairness.js";

/** Shortest way along the roads between all towns, km. */
export function roadDistances(count, links) {
  const d = Array.from({ length: count }, (_, i) => Array.from({ length: count }, (_, j) => (i === j ? 0 : Infinity)));
  for (const l of links) d[l.a][l.b] = d[l.b][l.a] = l.km;
  for (let k = 0; k < count; k++) for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
  return d;
}

/** A realm is one piece of land: straits don't hold it together. */
const byLand = (near, p) => near[p].filter((n) => n.kind === "land").map((n) => n.to);

function connected(group, near) {
  const inside = new Set(group), seen = new Set([group[0]]), queue = [group[0]];
  for (const p of queue) for (const to of byLand(near, p)) if (inside.has(to) && !seen.has(to)) { seen.add(to); queue.push(to); }
  return seen.size === group.length;
}

/** Capitals far from each other, then every realm grows in turn. Null when one is walled in. */
function firstGuess(rng, land, realms, size) {
  const { near, far } = land, count = near.length, owner = Array(count).fill(-1);
  const capitals = [rng.int(0, count - 1)];
  while (capitals.length < realms) {
    const away = Array.from({ length: count }, (_, p) => Math.min(...capitals.map((c) => far[c][p])) * rng.range(0.85, 1));
    capitals.push(away.indexOf(Math.max(...away)));
  }
  const groups = capitals.map((c, r) => { owner[c] = r; return [c]; });
  for (let n = 1; n < size; n++) for (let r = 0; r < realms; r++) {
    const open = [...new Set(groups[r].flatMap((p) => byLand(near, p)))].filter((p) => owner[p] < 0).sort((p, q) => far[capitals[r]][p] - far[capitals[r]][q] || p - q);
    if (!open.length) return null;
    owner[open[0]] = r;
    groups[r].push(open[0]);
  }
  return { owner, groups, capitals };
}

/** One change, done in place. @returns {(() => void)|null}  undoes it; null: nothing changed */
function change(rng, land, s) {
  const r = rng.int(0, s.groups.length - 1), group = s.groups[r];
  if (rng.chance(0.2)) {
    const was = s.capitals[r];
    s.capitals[r] = rng.pick(group);
    return s.capitals[r] === was ? null : () => { s.capitals[r] = was; };
  }
  const open = [...new Set(group.flatMap((p) => byLand(land.near, p)))].filter((p) => s.owner[p] < 0);
  if (!open.length) return null;
  const gain = rng.pick(open), lose = rng.pick(group);
  if (lose === s.capitals[r]) return null;
  const next = [...group.filter((p) => p !== lose), gain];
  if (!connected(next, land.near)) return null;
  s.groups[r] = next; s.owner[gain] = r; s.owner[lose] = -1;
  return () => { s.groups[r] = group; s.owner[gain] = -1; s.owner[lose] = r; };
}

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {{near: {to: number, border: number, kind: string}[][], far: number[][], coastal: boolean[]}} land
 * @returns {{owner: number[], groups: number[][], capitals: number[]}|null}
 */
export function makeStarts(rng, recipe, land) {
  let s = null;
  for (let k = 0; k < recipe.starts.tries && !s; k++) s = firstGuess(rng, land, recipe.realms, recipe.provincesPerRealm);
  if (!s) return null;
  const cost = () => unfairPlaces(placeMeasures(land, s), emptyLand(land, s.owner), recipe.fair) + 0.06 * gifts(land, s.owner);
  let now = cost(), best = now, kept = structuredClone(s);
  const { steps } = recipe.starts;
  for (let k = 0; k < steps; k++) {
    const undo = change(rng, land, s);
    if (!undo) continue;
    const next = cost();
    // now and then a small step back, less and less: else it gets stuck early
    if (next <= now + 0.35 * (1 - k / steps) ** 2 * rng.next()) {
      now = next;
      if (now < best) { best = now; kept = structuredClone(s); }
    } else undo();
  }
  return kept;
}
