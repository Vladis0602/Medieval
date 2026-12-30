// Supply and attrition (M6, GDD §5a, §13, D-117). Pure reads of the state; the losses are applied by
// supplyTick in engine/orders/supply.js. Numbers: terrain.json supply, seasons.supply,
// seasons.attrition and climate; buildings.json supplyAdd. Mirrored in tools/maplib.py.
//
//   limit   = (terrain base + river + buildings) × season × (1 at home, hostileMultiplier × what is
//             left after foraging elsewhere, D-120)
//   used    = companies of all field armies a realm has in the province; cavalry counts less when
//             it can graze and more in winter
//   loss    = weather (terrain × season × climate, outside own land only)
//             + a forced march's (engine/forced.js)
//             + overLimitAttrition for each company over the limit (at home too), % HP per game hour
// A commander's traits work on his own army only (D-130): Logistician raises the limit and lowers all
// losses, Winter Campaigner lowers what winter weather takes.
// Garrisons live off their fort's food: they use no supply and lose nothing here. An army on a road
// is in the province on its side of the border.
//   Guests in an ally's land share its limit after the host's armies: realmLimit (D-141).

import { severity, scaledPenalty } from "./economy.js";
import { armyEffects } from "./characters.js";
import { allied } from "./diplomacy.js";
import { forcedLoss } from "./forced.js";
import { greatWorkEffect } from "./greatWorks.js";
import { packSupply } from "./pack.js";
import { legFraction, pointSide } from "./roads.js";
import { seasonAt } from "./seasons.js";
import { MS_PER_DAY } from "./time.js";

/**
 * The share of others' land that still feeds a realm's armies after they foraged it for some time.
 * @param {any} T  terrain.json
 * @param {number} [foraged]  game ms, province.foraged[realm]
 * @returns {number}  1 (untouched) to 0 (eaten bare)
 */
export function forageShare(T, foraged = 0) {
  const { fullDays, emptyDays } = T.supply.foraging;
  return Math.max(0, Math.min(1, (emptyDays - foraged / MS_PER_DAY) / (emptyDays - fullDays)));
}

/**
 * What makes up a province's supply limit for a realm: companies from terrain, river and buildings,
 * then the season's and the owner's multipliers.
 * @param {import("./rules.js").Rules} rules
 * @param {{terrain: string, climate: string, features?: string[]}} geo
 * @param {string} season
 * @param {Record<string, number>} buildings  building id → level
 * @param {boolean} own  the armies' realm owns the province
 * @param {number} [foraged]  how long they have lived off it (game ms); only counts outside own land
 * @param {number} [more]  companies its owner's Great Work feeds there (D-310)
 */
export function supplyParts(rules, geo, season, buildings, own, foraged = 0, more = 0) {
  const T = rules.terrain;
  let built = 0;
  for (const [id, level] of Object.entries(buildings ?? {})) built += (rules.buildings.buildings[id]?.effects?.supplyAdd ?? 0) * level;
  return {
    terrain: T.supply.base[geo.terrain],
    river: geo.features?.includes("river") ? T.supply.riverAdd : 0,
    buildings: built + more,
    season: scaledPenalty(T.seasons.supply[season], severity(T, geo.climate, season)),
    owner: own ? 1 : T.supply.hostileMultiplier,
    forage: own ? 1 : forageShare(T, foraged),
  };
}

/** How many companies a province feeds per realm (supplyParts put together). */
export function supplyLimit(rules, geo, season, buildings, own, foraged = 0, more = 0) {
  const p = supplyParts(rules, geo, season, buildings, own, foraged, more);
  return (p.terrain + p.river + p.buildings) * p.season * p.owner * p.forage;
}

/** Supply slots one company uses. */
export function supplyWeight(T, unit, terrain, season) {
  const w = T.supply.cavalryWeight;
  if (!unit.tags.includes(w.tag)) return 1;
  if (w.grazing.terrains.includes(terrain) && w.grazing.seasons.includes(season)) return w.grazing.weight;
  return (season === "winter" ? w.winter : w.default).weight;
}

