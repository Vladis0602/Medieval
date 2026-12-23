// Trade routes between allies (M10, GDD §18a, D-142): which way goods go from one realm's capital
// to another's, how long they take and how much is lost on the way. Pure reads; the orders,
// contracts and shipments are in engine/orders/trade.js. Also the fair rate the engine suggests. Numbers: economy.json `trade` and the
// effects of Trading Post and Port in buildings.json.
//
//   A route is the shortest way by km over land links (straits and passes included) and sea legs
//   between two Ports, through provinces of the two realms and their allies. A province where an
//   enemy stands in the city (besieged or occupied) is closed.

import { allied } from "./diplomacy.js";
import { baseProduction } from "./economy.js";
import { greatCircleKm } from "./morale.js";

/**
 * @typedef {object} TradeRoute
 * @property {string[]} path       province ids, capital to capital
 * @property {[string, string][]} sea  the legs of it that go by sea
 * @property {number} km           sea legs count seaRouteDistanceFactor times their straight distance
 * @property {number} hours        game hours on the way
 * @property {number} loss         share of the goods lost on the way, 0–1
 */

/**
 * What a unit of each tradable resource is worth in gold, by how scarce it is on this map (D-143):
 * the average province's gold output ÷ its output of the resource (tools/maplib.py fair_values).
 * It depends only on the land, so it never changes during a game. A resource the map doesn't
 * produce keeps its economy.json resourceValue.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @returns {Record<string, number>}
 */
export function fairValues(rules, world) {
  const { resourceValue, trade } = rules.data.economy;
  const sum = Object.fromEntries(trade.resources.map((r) => [r, 0]));
  for (const pid of world.provinceIds) {
    const out = baseProduction(rules.terrain, world.provinces[pid]);
    for (const r of trade.resources) sum[r] += out[r];
  }
  return Object.fromEntries(trade.resources.map((r) => [r, sum.gold > 0 && sum[r] > 0 ? sum.gold / sum[r] : resourceValue[r]]));
}

const worth = (values, goods) => Object.entries(goods ?? {}).reduce((total, [r, n]) => total + n * values[r], 0);

/** How much of `resource` is a fair price for these goods. Both sides lose the same share on the way, so the loss doesn't count. */
export const fairPrice = (values, goods, resource) => worth(values, goods) / values[resource];

/**
 * How fair a deal is for the one who gives `give`: what he gets ÷ what he gives, in fair value.
 * 1 is fair, above 1 is good for him; null for a gift.
 * @param {Record<string, number>} values  fairValues
 * @param {{give?: Record<string, number>, get?: Record<string, number>}} deal
 */
export function dealFairness(values, { give, get }) {
  const [out, back] = [worth(values, give), worth(values, get)];
  return out > 0 && back > 0 ? back / out : null;
}

/** Can goods of `realm` and its allies pass this province now? */
export function openToTrade(state, realm, pid) {
  const p = state.provinces[pid];
  return (p.owner === realm || allied(state, realm, p.owner)) && !p.occupation;
}

/** Level × an effect, over a province's buildings. */
function effectAt(rules, state, pid, effect, levels = (n) => n) {
  let sum = 0;
  for (const [id, n] of Object.entries(state.provinces[pid].buildings ?? {})) sum += (rules.buildings.buildings[id]?.effects?.[effect] ?? 0) * levels(n);
  return sum;
}

const hasPort = (rules, state, pid) => effectAt(rules, state, pid, "enablesSeaTrade") > 0;

/** Every way out of a province: [{id, km, sea}]. */
function waysFrom(rules, world, state, pid, ports) {
  const land = world.provinces[pid].neighbors.map((n) => ({ id: n.id, km: n.km, sea: false }));
  if (!ports.includes(pid)) return land;
  const factor = rules.data.economy.trade.seaRouteDistanceFactor;
  return [...land, ...ports.filter((q) => q !== pid).map((q) => ({ id: q, km: greatCircleKm(world.provinces[pid], world.provinces[q]) * factor, sea: true }))];
}

/**
 * The shortest open route between two allied realms' capitals, or null. Ties go to the lower id.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a member's view: allies see each other's land
 * @param {string} from
 * @param {string} to
 * @returns {TradeRoute|null}
 */
export function tradeRoute(rules, world, state, from, to) {
  const start = state.realms[from]?.capital;
  const goal = state.realms[to]?.capital;
  if (!start || !goal || !allied(state, from, to)) return null;
  const open = new Set(world.provinceIds.filter((pid) => openToTrade(state, from, pid)));
  if (!open.has(start) || !open.has(goal)) return null;
  const ports = [...open].filter((pid) => hasPort(rules, state, pid));
  const best = { [start]: { km: 0, prev: null, sea: false } };
  const done = new Set();
  for (;;) {
    let cur = null;
    for (const [pid, x] of Object.entries(best)) if (!done.has(pid) && (cur === null || x.km < best[cur].km || (x.km === best[cur].km && pid < cur))) cur = pid;
    if (cur === null) return null;
    if (cur === goal) break;
    done.add(cur);
    for (const n of waysFrom(rules, world, state, cur, ports)) {
      const km = best[cur].km + n.km;
      if (open.has(n.id) && !done.has(n.id) && !(best[n.id]?.km <= km)) best[n.id] = { km, prev: cur, sea: n.sea };
    }
  }
  const path = [];
  const sea = [];
  for (let pid = goal; pid !== null; pid = best[pid].prev) {
    path.unshift(pid);
    if (best[pid].sea) sea.unshift([best[pid].prev, pid]);
  }
  const km = best[goal].km;
  return { path, sea, km, hours: km / rules.data.economy.trade.caravanSpeedKmh, loss: carriageLoss(rules, state, path, sea, best) };
}

/**
 * The share lost: by distance up to the cap; a better Port at either end of a sea leg cuts that
 * leg's part, Trading Posts anywhere on the way the whole.
 */
function carriageLoss(rules, state, path, sea, best) {
  const T = rules.data.economy.trade;
  const km = best[path.at(-1)].km;
  if (!(km > 0)) return 0;
  let saved = 0; // km at sea that cost nothing
  for (const [a, b] of sea) {
    const cut = Math.max(...[a, b].map((pid) => effectAt(rules, state, pid, "seaRouteLossReductionPct", (n) => Math.max(0, n - 1))));
    saved += (best[b].km - best[a].km) * Math.min(1, cut);
  }
  const posts = path.reduce((sum, pid) => sum + effectAt(rules, state, pid, "routeLossReductionPct"), 0);
  return Math.min(T.carriageLossCap, (km / 500) * T.carriageLossPer500Km) * (1 - saved / km) * (1 - Math.min(T.tradingPostMaxReduction, posts));
}

/** Is a route found earlier still open? It may no longer be the shortest. */
export const routeOpen = (rules, state, realm, route) => route.path.every((pid) => openToTrade(state, realm, pid)) && route.sea.flat().every((pid) => hasPort(rules, state, pid));
