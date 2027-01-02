// Which resource and which terrain every province gets. Each realm has four of the five resources, one of them
// twice; each resource is missing for as many realms as any other. Then the land around is made to fit.

import { baseProduction } from "../../engine/economy.js";

const LIMITS = { deficitBelow: 0.75, surplusAbove: 1.3, maxSurpluses: 3 }; // GDD §18a, as in tools/maplib.py

/** How badly a terrain suits a place. high, wet: 0 to 1, from the lowest or driest province to the highest or wettest. */
const MISFIT = {
  mountains: (high) => Math.max(0, 0.82 - high) * 2.2,
  hills: (high) => Math.max(0, 0.5 - high) * 1.4 + Math.max(0, high - 0.85),
  plains: (high) => Math.max(0, high - 0.55) * 1.6,
  forest: (high, wet) => Math.max(0, 0.6 - wet) * 1.3 + Math.max(0, high - 0.88),
  marsh: (high, wet) => 0.12 + Math.max(0, high - 0.16) * 2 + Math.max(0, 0.55 - wet) * 1.5,
  steppe: (high, wet) => Math.max(0, wet - 0.22) * 1.6 + Math.max(0, high - 0.6),
};

function shuffled(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = rng.int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** What a realm lacks and what it has twice: every resource as often as the others, never the same one. */
function hands(rng, realms, resources) {
  const missing = shuffled(rng, Array.from({ length: realms }, (_, i) => resources[i % resources.length]));
  for (;;) {
    const twice = shuffled(rng, Array.from({ length: realms }, (_, i) => resources[i % resources.length]));
    if (twice.every((r, k) => r !== missing[k])) return missing.map((m, k) => ({ missing: m, twice: twice[k] }));
  }
}

/** Every result the rules need, from the sums of the provinces. */
export function judge(yields, groups, missing, resources) {
  const total = resources.map((_, k) => yields.reduce((n, y) => n + y[k], 0) / yields.length);
  const realms = groups.map((g) => {
    const sum = resources.map((_, k) => g.reduce((n, p) => n + yields[p][k], 0));
    const relative = sum.map((x, k) => x / g.length / total[k]);
    return { sum, lacks: resources.filter((_, k) => relative[k] < LIMITS.deficitBelow), sells: resources.filter((_, k) => relative[k] > LIMITS.surplusAbove), worth: sum.reduce((n, x, k) => n + (x * total[0]) / total[k], 0) };
  });
  const suppliers = (r) => Math.min(...realms[r].lacks.map((res) => realms.filter((x, k) => k !== r && x.sells.includes(res)).length), Infinity);
  const worth = realms.map((r) => r.worth);
  return {
    realms, valueRatio: Math.max(...worth) / Math.min(...worth),
    errors: realms.reduce((n, r) => n + (r.lacks.length === 0) + (r.sells.length === 0) + Math.max(0, r.lacks.length - 2) + Math.max(0, r.sells.length - LIMITS.maxSurpluses), 0),
    exact: realms.filter((r, k) => r.lacks.length === 1 && r.lacks[0] === missing[k]).length,
    supplied: realms.filter((_, k) => suppliers(k) >= 2).length,
  };
}

/** The yields of a province, worked out once for each kind of province: the same numbers as in the game. */
export function yieldTable(terrain, resources) {
  const known = new Map();
  return (p) => {
    const key = `${p.terrain}|${p.resource}|${p.features.join()}`;
    if (!known.has(key)) { const out = baseProduction(terrain, p); known.set(key, resources.map((r) => out[r])); }
    return known.get(key);
  };
}

/**
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {any} recipe
 * @param {any} terrain  engine/data/terrain.json
 * @param {{groups: number[][], coastal: boolean[], river?: boolean[], high: number[], wet: number[], near: {to: number}[][]}} land
 * @param {{provinces: any[], hand: any[]}} [from]  a deal to start from and to change as little as possible (rivers came later)
 */
export function deal(rng, recipe, terrain, land, from) {
  const { resources, realms, dealing, fair } = recipe;
  const { notes, ...allowed } = terrain.production.allowedMainResource;
  const fits = Object.fromEntries(resources.map((r) => [r, Object.keys(allowed).filter((t) => allowed[t].includes(r))]));
  const misfit = (i, t) => MISFIT[t](land.high[i], land.wet[i]);
  const bestFor = (i, r) => fits[r].reduce((a, b) => (misfit(i, b) < misfit(i, a) ? b : a));
  const yields = yieldTable(terrain, resources), hand = from ? structuredClone(from.hand) : hands(rng, realms, resources), missing = hand.map((h) => h.missing);
  const sack = Object.entries(dealing.independentWeights).flatMap(([r, n]) => Array(n).fill(r));
  const provinces = land.coastal.map((c, i) => ({ terrain: "", resource: "", features: [...(c ? ["coastal"] : []), ...(land.river?.[i] ? ["river"] : [])] }));
  const owned = new Set(land.groups.flat()), free = provinces.map((_, i) => i).filter((i) => !owned.has(i));
  const gives = []; // what every province yields now
  const give = (i, r, t = bestFor(i, r)) => { provinces[i].resource = r; provinces[i].terrain = t; gives[i] = yields(provinces[i]); };
  if (from) from.provinces.forEach((p, i) => give(i, p.resource, p.terrain));
  else land.groups.forEach((g, k) => shuffled(rng, [...resources.filter((r) => r !== hand[k].missing), hand[k].twice]).forEach((r, j) => give(g[j], r)));
  if (!from) for (const i of free) give(i, rng.pick(sack));
  // neighbours of very different kinds look odd
  const odd = (i) => land.near[i].reduce((n, x) => n + (provinces[i].terrain === "mountains" && ["marsh", "steppe"].includes(provinces[x.to].terrain) ? 0.4 : 0), 0);
  // the independent land offers every resource, about as often as the recipe says
  const weights = Object.values(dealing.independentWeights).reduce((a, b) => a + b, 0);
  const wanted = resources.map((r) => (dealing.independentWeights[r] / weights) * free.length);
  const lopsided = () => resources.reduce((n, r, k) => n + Math.max(0, Math.abs(free.filter((i) => provinces[i].resource === r).length - wanted[k]) - 1), 0);
  const changes = () => (from ? provinces.filter((p, i) => p.resource !== from.provinces[i].resource || p.terrain !== from.provinces[i].terrain).length : 0);
  const cost = () => {
    const j = judge(gives, land.groups, missing, resources);
    const looks = provinces.reduce((n, p, i) => n + misfit(i, p.terrain) + odd(i), 0);
    return { ...j, looks, cost: 12 * j.errors + 4 * (realms - j.exact) + 4 * (realms - j.supplied) + (from ? 300 : 90) * Math.max(0, j.valueRatio - fair.valueRatio + 0.004) + 0.35 * looks + 1.5 * lopsided() + 0.6 * changes() };
  };
  let now = cost(), best = now, kept = structuredClone(provinces);
  let bestHand = structuredClone(hand);
  /** Two realms trade what they have twice, where neither gets what it is meant to lack. */
  const trade = () => {
    const [a, b] = [rng.int(0, realms - 1), rng.int(0, realms - 1)], x = hand[a].twice, y = hand[b].twice;
    if (x === y || hand[a].missing === y || hand[b].missing === x) return null;
    const i = rng.pick(land.groups[a].filter((p) => provinces[p].resource === x)), j = rng.pick(land.groups[b].filter((p) => provinces[p].resource === y));
    hand[a].twice = y; hand[b].twice = x;
    return { touched: [i, j], back: () => { hand[a].twice = x; hand[b].twice = y; } };
  };
  for (let k = 0; k < dealing.steps; k++) {
    const swap = rng.chance(0.04) ? trade() : null;
    const touched = swap ? swap.touched : rng.chance(0.3) ? [rng.pick(free)] : (() => { const g = rng.pick(land.groups); return rng.chance(0.5) ? [rng.pick(g)] : [rng.pick(g), rng.pick(g)]; })();
    const was = touched.map((i) => ({ ...provinces[i] }));
    if (touched.length === 2) { give(touched[0], was[1].resource); give(touched[1], was[0].resource); } else {
      const i = touched[0], r = owned.has(i) ? provinces[i].resource : rng.pick(sack);
      give(i, r, rng.pick(fits[r]));
    }
    const next = cost();
    if (next.cost <= now.cost + (from ? 0.2 : 1.5) * (1 - k / dealing.steps) ** 3 * rng.next()) {
      now = next;
      if (now.cost < best.cost) { best = now; kept = structuredClone(provinces); bestHand = structuredClone(hand); }
    } else { swap?.back(); touched.forEach((i, n) => { if (touched.indexOf(i) === n) give(i, was[n].resource, was[n].terrain); }); }
  }
  return { ...best, provinces: kept, hand: bestHand };
}
