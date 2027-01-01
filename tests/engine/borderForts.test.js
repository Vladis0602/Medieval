// Border forts (GDD §7, D-208) on the tiny test map: building them towards a neighbour by land, a manned one
// that helps its defenders, holds attackers up and sees across the border, an empty one that only looks out,
// what a storm costs it, and beaten armies that stop at it. West owns Westmarch and Greenwood, east Ironhold
// and Highcrag; the scenario starts them at war.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, hours, days, forecastBattle, visibleState, enemyArmyIn, fortPoint, fortAt, mannedBy, heldAtFort, fortsOnWay,
  fortBorders, borderFortCost, borderFortUpkeep, realmUpkeep, hostile, planMove, stormHours, armySight, provinceSight, BORDER_FORT_ID, MS_PER_HOUR,
} from "../../engine/index.js";
import { applyCaptureOption } from "../../engine/capture.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const PLAYER = { west: "p_west", east: "p_east" };
const B = rules.buildings;
/** A border by land between the two realms: [west's province, east's]. */
const [HOME, FAR] = world.provinceIds.flatMap((pid) => fortBorders(world.provinces[pid], B).map((to) => [pid, to]))
  .find(([a, b]) => files.scenario.provinces[a].owner === "west" && files.scenario.provinces[b].owner === "east");
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);

/** Only these armies: {id, owner, at, units, road?}; a fort of `level` in HOME towards FAR. */
function setup({ level = 0, armies = [] } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  const blank = Object.values(s.armies)[0];
  s.armies = {};
  for (const c of Object.values(s.characters)) c.armyId = null;
  for (const a of armies) s.armies[a.id] = { ...structuredClone(blank), id: a.id, owner: a.owner, location: a.at, units: a.units, commanderId: null, role: "field", move: null, road: a.road ?? null };
  if (level) s.provinces[HOME].borderForts[FAR] = { level, f: B.borderForts.position };
  Object.assign(s.realms.west.resources, { gold: 5000, timber: 5000, iron: 5000, grain: 5000 });
  return s;
}
const AT_FORT = { a: HOME, b: FAR, f: B.borderForts.position };
const guard = (units = { men_at_arms: 3 }) => ({ id: "guard", owner: "west", at: HOME, units, road: AT_FORT });
const foe = (units = { men_at_arms: 4 }) => ({ id: "foe", owner: "east", at: FAR, units });
const send = (s, realm, type, payload) => engine.applyOrder(s, order(PLAYER[realm], type, payload), s.time);
const ok = (s, realm, type, payload) => { const r = send(s, realm, type, payload); assert.equal(r.ok, true, `${type}: ${r.code} ${r.reason}`); return r.state; };
const code = (s, realm, type, payload) => { const r = send(s, realm, type, payload); return r.ok ? "ok" : r.code; };
const until = (s, type) => { const n = eventsOf(s, type).length; while (eventsOf(s, type).length === n) { assert.ok(s.time < days(20), `no ${type}`); s = engine.advanceTo(s, s.time + hours(1)); } return s; };
const build = { provinceId: HOME, building: BORDER_FORT_ID, toward: FAR };

test("built level by level towards a neighbour by land, without a slot, up to level 3", () => {
  let s = setup();
  for (const id of ["prov_nowhere", undefined, HOME]) assert.equal(code(s, "west", "Build", { ...build, toward: id }), "NoBorder");
  assert.equal(code(s, "west", "Build", { provinceId: HOME, building: "farmland", toward: FAR }), "BadOrder");
  assert.equal(code(s, "east", "Build", build), "NotOwner");
  const before = s.realms.west.resources.gold;
  s = ok(s, "west", "Build", build);
  assert.equal(before - s.realms.west.resources.gold, borderFortCost(B, rules.terrain, 1, world.provinces[HOME]).gold);
  assert.deepEqual([s.provinces[HOME].construction[0].toward, s.provinces[HOME].construction[0].level], [FAR, 1]);
  s = ok(ok(s, "west", "Build", build), "west", "Build", build);
  assert.equal(code(s, "west", "Build", build), "MaxLevel");
  assert.equal(code(s, "west", "CancelConstruction", { provinceId: HOME, jobId: s.provinces[HOME].construction[1].id }), "LaterLevelQueued");
  s = engine.advanceTo(s, days(6));
  assert.deepEqual(s.provinces[HOME].borderForts, { [FAR]: { level: 3, f: B.borderForts.position } });
  assert.deepEqual(eventsOf(s, "BuildingCompleted").filter((e) => e.payload.building === BORDER_FORT_ID).map((e) => [e.payload.level, e.payload.toward]), [[1, FAR], [2, FAR], [3, FAR]]);
  assert.equal(code(s, "west", "Demolish", { provinceId: HOME, building: BORDER_FORT_ID }), "CannotDemolishFort");
});

