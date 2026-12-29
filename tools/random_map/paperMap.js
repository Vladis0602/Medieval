// A whole paper map from one seed: land, provinces, starting places, resources and how fair it is (D-279).
// Pure, like the engine: no files, no clock, no Math.random().

import { seed as stream } from "../../engine/rng.js";
import { neighboursOf, noise } from "./grid.js";
import { asMeant, makeLand } from "./land.js";
import { makeProvinces } from "./provinces.js";
import { makeStarts, roadDistances } from "./starts.js";
import { deal } from "./dealing.js";
import { makeRivers } from "./rivers.js";
import { dealReport, emptyLand, gifts, placeMeasures, placeReport } from "./fairness.js";

/** 0 for the lowest value of the list, 1 for the highest, evenly in between. */
function ranks(list) {
  const order = list.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), out = Array(list.length);
  order.forEach(([, i], k) => { out[i] = k / (list.length - 1); });
  return out;
}

/** The mean of a field over every province. */
function means(field, owner, count) {
  const sum = Array(count).fill(0), n = Array(count).fill(0);
  owner.forEach((k, i) => { if (k >= 0) { sum[k] += field[i]; n[k] += 1; } });
  return sum.map((s, k) => s / n[k]);
}

/**
 * @param {number} number  the seed: the same number always gives the same map
 * @param {any} recipe  recipe.json
 * @param {any} terrain  engine/data/terrain.json
 * @param {{rivers?: boolean}} [o]  rivers: with rivers and lakes, and the resources dealt anew for them (round 2)
 * @returns {any}  with `failed` (and why) when no map came out
 */
export function makePaperMap(number, recipe, terrain, { rivers: withRivers = false } = {}) {
  const rng = (what) => stream(number, `random_map/${what}`), { size } = recipe;
  const kind = recipe.land.kinds[((number % recipe.land.kinds.length) + recipe.land.kinds.length) % recipe.land.kinds.length];
  const beside = neighboursOf(size), isLand = makeLand(rng("land"), recipe, kind, beside);
  if (!asMeant(isLand, kind, beside)) return { number, kind, failed: `not ${kind}` };
  const { owner: cells, towns, links, coastal } = makeProvinces(rng("provinces"), recipe, isLand, beside);
  const count = towns.length, near = Array.from({ length: count }, () => []);
  for (const l of links) { near[l.a].push({ to: l.b, border: l.border, kind: l.kind }); near[l.b].push({ to: l.a, border: l.border, kind: l.kind }); }
  const far = roadDistances(count, links);
  if (far[0].some((d) => !Number.isFinite(d))) return { number, kind, failed: "land not connected" };
  const land = { near, far, coastal };
  const starts = makeStarts(rng("starts"), recipe, land);
  if (!starts) return { number, kind, failed: "no room for a realm" };
  const places = placeMeasures(land, starts), placed = placeReport(places, emptyLand(land, starts.owner), gifts(land, starts.owner), recipe.fair);
  // unfair places can't be mended by resources: no need to deal them
  if (placed.some((r) => !r.ok)) return { number, kind, fair: false, report: placed };
  const heights = noise(rng("heights"), size, { wave: 70, octaves: 3 }), high = ranks(means(heights, cells, count)), wet = ranks(means(noise(rng("rain"), size, { wave: 85, octaves: 3 }), cells, count));
  const ground = { ...land, groups: starts.groups, high, wet };
  let dealt = deal(rng("dealing"), recipe, terrain, ground), rivers = null;
  if (withRivers) {
    rivers = makeRivers(rng("rivers"), recipe, { cells, beside, towns, owner: starts.owner, heights });
    dealt = deal(rng("dealing again"), recipe, terrain, { ...ground, river: rivers.river }, dealt);
  }
  const report = [...dealReport(dealt, places.length, recipe.fair), ...placed];
  return { number, kind, size, rivers, cells, towns, links, coastal, ...starts, provinces: dealt.provinces, hand: dealt.hand, realms: dealt.realms, places, looks: dealt.looks, report, fair: report.every((r) => r.ok) };
}