/** Supply slots a set of companies uses (damaged ones by what is left of them). */
export function supplyUse(rules, units, terrain, season) {
  let sum = 0;
  for (const [id, n] of Object.entries(units)) if (rules.units[id]) sum += n * supplyWeight(rules.terrain, rules.units[id], terrain, season);
  return sum;
}

/** Supply slots an army uses: less with pack horses (D-298). */
export const armySupplyUse = (rules, army, terrain, season) => supplyUse(rules, army.units, terrain, season) * packSupply(rules, army);

/**
 * % HP per game hour a unit class loses to weather outside its own territory (maplib.attrition);
 * 0 at home.
 */
export function weatherAttrition(T, geo, season, unitClass, ownTerritory) {
  if (ownTerritory) return 0;
  let a = T.seasons.attrition[geo.terrain][season] * severity(T, geo.climate, season);
  if (season === "summer" && T.climate.summerHeatClasses.includes(unitClass)) a += T.climate.effects[geo.climate].summerHeat;
  return a;
}

/** The province an army is in now: on a road, the one on its side of the border. */
export function armyProvince(army, time) {
  const leg = army.move?.leg;
  return leg ? pointSide({ a: leg.a, b: leg.b, f: legFraction(leg, time) }) : army.location;
}

/**
 * The armies of every province, in the order of the state: for the tick systems that ask about every
 * province in turn. Out of date as soon as an army comes, goes or moves.
 * @returns {Map<string, any[]>}  provinces without armies are missing
 */
export function armiesByProvince(state) {
  const out = new Map();
  for (const a of Object.values(state.armies)) {
    const pid = armyProvince(a, state.time);
    const there = out.get(pid);
    if (there) there.push(a);
    else out.set(pid, [a]);
  }
  return out;
}

/** Supply each realm's field armies in a province use now: {realm: slots}. Armies seen only roughly don't count. */
function usesAt(rules, world, state, pid, season, except = null, among = Object.values(state.armies)) {
  const uses = {};
  for (const a of among) {
    if (a.id === except || a.role !== "field" || !a.units || armyProvince(a, state.time) !== pid) continue;
    uses[a.owner] = (uses[a.owner] ?? 0) + armySupplyUse(rules, a, world.provinces[pid].terrain, season);
  }
  return uses;
}

/**
 * What a province feeds of one realm's armies. Guests in an ally's land share its limit (D-120,
 * D-141): the host's armies eat first, then the guests, by need if there isn't enough for all.
 * @param {Record<string, number>} uses  usesAt
 * @returns {{limit: number, taken: number, guest: boolean}}  taken: what the host and other guests take of it
 */
function realmLimit(rules, world, geo, season, state, pid, realmId, uses) {
  const { owner, buildings, foraged } = state.provinces[pid];
  const guest = allied(state, owner, realmId);
  const all = supplyLimit(rules, geo, season, buildings, owner === realmId || guest, foraged[realmId], owner === realmId || guest ? greatWorkEffect(rules, world, state, owner, "supplyAdd") : 0);
  if (!guest) return { limit: all, taken: 0, guest };
  const left = Math.max(0, all - (uses[owner] ?? 0));
  const mine = uses[realmId] ?? 0;
  const others = Object.entries(uses).filter(([r]) => r !== realmId && allied(state, owner, r)).reduce((sum, [, n]) => sum + n, 0);
  const limit = Math.max(left - others, mine > 0 ? (left * mine) / (mine + others) : 0);
  return { limit, taken: all - limit, guest };
}

/**
 * What an army loses per game hour in a province in a season.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {any} army
 * @param {string} pid
 * @param {string} season
 * @param {Record<string, number>} [uses]  supply each realm uses there; default: this army plus all others there now
 * @param {any[]} [among]  the armies of the province, if known already
 * @returns {{limit: number, used: number, over: number, overPct: number, forcedPct: number, byUnit: Record<string, number>, pctPerHour: number}}
 *   byUnit: % per hour per unit type; pctPerHour: the average over the army's companies
 */