test("its upkeep is paid with the forts", () => {
  const cost = (level) => realmUpkeep(rules, world, setup({ level })).west.forts.gold;
  assert.ok(Math.abs(cost(3) - cost(0) - B.borderForts.levels[2].upkeep.gold) < 1e-9);
  assert.deepEqual(borderFortUpkeep(B, { borderForts: {} }), {});
});

test("empty it holds nobody up, but it looks out (D-340)", () => {
  const arrive = (level) => { const s = until(ok(setup({ level, armies: [foe()] }), "east", "Move", { armyId: "foe", provinceId: HOME }), "ArmyArrived"); return [s.time, s.armies.foe.location, eventsOf(s, "BattleStarted").length]; };
  assert.deepEqual(arrive(3), arrive(0));
  const eye = (s, realm) => engine.visibleState(s, PLAYER[realm]).eyes.find((e) => e.kind === "fort");
  const high = rules.terrain.vision.highGround, factor = high.terrains.includes(world.provinces[HOME].terrain) ? high.factor : 1;
  assert.equal(eye(setup({ level: 1 }), "west").km, rules.terrain.vision.fort * factor);
  assert.equal(eye(setup({ level: 1 }), "east"), undefined, "only for its owner's side");
  // An army on the road, out of sight of the town but near the fort.
  const near = (level) => { const s = setup({ level, armies: [{ ...foe(), road: { a: HOME, b: FAR, f: 0.7 } }] }); return engine.visibleState(s, "p_west").armies.foe !== undefined; };
  assert.deepEqual([near(0), near(1)], [false, true]);
});

test("manned: the attacker is held up for hours before the fighting begins, and the defenders lose less", () => {
  const fight = (level) => until(until(ok(setup({ level, armies: [guard(), foe()] }), "east", "Move", { armyId: "foe", provinceId: HOME }), "BattleStarted"), "BattleResolved");
  const [open, fort] = [fight(0), fight(3)];
  const took = (s) => (eventsOf(s, "BattleResolved")[0].time - eventsOf(s, "BattleStarted")[0].time) / MS_PER_HOUR;
  const { payload } = eventsOf(fort, "BattleStarted")[0];
  assert.deepEqual([payload.fort.provinceId, payload.fort.to, payload.fort.level, payload.defender.realm], [HOME, FAR, 3, "west"]);
  assert.ok(took(fort) > took(open) + stormHours(rules, fort, 3) - 1);
  assert.equal(eventsOf(open, "BattleResolved")[0].payload.winnerRealm, "east");
  assert.equal(eventsOf(fort, "BattleResolved")[0].payload.winnerRealm, "west", "the fort turns the battle");
  assert.deepEqual(fort.provinces[HOME].borderForts[FAR].level, 3, "a fort that holds is unharmed");
  assert.equal("fort" in eventsOf(open, "BattleStarted")[0].payload, false);
});

test("the forecast counts the fort and the time to prepare the storm; nobody's fort helps the enemy", () => {
  const s = setup({ level: 3, armies: [guard(), foe()] });
  const f = forecastBattle(rules, world, s, "foe", { province: HOME, road: AT_FORT });
  const open = forecastBattle(rules, world, setup({ armies: [guard(), foe()] }), "foe", { province: HOME, road: AT_FORT });
  assert.deepEqual([open.winner, f.winner, f.fort.level], ["attacker", "defender", 3]);
  assert.equal(f.hours, f.rounds + stormHours(rules, s, 3));
  assert.equal(f.modifiers.find((m) => m.kind === "borderFort").value, 1.75);
  const lost = setup({ level: 2, armies: [{ ...guard(), owner: "east" }, { ...foe(), owner: "west", at: HOME }] });
  assert.equal(forecastBattle(rules, world, lost, "foe", { province: HOME, road: AT_FORT }).fort, undefined);
});

test("Naffatun in the fort and Teutonic Knights anywhere: the forecast says so and the battle agrees (D-232)", () => {
  const armies = [guard({ naffatun: 4, levy_spearmen: 2 }), foe({ teutonic_knights: 4 })];
  const s = setup({ level: 2, armies });
  const f = forecastBattle(rules, world, s, "foe", { province: HOME, road: AT_FORT });
  assert.deepEqual(f.modifiers.filter((m) => m.kind === "fortUnit"), [{ kind: "fortUnit", side: "defender", unit: "naffatun", value: 20 }]);
  assert.ok(Math.abs(f.modifiers.find((m) => m.kind === "holdsOut" && m.side === "attacker").value - 0.15) < 1e-9);
  assert.equal(forecastBattle(rules, world, setup({ armies }), "foe", { province: HOME, road: AT_FORT }).modifiers.some((m) => m.kind === "fortUnit"), false, "no fort, no bonus");
});

