// The land of a random map: where it is land and where it is sea.

import { noise, pieces } from "./grid.js";

/** How much the sea cuts in, by the kind of land. x and y run from -1 to 1. */
function cut(kind, x, y, turn, bend, land) {
  if (kind === "inner sea") {
    // a gulf in the middle with one way out to the ocean
    const u = x * turn.c + y * turn.s, v = y * turn.c - x * turn.s;
    const basin = Math.max(0, 1 - Math.sqrt((u / 0.42) ** 2 + (v / 0.3) ** 2));
    const mouth = u > 0 ? Math.max(0, 1 - Math.abs(v + bend * 0.15) / 0.13) : 0;
    return land.gulf * Math.max(basin * 1.4, mouth);
  }
  if (kind === "two lands") {
    const v = x * turn.c + y * turn.s;
    return land.channel * Math.max(0, 1 - Math.abs(v + bend * 0.22) / land.channelWidth);
  }
  return 0;
}

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {string} kind
 * @param {number[][]} beside
 * @returns {Uint8Array}  1 for land
 */
export function makeLand(rng, { size, land }, kind, beside) {
  const { columns, rows } = size;
  const hills = noise(rng, size, { wave: 62, octaves: 5 }), bends = noise(rng, size, { wave: 80, octaves: 3 });
  const a = rng.range(-1, 1), length = Math.sqrt(1 + a * a);
  const turn = kind === "two lands" ? { c: 1 / length, s: (a * 0.8) / length } : rng.chance(0.5) ? { c: 1 / length, s: a / length } : { c: -1 / length, s: a / length };
  const height = hills.map((h, i) => {
    const cx = i % columns, x = (cx / (columns - 1)) * 2 - 1, y = ((i - cx) / columns / (rows - 1)) * 2 - 1;
    const edge = Math.max(Math.abs(x), Math.abs(y)), far = Math.sqrt(x * x + y * y) * 0.75 + edge * 0.35;
    return land.rough * h - land.edge * far * far - cut(kind, x, y, turn, bends[i], land) - 7 * Math.max(0, edge - 0.82) - (edge > 0.97 ? 9 : 0);
  });
  const level = [...height].sort((p, q) => q - p)[Math.floor(land.share[kind] * height.length)];
  const isLand = new Uint8Array(height.length);
  height.forEach((h, i) => { isLand[i] = h > level ? 1 : 0; });
  for (const lake of pieces(beside, (c) => !isLand[c])) if (lake.length < land.fillLakes) for (const c of lake) isLand[c] = 1;
  for (const island of pieces(beside, (c) => isLand[c] === 1)) if (island.length < land.dropIslands) for (const c of island) isLand[c] = 0;
  return isLand;
}

/** Whether the land became what it was meant to be: two lands must really be two, each with room for several realms. */
export function asMeant(isLand, kind, beside) {
  if (kind !== "two lands") return true;
  const sizes = pieces(beside, (c) => isLand[c] === 1).map((p) => p.length), all = sizes.reduce((a, b) => a + b, 0);
  return sizes.length > 1 && sizes[1] > all * 0.25;
}