export function armyLosses(rules, world, state, army, pid, season, uses, among) {
  const geo = world.provinces[pid];
  const own = state.provinces[pid].owner === army.owner;
  const fx = armyEffects(rules, state, army);
  if (!uses) {
    uses = usesAt(rules, world, state, pid, season, army.id, among);
    uses[army.owner] = (uses[army.owner] ?? 0) + armySupplyUse(rules, army, geo.terrain, season);
  }
  const used = uses[army.owner];
  const share = realmLimit(rules, world, geo, season, state, pid, army.owner, uses);
  const limit = share.limit * (1 + (fx.supplyLimitPct ?? 0));
  const weather = share.guest ? rules.terrain.supply.allied.weatherMultiplier : 1;
  const hardy = 1 + (fx.attritionPct ?? 0);
  const winter = season === "winter" ? 1 + (fx.winterPenaltyPct ?? 0) : 1;
  const over = Math.max(0, used - limit);
  const overPct = over * rules.terrain.supply.overLimitAttrition.perUnitOverPerHour * hardy;
  const forcedPct = army.move ? forcedLoss(rules, state, army, pid) : 0; // a forced march (D-177)
  const byUnit = {};
  let sum = 0;
  let companies = 0;
  for (const [id, n] of Object.entries(army.units)) {
    const u = rules.units[id];
    if (!u || n <= 0) continue;
    byUnit[id] = overPct + forcedPct + weather * weatherAttrition(rules.terrain, geo, season, u.terrainClass, own) * (u.attritionMultiplier?.[geo.terrain] ?? 1) * winter * hardy;
    sum += byUnit[id] * n;
    companies += n;
  }
  return { limit, used, over, overPct, forcedPct, byUnit, pctPerHour: companies ? sum / companies : 0 };
}

/**
 * A province's supply for one realm now: the limit, what its field armies there use, and the
 * weather's toll (% HP per game hour) on the least and the most affected unit class. `fedMs`: how
 * long the land still feeds the armies there now if they stay (this season); null at home or as a guest, without
 * armies there, or when it already doesn't. With `army`, the limit is the one that army's commander makes of it.
 */
export function provinceSupply(rules, world, state, pid, realmId, army = null) {
  const geo = world.provinces[pid];
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  const { buildings, owner, foraged } = state.provinces[pid];
  const own = owner === realmId;
  const uses = usesAt(rules, world, state, pid, season);
  const used = uses[realmId] ?? 0;
  const share = realmLimit(rules, world, geo, season, state, pid, realmId, uses);
  const { guest, taken } = share;
  const weather = rules.terrain.unitClasses.order.map((c) => weatherAttrition(rules.terrain, geo, season, c.class, own) * (guest ? rules.terrain.supply.allied.weatherMultiplier : 1));
  const eaten = foraged[realmId] ?? 0;
  const parts = supplyParts(rules, geo, season, buildings, own || guest, eaten, own || guest ? greatWorkEffect(rules, world, state, owner, "supplyAdd") : 0);
  const limit = share.limit * (1 + (army ? armyEffects(rules, state, army).supplyLimitPct ?? 0 : 0));
  return { own, guest, taken, season, limit, used, over: Math.max(0, used - limit), parts, fedMs: own || guest || used === 0 || used > limit ? null : fedFor(rules.terrain, used / (limit / parts.forage), eaten),
    weatherMin: Math.min(...weather), weatherMax: Math.max(...weather) };
}

/** Game ms until foraging leaves less than the share `need` (0–1] of the land's supply. */
function fedFor(T, need, foraged) {
  const { fullDays, emptyDays } = T.supply.foraging;
  return Math.max(0, (fullDays + (1 - need) * (emptyDays - fullDays)) * MS_PER_DAY - foraged);
}
