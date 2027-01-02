// Levies (M6, GDD §12, D-114): pools, regrowth for manpower, RaiseLevies and Disband, and where an
// army's levies came from, on the tiny test map (west at war with east).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, levyLimit, levyStatus, raisedLevies, moraleTarget, rosterProblem, realmRoster, armyUpkeep, productionByProvince, levyCost, isLevied } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", I = "prov_ironhold";
const L = rules.data.economy.levies;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

/** A west game with morale at rest and full pools. */
function setup() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  for (const [pid, p] of Object.entries(s.provinces)) {
    p.morale = moraleTarget(rules, world, s, pid).target;
    p.levyPool = levyLimit(rules, world.provinces[pid], p);
  }
  s.realms.west.resources.manpower = 1000;
  return s;
}
const give = (state, type, payload, time = state.time) => engine.applyOrder(state, order("player_1", type, payload), time);
function ok(state, type, payload, time) {
  const r = give(state, type, payload, time);
  assert.equal(r.ok, true, `${type} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function no(state, type, payload, code) {
  const r = give(state, type, payload);
  assert.equal(r.code, code, r.reason);
  assert.deepEqual(r.state, state, "nothing changed");
}
const raise = (s, pid, n, unit = "levy_spearmen") => ok(s, "RaiseLevies", { provinceId: pid, units: { [unit]: n } });
const total = (a) => Object.values(a.units).reduce((x, n) => x + n, 0);

test("limit: terrain base × morale%, plus levyPoolAdd per Farmland level", () => {
  const prov = { morale: 50, buildings: {} };
  assert.equal(levyLimit(rules, world.provinces[W], prov), rules.terrain.levyPool.plains * 0.5);
  const farm = rules.buildings.buildings.farmland.effects.levyPoolAdd;
  assert.equal(levyLimit(rules, world.provinces[W], { morale: 50, buildings: { farmland: 2 } }), rules.terrain.levyPool.plains * 0.5 + 2 * farm);
});

test("RaiseLevies takes them from the pool, musters for 2 h and joins the army there", () => {
  const s0 = setup();
  const pool = s0.provinces[W].levyPool;
  const s1 = raise(s0, W, 3);
  near(s1.provinces[W].levyPool, pool - 3);
  assert.equal(raisedLevies(s1)[W], 3, "mustering companies count as raised");
  const before = engine.advanceTo(s1, hours(2) - 1);
  assert.equal(before.armies.army_1.units.levy_spearmen, s0.armies.army_1.units.levy_spearmen);
  const s2 = engine.advanceTo(s1, hours(2));
  assert.equal(s2.armies.army_1.units.levy_spearmen, s0.armies.army_1.units.levy_spearmen + 3);
  assert.deepEqual(s2.armies.army_1.homes, { [W]: { levy_spearmen: 3 } });
  assert.deepEqual(s2.provinces[W].muster, []);
  assert.deepEqual(s2.events.filter((e) => e.type.startsWith("Levies")).map((e) => e.type), ["LeviesRaised", "LeviesMustered"]);
  assert.deepEqual(s1.realms, s0.realms, "raising costs nothing");
});

test("with no army in the province a new one forms, and levies cost grain only", () => {
  const s = engine.advanceTo(raise(setup(), G, 2), hours(2));
  const a = Object.values(s.armies).find((x) => x.owner === "west" && x.location === G && x.role === "field");
  assert.deepEqual([a.units, a.homes], [{ levy_spearmen: 2 }, { [G]: { levy_spearmen: 2 } }]);
  assert.deepEqual(armyUpkeep(rules, a), { grain: 2 * rules.data.units.economy.upkeep.levyGrainPerHour });
});

test("RaiseLevies is refused: not enough, professionals, missing building, foreign land, enemy there, bad counts", () => {
  const s = setup();
  const p = (units, provinceId = W) => ({ provinceId, units });
  no(s, "RaiseLevies", p({ levy_spearmen: 99 }), "NotEnoughLevies");
  no(s, "RaiseLevies", p({ men_at_arms: 1 }), "NotLevy");
  no(s, "RaiseLevies", p({ levy_bowmen: 1 }), "BuildingRequired");
  no(s, "RaiseLevies", p({ nonsense: 1 }), "UnknownUnit");
  no(s, "RaiseLevies", p({ levy_spearmen: 1 }, I), "NotOwner");
  no(s, "RaiseLevies", p({ levy_spearmen: 1 }, "prov_nowhere"), "UnknownProvince");
  for (const bad of [0, -1, 0.5]) no(s, "RaiseLevies", p({ levy_spearmen: bad }), "BadPayload");
  const enemy = structuredClone(s);
  enemy.armies.army_2.location = G;
  no(enemy, "RaiseLevies", p({ levy_spearmen: 1 }, G), "EnemyPresent");
  s.provinces[W].buildings.archery_range = 1;
  assert.equal(raise(s, W, 1, "levy_bowmen").provinces[W].muster.length, 1);
});

test("a levy unique takes the base levy's place in its culture's roster", () => {
  const unique = Object.values(rules.units).find((u) => u.kind === "levy" && u.replaces);
  const roster = realmRoster(rules.units, unique.culture, "levy");
  assert.ok(roster.includes(unique.id) && !roster.includes(unique.replaces));
  assert.equal(rosterProblem(rules.units, unique.replaces, unique.culture, "levy"), "ReplacedByUnique");
  assert.equal(rosterProblem(rules.units, unique.id, "nobody", "levy"), "WrongCulture");
});

test("a pool regrows regenPerDay a day for manpower, faster in spring, and stops at its limit", () => {
  const s = setup();
  s.provinces[W].levyPool = 0;
  const day = engine.advanceTo(s, days(1));
  const grown = L.regenPerDay * L.regenSeason.spring;
  near(day.provinces[W].levyPool, grown);
  const idle = engine.advanceTo(setup(), days(1));
  near(idle.realms.west.resources.manpower - day.realms.west.resources.manpower, grown * L.manpowerPerCompany);
  const summer = engine.advanceTo({ ...setup() }, days(8));
  const low = structuredClone(summer);
  low.provinces[W].levyPool = 0;
  near(engine.advanceTo(low, low.time + days(1)).provinces[W].levyPool, L.regenPerDay * L.regenSeason.summer);
  const full = engine.advanceTo(s, days(30));
  near(full.provinces[W].levyPool, levyLimit(rules, world.provinces[W], full.provinces[W]));
});

test("without manpower pools stand still; too little is shared evenly", () => {
  const s = setup();
  for (const pid of [W, G]) { s.provinces[pid].levyPool = 0; s.provinces[pid].morale = 0; s.provinces[pid].buildings = { farmland: 3 }; }
  s.realms.west.resources.manpower = 0;
  const step = engine.advanceTo(s, rules.time.economyTickMs);
  near(step.provinces[W].levyPool, 0); near(step.provinces[G].levyPool, 0);
  s.realms.west.resources.manpower = 0.1;
  const shared = engine.advanceTo(s, rules.time.economyTickMs);
  near(shared.provinces[W].levyPool, 0.05 / L.manpowerPerCompany, 1e-9);
  near(shared.provinces[G].levyPool, 0.05 / L.manpowerPerCompany, 1e-9);
  near(shared.realms.west.resources.manpower, 0);
});

test("raised companies hold their place in the pool; lost ones regrow; an enemy in the province stops it", () => {
  const pool = setup().provinces[W].levyPool;
  const s = engine.advanceTo(raise(setup(), W, 4), days(20));
  near(s.provinces[W].levyPool, pool - 4);
  assert.equal(levyStatus(rules, world, s, W).nextDays, null, "no room for more");
  const lost = structuredClone(s);
  lost.armies.army_1.units.levy_spearmen -= 4;
  lost.armies.army_1.homes = {};
  assert.ok(engine.advanceTo(lost, s.time + days(2)).provinces[W].levyPool > s.provinces[W].levyPool + 0.9);
  const besieged = setup();
  besieged.provinces[G].levyPool = 0;
  besieged.armies.army_2.location = G;
  assert.equal(engine.advanceTo(besieged, hours(5)).provinces[G].levyPool, 0);
});

test("Disband sends each home's survivors back to its pool; professionals and the army stay", () => {
  let s = engine.advanceTo(raise(setup(), W, 3), hours(2));
  s = structuredClone(s);
  s.armies.army_1.homes = { [W]: { levy_spearmen: 1.5 }, [G]: { levy_spearmen: 1 } };
  s.provinces[W].levyPool = 0; s.provinces[G].levyPool = 0;
  s.armies.army_1.units = { levy_spearmen: 2.5, knights: 1 };
  const d = ok(s, "Disband", { armyId: "army_1" });
  assert.deepEqual([d.armies.army_1.units, d.armies.army_1.homes], [{ knights: 1 }, {}]);
  near(d.provinces[W].levyPool, 1.5); near(d.provinces[G].levyPool, 1);
  no(d, "Disband", { armyId: "army_1" }, "NoLevies");
});

test("levies without a home join the pool where they are, up to its limit; an empty army goes and frees its commander", () => {
  const s = setup();
  const c = Object.values(s.characters).find((x) => x.realmId === "west");
  s.armies.army_1.units = { levy_spearmen: 40 };
  s.armies.army_1.commanderId = c.id;
  c.armyId = "army_1";
  s.provinces[W].levyPool = 1;
  const d = ok(s, "Disband", { armyId: "army_1" });
  near(d.provinces[W].levyPool, levyLimit(rules, world.provinces[W], d.provinces[W]));
  assert.equal(d.armies.army_1, undefined);
  assert.deepEqual([d.characters[c.id].armyId, d.characters[c.id].location], [null, W]);
});

test("Disband is refused for others' armies, garrisons, on the move, on a road, abroad and in battle", () => {
  const s = setup();
  const with1 = (patch) => { const t = structuredClone(s); Object.assign(t.armies.army_1, patch); return t; };
  no(s, "Disband", { armyId: "army_2" }, "NotOwner");
  no(s, "Disband", { armyId: "army_99" }, "UnknownArmy");
  no(s, "Disband", { armyId: "army_4" }, "NotFieldArmy");
  no(with1({ location: "prov_highcrag" }), "Disband", { armyId: "army_1" }, "NotOwnProvince");
  no(with1({ road: { a: W, b: G, f: 0.3 } }), "Disband", { armyId: "army_1" }, "OnRoad");
  no(ok(s, "Move", { armyId: "army_1", provinceId: G }), "Disband", { armyId: "army_1" }, "ArmyMoving");
  const fight = structuredClone(s);
  fight.battles.battle_1 = { id: "battle_1", provinceId: W, sides: { a: { realm: "east", armies: ["army_2"] }, b: { realm: "west", armies: ["army_1"] } } };
  assert.equal(engine.checkOrder(fight, order("player_1", "Disband", { armyId: "army_1" })).code, "InBattle");
});

test("Merge and Split carry the homes along; a home's levies stay together", () => {
  const s = setup();
  s.armies.army_1.units = { levy_spearmen: 5, knights: 1 };
  s.armies.army_1.homes = { [W]: { levy_spearmen: 2 }, [G]: { levy_spearmen: 1 } };
  const split = ok(s, "Split", { armyId: "army_1", units: { levy_spearmen: 2 } });
  const id = split.events.at(-1).payload.newArmyId;
  assert.deepEqual(split.armies[id].homes, { [G]: { levy_spearmen: 1 }, [W]: { levy_spearmen: 1 } });
  assert.deepEqual(split.armies.army_1.homes, { [W]: { levy_spearmen: 1 } });
  const back = ok(split, "Merge", { armyId: id, intoArmyId: "army_1" });
  assert.deepEqual(back.armies.army_1.homes, { [W]: { levy_spearmen: 2 }, [G]: { levy_spearmen: 1 } });
});

test("battle losses fall on every home alike, and never leave more homes than companies", () => {
  let s = setup();
  s.armies.army_1.units = { levy_spearmen: 6 };
  s.armies.army_1.homes = { [W]: { levy_spearmen: 4 } };
  s.armies.army_1.location = I;
  s.armies.army_1.location = G;
  s = ok(s, "Move", { armyId: "army_1", provinceId: I });
  let seen = 0;
  for (let h = 6; h <= 24 * 14; h += 6) {
    s = engine.advanceTo(s, hours(h));
    const a = s.armies.army_1;
    if (!a) break;
    const n = a.units.levy_spearmen ?? 0, home = a.homes[W]?.levy_spearmen ?? 0;
    near(home, (n * 4) / 6);
    if (n < 6) seen += 1;
  }
  assert.ok(seen > 0 || !s.armies.army_1, "the army fought");
});

test("a captured province loses its pool and musters, and its levies serve on without a home", () => {
  const s = setup();
  s.armies.army_1.location = W;
  s.armies.army_1.homes = { [G]: { levy_spearmen: 2 }, [W]: { levy_spearmen: 1 } };
  for (const a of Object.values(s.armies)) if (a.location === G && a.role === "garrison") delete s.armies[a.id];
  s.armies.army_2.location = G;
  const strength = total(s.armies.army_1);
  const c = engine.advanceTo(s, hours(rules.buildings.capture.holdHours + 1));
  assert.equal(c.provinces[G].owner, "east");
  assert.ok(c.provinces[G].levyPool < 0.2, "regrows from nothing");
  assert.deepEqual(c.armies.army_1.homes, { [W]: { levy_spearmen: 1 } });
  assert.equal(total(c.armies.army_1), strength, "they keep serving");
});

test("one jump equals small steps, and the input state is untouched", () => {
  const s = raise(setup(), W, 4);
  const copy = structuredClone(s);
  const jump = engine.advanceTo(s, days(9));
  let step = s;
  for (let t = hours(5); t < days(9); t += hours(5) + 1) step = engine.advanceTo(step, t);
  assert.deepEqual(engine.advanceTo(step, days(9)), jump);
  assert.deepEqual(s, copy);
});

// ---- the price of raising levies (D-115) ----
const cost = L.whileRaised;

test("one raised company costs its province the full gold and grain penalty, others nothing, from the moment it musters", () => {
  const s = setup();
  const before = productionByProvince(rules, world, s);
  const after = productionByProvince(rules, world, raise(s, W, 1));
  for (const r of Object.keys(before[W])) near(after[W][r], before[W][r] * (1 - (cost.productionPct[r] ?? 0)));
  assert.deepEqual(after[G], before[G]);
  assert.deepEqual(productionByProvince(rules, world, raise(s, W, 4)), after, "more companies cost no more");
  const c = levyCost(rules, world, s, W);
  near(c.lost.gold, before[W].gold * cost.productionPct.gold);
  assert.deepEqual([c.active, c.morale, Object.keys(c.lost).sort()], [false, cost.morale, ["gold", "grain"]]);
});

test("the penalty doubles in Autumn and ends when the levies are disbanded or dead", () => {
  const s = raise(setup(), W, 2);
  const autumn = engine.advanceTo(s, days(rules.terrain.seasons.lengthDays * 2 + 1));
  const free = structuredClone(autumn);
  for (const a of Object.values(free.armies)) a.homes = {};
  const [now, normal] = [autumn, free].map((x) => productionByProvince(rules, world, x)[W]);
  near(now.grain, normal.grain * (1 - 2 * cost.productionPct.grain));
  near(now.gold, normal.gold * (1 - 2 * cost.productionPct.gold));
  const home = ok(autumn, "Disband", { armyId: "army_1" });
  near(productionByProvince(rules, world, home)[W].grain, normal.grain);
});

test("morale heads 10 lower while levies are raised and recovers after; every levy still gets home", () => {
  const s = raise(setup(), W, 4);
  const rest = moraleTarget(rules, world, setup(), W).target;
  const low = structuredClone(engine.advanceTo(s, days(2)));
  near(low.provinces[W].morale, rest + cost.morale);
  low.armies.army_1.units.levy_spearmen = 4; // only the raised ones, without the starting levies
  delete low.armies.army_1.units.levy_bowmen;
  const back = ok(low, "Disband", { armyId: "army_1" });
  assert.ok(back.provinces[W].levyPool >= 4, `${back.provinces[W].levyPool}: the lower limit costs nobody`);
  const end = engine.advanceTo(back, back.time + days(2));
  const { target, parts } = moraleTarget(rules, world, end, W);
  assert.equal(parts.levies, 0);
  near(end.provinces[W].morale, target);
});

test("levies without a home cost no production", () => {
  const s = setup();
  assert.equal(isLevied(s, W), false, "the starting army's levies");
  assert.equal(isLevied(raise(s, W, 1), W), true);
});

test("every levy archer needs an Archery Range of level 1, Longbowmen too (D-263)", () => {
  const archers = Object.keys(rules.units).filter((u) => rules.units[u].kind === "levy" && rules.units[u].tags.includes("Ranged"));
  assert.deepEqual(archers.sort(), ["levy_bowmen", "longbowmen"]);
  for (const u of archers) assert.deepEqual(rules.buildings.unitRequirements[u], { archery_range: 1 });
});
