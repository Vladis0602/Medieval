// The starting places: ten groups of five connected provinces, as alike as possible. A first guess is improved
// step by step: a realm swaps a province, takes one over from a neighbour, moves its capital or settles elsewhere.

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

/** Provinces a realm can reach by land that fit the test. */
const besideRealm = (land, group, fits) => [...new Set(group.flatMap((p) => byLand(land.near, p)))].filter(fits);

/** A realm settles anew around a province that is free: the way into an empty corner. */
function reseat(rng, land, s, r) {
  const size = s.groups[r].length;
  for (const p of s.groups[r]) s.owner[p] = -1;
  const free = s.owner.map((o, p) => (o < 0 ? p : -1)).filter((p) => p >= 0), capital = rng.pick(free), group = [capital];
  while (group.length < size) {
    const open = besideRealm(land, group, (p) => s.owner[p] < 0 && !group.includes(p));
    if (!open.length) return false;
    const ties = open.map((p) => byLand(land.near, p).filter((x) => group.includes(x)).length + rng.next());
    group.push(open[ties.indexOf(Math.max(...ties))]);
  }
  for (const p of group) s.owner[p] = r;
  s.groups[r] = group; s.capitals[r] = capital;
  return true;
}

/** A realm takes a province from its neighbour, who takes another one: untangles two realms. */
function takeOver(rng, land, s, r) {
  const wanted = besideRealm(land, s.groups[r], (p) => s.owner[p] >= 0 && s.owner[p] !== r && !s.capitals.includes(p));
  if (!wanted.length) return false;
  const gain = rng.pick(wanted), q = s.owner[gain], lose = rng.pick(s.groups[r]);
  if (lose === s.capitals[r]) return false;
  const mine = [...s.groups[r].filter((p) => p !== lose), gain], rest = s.groups[q].filter((p) => p !== gain);
  const open = besideRealm(land, rest, (p) => p === lose || s.owner[p] < 0);
  if (!open.length) return false;
  const other = rng.pick(open), theirs = [...rest, other];
  if (!connected(mine, land.near) || !connected(theirs, land.near)) return false;
  s.owner[lose] = -1; s.owner[gain] = r; s.owner[other] = q;
  s.groups[r] = mine; s.groups[q] = theirs;
  return true;
}

/** A realm gives up one province and takes a free one. */
function shift(rng, land, s, r) {
  const group = s.groups[r], open = besideRealm(land, group, (p) => s.owner[p] < 0);
  if (!open.length) return false;
  const gain = rng.pick(open), lose = rng.pick(group);
  if (lose === s.capitals[r]) return false;
  const next = [...group.filter((p) => p !== lose), gain];
  if (!connected(next, land.near)) return false;
  s.groups[r] = next; s.owner[gain] = r; s.owner[lose] = -1;
  return true;
}

function moveCapital(rng, land, s, r) {
  const was = s.capitals[r];
  s.capitals[r] = rng.pick(s.groups[r]);
  return s.capitals[r] !== was;
}

/** One change on a copy. Null: nothing came of it. */
function changed(rng, land, was) {
  const s = { owner: [...was.owner], groups: [...was.groups], capitals: [...was.capitals] }, r = rng.int(0, s.groups.length - 1), dice = rng.next();
  const move = dice < 0.15 ? moveCapital : dice < 0.2 ? reseat : dice < 0.45 ? takeOver : shift;
  return move(rng, land, s, r) ? s : null;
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
  const cost = (x) => unfairPlaces(placeMeasures(land, x), emptyLand(land, x.owner), gifts(land, x.owner), recipe.fair) + 0.06 * gifts(land, x.owner);
  let now = cost(s), best = now, kept = s;
  const { steps, daring } = recipe.starts;
  for (let k = 0; k < steps; k++) {
    const tried = changed(rng, land, s);
    if (!tried) continue;
    const next = cost(tried);
    // now and then a step back, less and less: else it gets stuck early
    if (next > now + daring * (1 - k / steps) ** 2 * rng.next()) continue;
    s = tried; now = next;
    if (now < best) { best = now; kept = s; }
  }
  return kept;
}