test("while it holds, the enemy in front of it isn't in the province: it goes on building", () => {
  const start = (level) => until(ok(setup({ level, armies: [guard(), foe()] }), "east", "Move", { armyId: "foe", provinceId: HOME }), "BattleStarted");
  const [held, open] = [start(1), start(0)];
  assert.equal(heldAtFort(held, held.armies.foe, HOME), true);
  assert.equal(enemyArmyIn(held, HOME, "west"), false);
  assert.equal(enemyArmyIn(open, HOME, "west"), true);
  const farm = { ...build, building: "fortifications", toward: undefined };
  assert.equal(code(held, "west", "Build", farm), "ok");
  assert.equal(code(open, "west", "Build", farm), "ConstructionBlocked");
});

test("taken by storm it loses a level, the first one for good; razing clears them all", () => {
  const storm = (level) => until(until(ok(setup({ level, armies: [guard({ men_at_arms: 1 }), foe({ men_at_arms: 12 })] }), "east", "Move", { armyId: "foe", provinceId: HOME }), "BattleStarted"), "BattleResolved");
  const [one, three] = [storm(1), storm(3)];
  assert.deepEqual(one.provinces[HOME].borderForts, {});
  assert.equal(three.provinces[HOME].borderForts[FAR].level, 2);
  assert.equal(eventsOf(three, "BattleResolved")[0].payload.fort.left, 2);
  const s = setup({ level: 3 });
  applyCaptureOption(s, { rules, world, emit() {} }, HOME, "pillage");
  assert.equal(s.provinces[HOME].borderForts[FAR].level, 3);
  applyCaptureOption(s, { rules, world, emit() {} }, HOME, "raze");
  assert.deepEqual(s.provinces[HOME].borderForts, {});
});

test("an army in a fort sees further than its soldiers do alone", () => {
  const sight = (level) => { const s = setup({ level, armies: [guard(), foe()] }); return armySight(rules, world, s, s.armies.guard).km; };
  const high = rules.terrain.vision.highGround, factor = high.terrains.includes(world.provinces[HOME].terrain) ? high.factor : 1;
  assert.deepEqual([sight(0), sight(1)], [rules.units.men_at_arms.sight * factor, rules.terrain.vision.fort * factor]);
});

test("points, crews and what bars a march", () => {
  const s = setup({ level: 2, armies: [guard(), foe()] });
  assert.deepEqual(fortPoint(s, HOME, FAR), AT_FORT);
  assert.deepEqual(fortAt(s, { a: FAR, b: HOME, f: 1 - B.borderForts.position }), { provinceId: HOME, to: FAR, level: 2 });
  assert.equal(fortAt(s, { a: HOME, b: FAR, f: 0.5 }), null);
  assert.deepEqual(mannedBy(s, HOME, FAR).map((a) => a.id), ["guard"]);
  const against = (a, b) => hostile(s, a, b);
  const plan = planMove(rules, world, s, s.armies.foe, s.time, { province: HOME });
  assert.deepEqual(fortsOnWay(s, s.armies.foe, plan.path, null, against).map((x) => [x.provinceId, x.level]), [[HOME, 2]]);
  delete s.armies.guard;
  assert.deepEqual(fortsOnWay(s, s.armies.foe, plan.path, null, against), []);
});

test("a beaten army on its way home stops at its own fort and mans it", () => {
  let s = setup({ level: 1, armies: [{ id: "raider", owner: "west", at: FAR, units: { men_at_arms: 6 } }, { ...foe({ men_at_arms: 14 }), at: FAR }] });
  // The garrisons are gone and the two stand together: the next to arrive starts the battle.
  s.armies.foe.location = HOME;
  s.armies.foe.road = { a: HOME, b: FAR, f: 0.9 };
  s = until(ok(s, "east", "Move", { armyId: "foe", provinceId: FAR }), "ArmyRetreated");
  const { payload } = eventsOf(s, "ArmyRetreated")[0];
  assert.deepEqual(payload.toFort, AT_FORT);
  s = until(s, "ArmyArrived");
  assert.deepEqual(fortAt(s, s.armies.raider.road), { provinceId: HOME, to: FAR, level: 1 });
  assert.equal(s.armies.raider.move, null);
});

test("beaten on the road itself, it stops at the fort too", () => {
  let s = setup({ level: 1, armies: [{ id: "raider", owner: "west", at: FAR, units: { men_at_arms: 6 }, road: { a: HOME, b: FAR, f: 0.8 } }, foe({ men_at_arms: 14 })] });
  s = until(ok(s, "east", "Move", { armyId: "foe", provinceId: HOME }), "ArmyRetreated");
  assert.deepEqual(eventsOf(s, "ArmyRetreated")[0].payload.toFort, AT_FORT);
  s = until(s, "ArmyArrived");
  assert.deepEqual(mannedBy(s, HOME, FAR).map((a) => a.id), ["raider"]);
});

test("one long step and many short ones end the same", () => {
  const s = ok(setup({ level: 2, armies: [guard(), foe({ men_at_arms: 6 })] }), "east", "Move", { armyId: "foe", provinceId: HOME });
  let step = s;
  for (let h = 1; h <= 96; h++) step = engine.advanceTo(step, hours(h));
  assert.deepEqual(engine.advanceTo(s, hours(96)), step);
});
