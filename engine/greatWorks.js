// Great Works (GDD §7, D-310): one per realm, in the capital it starts with, built in stages. Pure
// reads; the orders are in engine/orders/greatWorks.js, the numbers in engine/data/great_works.json.
//
// state.greatWorks[realm] = {stage, job}: the stages finished, and the one under way (null: none);
// no entry until the realm begins. The benefit counts once every stage is finished, and only while
// the realm holds the city: lost with it, back with it.

/** @typedef {{provinceId: string, kind: string, name: string, text: string}} GreatWork  world.realms[id].greatWork */

const NONE = Object.freeze({ stage: 0, job: null });

/** How far a realm's Great Work is. For reading only. @returns {{stage: number, job: any}} */
export const greatWorkState = (state, realmId) => state.greatWorks?.[realmId] ?? NONE;

/** Is a stage of its owner's Great Work under way in this province? It keeps the builders there: nothing else is built until it ends. */
export function greatWorkUnderWay(world, state, pid) {
  const { owner } = state.provinces[pid];
  return world.realms[owner]?.greatWork?.provinceId === pid && Boolean(greatWorkState(state, owner).job);
}

/** Is anything being built in this province, or waiting to be? */
export const buildersBusy = (world, state, pid) => state.provinces[pid].construction.length > 0 || greatWorkUnderWay(world, state, pid);

/** Is a realm's Great Work finished, and the city in its hands? */
export function greatWorkActive(rules, world, state, realmId) {
  const work = world.realms[realmId]?.greatWork;
  return Boolean(work) && greatWorkState(state, realmId).stage >= rules.data.greatWorks.stages && state.provinces[work.provinceId].owner === realmId;
}

/** What a realm's Great Work gives now of one effect: 0 without it. @param {string} effect  see great_works.json */
export function greatWorkEffect(rules, world, state, realmId, effect) {
  if (!greatWorkState(state, realmId).stage || !greatWorkActive(rules, world, state, realmId)) return 0;
  return rules.data.greatWorks.kinds[world.realms[realmId].greatWork.kind].effects[effect] ?? 0;
}

/** What a realm pays for something: companies, engines and ships ("force") cost less gold with an Arsenal, buildings, forts and roads ("build") less of everything with a Masters' Lodge. */
export function realmCost(rules, world, state, realmId, what, cost) {
  const pct = greatWorkEffect(rules, world, state, realmId, what === "force" ? "forceGoldPct" : "buildCostPct");
  if (!pct) return cost;
  return Object.fromEntries(Object.entries(cost).map(([r, v]) => [r, what === "force" && r !== "gold" ? v : Math.round(v * (1 + pct))]));
}

/** How long it takes a realm. @param {"force"|"build"} what */
export const realmHours = (rules, world, state, realmId, what, hours) => hours * (1 + greatWorkEffect(rules, world, state, realmId, what === "force" ? "forceTimePct" : "buildTimePct"));

/** Take `need` from what there is most of, whole units, until all that is touched is level. */
function fromTheMost(have, need) {
  const left = Object.entries(have).map(([r, v]) => ({ r, v: Math.floor(Math.max(0, v)) })).sort((a, b) => b.v - a.v || (a.r < b.r ? -1 : 1));
  const total = left.reduce((s, x) => s + x.v, 0);
  if (total <= need) return Object.fromEntries(left.map((x) => [x.r, x.v]));
  // The level they are taken down to: the highest at which the piles above it hold enough.
  let above = 0, level = 0;
  for (let i = 0; i < left.length; i++) {
    above += left[i].v;
    level = (above - need) / (i + 1);
    if (level >= (left[i + 1]?.v ?? 0)) break;
  }
  const take = left.map((x) => ({ ...x, n: Math.max(0, x.v - Math.ceil(level)) }));
  let rest = need - take.reduce((s, x) => s + x.n, 0);
  for (const x of take) if (rest > 0 && x.n < x.v) { x.n += 1; rest -= 1; }
  return Object.fromEntries(take.map((x) => [x.r, x.n]));
}

/**
 * What the next stage costs a realm now.
 * @returns {{gold: number, goods: number, cost: Record<string, number>, short: string[]}}
 *   goods: how many in all; cost: gold and what would be taken of each; short: what it lacks ("gold", "goods")
 */
export function greatWorkCost(rules, world, state, realmId) {
  const G = rules.data.greatWorks;
  const owned = world.provinceIds.reduce((n, pid) => n + Number(state.provinces[pid].owner === realmId), 0);
  const size = Math.max(G.minProvinces, owned);
  const gold = G.goldPerProvince * size, goods = G.goodsPerProvince * size;
  const have = state.realms[realmId].resources;
  const taken = fromTheMost(Object.fromEntries(G.goods.map((r) => [r, have[r] ?? 0])), goods);
  const short = [];
  if ((have.gold ?? 0) < gold) short.push("gold");
  if (Object.values(taken).reduce((s, v) => s + v, 0) < goods) short.push("goods");
  return { gold, goods, cost: { gold, ...Object.fromEntries(Object.entries(taken).filter(([, v]) => v > 0)) }, short };
}
