// Supply limits and losses to hunger and weather (M6, GDD §13, D-117).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createEngine, buildWorld, days, hours, pairKey, supplyLimit, supplyWeight, supplyUse, armyLosses, armyProvince, weatherAttrition, raisedLevies, forageShare, provinceSupply,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const T = rules.terrain;
const S = T.supply;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const eu = await loadMapFiles("europe", "1200");
const europe = buildWorld(rules, eu.map, eu.scenario);
const W = "prov_westmarch";
const HC = "prov_highcrag";
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${a} ≈ ${b}`);
const WINTER = days(T.seasons.lengthDays * 3);

/** West's army alone in a province: no enemy, no garrison anywhere, so nothing else happens. */
function camp(pid, units, time = 0) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  if (time) Object.assign(s, { time, tick: time / rules.time.economyTickMs, nextTickAt: time + rules.time.economyTickMs });
  s.armies = { army_1: { ...s.armies.army_1, location: pid, units: { ...units }, raiding: true } }; // raiding: it doesn't take the province
  return s;
}
const lossOf = (s, pid = s.armies.army_1.location, season = "spring") => armyLosses(rules, world, s, s.armies.army_1, pid, season);

test("limit, cavalry weights and weather match maplib on every Europe province, season and owner", () => {
  const cases = [];
  for (const p of eu.map.provinces) for (const season of T.seasons.order) for (const own of [true, false]) {
    cases.push({ p, season, own, foragedDays: cases.length % 12, buildings: own ? { farmland: 2, market_town: 1, granary: 3 } : {} });
  }
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys", "sys.path.insert(0, 'tools')", "from maplib import supply_limit, supply_weight",
    "cases = json.load(sys.stdin)",
    "print(json.dumps([[supply_limit(c['p'], c['season'], c['buildings'], c['own'], c['foragedDays']), supply_weight(['Cav'], c['p']['terrain'], c['season']), supply_weight(['Inf'], c['p']['terrain'], c['season'])] for c in cases]))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify(cases), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  JSON.parse(py.stdout).forEach(([limit, cav, inf], i) => {
    const c = cases[i];
    near(supplyLimit(rules, europe.provinces[c.p.id], c.season, c.buildings, c.own, days(c.foragedDays)), limit);
    assert.equal(supplyWeight(T, rules.units.knights, c.p.terrain, c.season), cav);
    assert.equal(supplyWeight(T, rules.units.levy_spearmen, c.p.terrain, c.season), inf);
  });
});

test("the limit: terrain, river, buildings, season by climate, half in others' land", () => {
  const plains = { terrain: "plains", climate: "continental", features: [] };
  const at = (geo, season, buildings = {}, own = true) => supplyLimit(rules, geo, season, buildings, own);
  near(at(plains, "summer"), S.base.plains * T.seasons.supply.summer);
  near(at({ ...plains, features: ["river"] }, "summer") - at(plains, "summer"), S.riverAdd * T.seasons.supply.summer);
  near(at(plains, "summer", { farmland: 2 }) - at(plains, "summer"), 2 * rules.buildings.buildings.farmland.effects.supplyAdd * T.seasons.supply.summer);
  near(at(plains, "summer", {}, false), at(plains, "summer") * S.hostileMultiplier);
  const winter = (climate) => at({ ...plains, climate }, "winter");
  assert.ok(winter("northern") < winter("continental") && winter("continental") < winter("mediterranean"));
});

test("over the limit: every company over costs perUnitOverPerHour, at home too; cavalry grazes in spring", () => {
  const s = camp(W, { levy_spearmen: 20 });
  const l = lossOf(s);
  near(l.over, 20 - l.limit);
  near(l.pctPerHour, l.over * S.overLimitAttrition.perUnitOverPerHour);
  assert.equal(lossOf(camp(W, { levy_spearmen: 3 })).pctPerHour, 0);
  const geo = world.provinces[W];
  assert.equal(geo.terrain, "plains");
  assert.equal(supplyUse(rules, { knights: 4, levy_spearmen: 1 }, geo.terrain, "spring"), 4 * S.cavalryWeight.grazing.weight + 1);
  assert.equal(supplyUse(rules, { knights: 4 }, geo.terrain, "winter"), 4 * S.cavalryWeight.winter.weight);
});

test("a realm's armies in a province share its limit; garrisons and other realms' armies don't count", () => {
  const s = camp(W, { levy_spearmen: 20 });
  const whole = lossOf(s);
  s.armies.army_1.units.levy_spearmen = 12;
  s.armies.army_x = { ...structuredClone(s.armies.army_1), id: "army_x", units: { levy_spearmen: 8 } };
  s.armies.army_g = { ...structuredClone(s.armies.army_x), id: "army_g", role: "garrison" };
  s.armies.army_e = { ...structuredClone(s.armies.army_x), id: "army_e", owner: "east" };
  near(lossOf(s).pctPerHour, whole.pctPerHour, 1e-9);
  // Both really lose the same share in the tick, whichever is counted first; the garrison nothing.
  s.armies = Object.fromEntries(Object.entries(s.armies).filter(([id]) => id !== "army_e"));
  const t = engine.advanceTo(s, hours(5));
  near(t.armies.army_1.units.levy_spearmen / 12, t.armies.army_x.units.levy_spearmen / 8);
  assert.ok(t.armies.army_1.units.levy_spearmen < 12);
  assert.equal(t.armies.army_g.units.levy_spearmen, 8);
});

test("weather: one winter week abroad costs what the terrain says (§22), nothing at home", () => {
  const s = camp(HC, { men_at_arms: 0.2 }, WINTER); // small enough to be fed even there
  const rate = weatherAttrition(T, world.provinces[HC], "winter", "heavy_infantry", false);
  assert.ok(rate > 0);
  const t = engine.advanceTo(s, WINTER + days(7) - 1);
  near(t.armies.army_1.units.men_at_arms / 0.2, (1 - rate / 100) ** 168, 0.01);
  const home = engine.advanceTo(camp(W, { men_at_arms: 1 }, WINTER), WINTER + days(5));
  assert.equal(home.armies.army_1.units.men_at_arms, 1);
});

test("summer heat wears down heavy units abroad in mediterranean land; the Druzhina keeps better in forest and marsh", () => {
  const med = { terrain: "plains", climate: "mediterranean" };
  near(weatherAttrition(T, med, "summer", "heavy_cavalry", false), T.climate.effects.mediterranean.summerHeat);
  assert.equal(weatherAttrition(T, med, "summer", "light_infantry", false), 0);
  assert.equal(weatherAttrition(T, med, "summer", "heavy_cavalry", true), 0);
  const GW = "prov_greenwood";
  const s = camp(GW, { knights: 0.1, druzhina: 0.1 }, WINTER);
  s.provinces[GW].owner = "east";
  const { byUnit } = lossOf(s, GW, "winter");
  assert.equal(world.provinces[GW].terrain, "forest");
  near(byUnit.druzhina, byUnit.knights * rules.units.druzhina.attritionMultiplier.forest);
});

test("a marching army is supplied by the province on its side of the border", () => {
  const s = camp(W, { levy_spearmen: 1 });
  s.armies.army_1.move = { leg: { a: W, b: "prov_greenwood", fromFrac: 0, toFrac: 1, startAt: 0, endAt: 100 } };
  assert.equal(armyProvince(s.armies.army_1, 40), W);
  assert.equal(armyProvince(s.armies.army_1, 60), "prov_greenwood");
});

test("an army in a battle is spared until it ends", () => {
  const s = camp(W, { levy_spearmen: 20 });
  s.armies.army_2 = { ...structuredClone(s.armies.army_1), id: "army_2", owner: "east", units: { levy_spearmen: 20 } };
  s.battles.battle_9 = { id: "battle_9", provinceId: W, road: null, sides: { a: { realm: "east", armies: ["army_2"] }, b: { realm: "west", armies: ["army_1"] } }, scheduleId: null };
  assert.equal(engine.advanceTo(s, hours(2)).armies.army_1.units.levy_spearmen, 20);
});

test("levies lost to hunger leave their home's count, so its pool regrows; the last company's end is logged", () => {
  const s = camp(W, { levy_spearmen: 20 });
  s.armies.army_1.homes = { [W]: { levy_spearmen: 4 } };
  const t = engine.advanceTo(s, days(1));
  near(raisedLevies(t)[W] / 4, t.armies.army_1.units.levy_spearmen / 20);
  // The army marches while its last remains fade: it is gone, with its arrival cancelled.
  let d = camp(HC, { levy_spearmen: 0.0101 }, WINTER);
  d.relations[pairKey("west", "east")] = { status: "war", since: 0 };
  const r = engine.applyOrder(d, order("player_1", "Move", { armyId: "army_1", provinceId: "prov_ironhold" }), d.time);
  assert.equal(r.ok, true, r.reason);
  d = engine.advanceTo(r.state, d.time + hours(8));
  assert.equal(d.armies.army_1, undefined);
  assert.equal(d.events.find((e) => e.type === "ArmyDestroyed").payload.reason, "attrition");
  assert.equal(d.scheduled.some((x) => x.type === "ArmyArrived"), false);
});

test("others' land is eaten bare: full for fullDays, then less, nothing at emptyDays; it recovers when they leave", () => {
  const F = S.foraging;
  assert.deepEqual([0, F.fullDays, (F.fullDays + F.emptyDays) / 2, F.emptyDays, 99].map((d) => forageShare(T, days(d))), [1, 1, 0.5, 0, 0]);
  const limitAt = (s, pid = HC) => provinceSupply(rules, world, s, pid, "west").limit;
  const SUMMER = days(T.seasons.lengthDays); // no weather losses there in summer
  const s = camp(HC, { levy_spearmen: 0.7 }, SUMMER);
  const first = limitAt(s);
  const fed = Math.round(provinceSupply(rules, world, s, HC, "west").fedMs);
  assert.ok(fed > days(F.fullDays) && fed < days(F.emptyDays));
  const before = engine.advanceTo(s, SUMMER + fed - hours(1)), after = engine.advanceTo(s, SUMMER + fed + hours(2));
  assert.equal(before.armies.army_1.units.levy_spearmen, 0.7, "a small army is fed until then");
  assert.ok(after.armies.army_1.units.levy_spearmen < 0.7, "and hungry afterwards: no free parking");
  const bare = engine.advanceTo(s, SUMMER + days(F.emptyDays + 3));
  assert.equal(bare.provinces[HC].foraged.west, days(F.emptyDays), "no more than bare");
  assert.equal(limitAt(bare), 0);
  assert.ok(provinceSupply(rules, world, bare, HC, "east").limit > 0, "only for the realm that ate it");
  const gone = structuredClone(bare);
  gone.armies.army_1.location = W;
  const back = engine.advanceTo(gone, gone.time + days(2));
  assert.equal(back.provinces[HC].foraged.west, days(F.emptyDays - 2 * F.recoverPerDay));
  assert.deepEqual(engine.advanceTo(gone, gone.time + days(F.emptyDays / F.recoverPerDay)).provinces[HC].foraged, {});
  assert.ok(first > 0);
});

test("own land is never eaten bare, and a captured province forgets what its new owner took", () => {
  assert.deepEqual(engine.advanceTo(camp(W, { levy_spearmen: 1 }), days(5)).provinces[W].foraged, {});
  const s = camp(HC, { levy_spearmen: 1 });
  s.provinces[HC].foraged = { west: days(9), east: days(4) };
  s.provinces[HC].owner = "west";
  assert.equal(provinceSupply(rules, world, s, HC, "west").parts.forage, 1);
  assert.deepEqual(Object.keys(engine.advanceTo(s, hours(1)).provinces[HC].foraged), ["east"]);
});

test("one jump through a hungry winter equals many steps", () => {
  const s = camp(HC, { levy_spearmen: 6, knights: 2 }, WINTER);
  const end = WINTER + days(3) + 777;
  let step = s;
  while (step.time < end) step = engine.advanceTo(step, Math.min(end, step.time + hours(1) + 4321));
  assert.deepEqual(step, engine.advanceTo(s, end));
  assert.ok(step.armies.army_1.units.levy_spearmen < 6);
});

test("no realm of All Europe starts with an army its capital can't feed (D-244)", async () => {
  const { armyLosses } = await import("../../engine/supply.js");
  const { createGame } = await import("../../host/loadGame.js");
  const { engine, world: w, state } = await createGame("europe_full", "1200", 1);
  const field = Object.values(state.armies).filter((a) => a.role === "field");
  assert.equal(field.length, w.scenario.realms.length);
  for (const a of field) assert.equal(armyLosses(engine.rules, w, state, a, a.location, w.scenario.startSeason).pctPerHour, 0, a.owner);
});
