// Battle forecast (M5, GDD §23 X1, D-055, D-101) on the tiny test map: the forecast runs the real
// combat code with randomness off, on exactly the battle the engine would start; joining a battle
// under way; a garrison behind its walls (no battle); other realms' battles; approaching armies;
// the modifiers it names. Pure: the state is never changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, forecastBattle, simulateBattle, battleSummary, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold", HC = "prov_highcrag", FM = "prov_fenmoor";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];

/** West army_1 in Westmarch, east army_2 standing in Greenwood, no realm garrisons. */
function setup() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = GW;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id];
  return s;
}
function ok(state, player, type, payload) {
  const r = engine.applyOrder(state, order(player, type, payload), state.time);
  assert.equal(r.ok, true, `${type} rejected: ${r.reason}`);
  return r.state;
}

test("the forecast is the real battle the engine starts, fought with randomness off", () => {
  const s = setup();
  const before = JSON.stringify(s);
  const f = forecastBattle(rules, world, s, "army_1", { province: GW });
  assert.equal(JSON.stringify(s), before, "pure: the state is unchanged");
  assert.equal(f.kind, "battle");
  assert.equal(f.mine, "attacker");
  assert.equal(f.attacker.realm, "west");
  assert.equal(f.defender.realm, "east");
  assert.deepEqual(f.attacker.armies, ["army_1"]);
  assert.deepEqual(f.defender.armies, ["army_2"]);
  // March in and compare with the battle the engine actually starts.
  let t = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: GW });
  t = engine.advanceTo(t, hours(200));
  const started = t.events.find((e) => e.type === "BattleStarted");
  assert.ok(started, "the march ends in a battle");
  const setupNow = { attacker: { units: f.attacker.start, martial: f.attacker.martial }, defender: { units: f.defender.start, martial: f.defender.martial }, terrain: "forest", river: false, fortLevel: 0 };
  const real = simulateBattle(rules, setupNow, { maxRounds: rules.combat.maxRounds });
  const sum = battleSummary(rules, real);
  assert.equal(f.rounds, sum.rounds);
  assert.deepEqual(f.attacker.end, real.sides.a.units);
  assert.deepEqual(f.defender.end, real.sides.b.units);
  assert.equal(f.winner, real.over ? (real.winner === "a" ? "attacker" : real.winner === "b" ? "defender" : null) : "defender");
  assert.equal(f.hours, f.rounds);
  const resolved = t.events.find((e) => e.type === "BattleResolved");
  // Hunger thins both armies during the march (D-117): just before contact the forecast is exact.
  const last = engine.advanceTo(ok(s, "p_west", "Move", { armyId: "army_1", provinceId: GW }), started.time - 1);
  const g = forecastBattle(rules, world, last, "army_1", { province: GW });
  assert.deepEqual(resolved.payload.start.a, g.attacker.start, "same companies as the real battle");
  assert.deepEqual(resolved.payload.start.b, g.defender.start);
});

test("terrain, charge, screening and commanders are named", () => {
  const f = forecastBattle(rules, world, setup(), "army_1", { province: GW });
  const kinds = (side) => f.modifiers.filter((m) => m.side === side).map((m) => m.kind);
  const knights = f.modifiers.find((m) => m.kind === "terrainUnit" && m.unit === "knights");
  assert.ok(knights && knights.value < 1, "knights are weaker in forest");
  assert.ok(kinds("attacker").includes("noCommander"));
  // East has 2 of 4 companies spears: they take half off the charge of west's knights (D-329).
  assert.equal(f.modifiers.find((m) => m.kind === "charge" && m.side === "attacker").left, 0.5);
  assert.ok(kinds("defender").includes("screened"), "east's bowmen and crossbowmen stand behind its spears");
  const def = f.modifiers.find((m) => m.kind === "terrainDefense");
  assert.equal(def.value, rules.terrain.defenderBonus.forest);
});

test("joining a battle under way starts from its current state", () => {
  let s = setup();
  s.armies.army_7 = { ...structuredClone(s.armies.army_1), id: "army_7", units: { knights: 2 } };
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: GW });
  for (let h = 1; h < 300 && !Object.keys(s.battles).length; h++) s = engine.advanceTo(s, s.time + hours(1));
  const battle = Object.values(s.battles)[0];
  assert.ok(battle, "a battle is under way");
  const f = forecastBattle(rules, world, s, "army_7", { province: GW });
  assert.equal(f.kind, "join");
  assert.deepEqual(f.attacker.armies, [...battle.sides.a.armies, "army_7"]);
  assert.ok(Math.abs(f.attacker.start.knights - (battle.combat.sides.a.units.knights + 2)) < 1e-9);
  assert.equal(f.mine, "attacker");
  const alone = forecastBattle(rules, world, s, "army_1", { province: GW });
  assert.equal(alone, null, "an army already in the battle is not marching anywhere: no new forecast");
});

test("joining: on the defending side, and a battle of other realms", () => {
  let s = setup();
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: GW });
  // Run until the battle starts, then stop.
  for (let h = 1; h < 300 && !Object.keys(s.battles).length; h++) s = engine.advanceTo(s, s.time + hours(1));
  const battle = Object.values(s.battles)[0];
  assert.ok(battle, "a battle is under way");
  s = structuredClone(s);
  s.armies.army_8 = { ...structuredClone(s.armies.army_2), id: "army_8", location: IH, units: { levy_spearmen: 2 } };
  const f = forecastBattle(rules, world, s, "army_8", { province: GW });
  assert.equal(f.kind, "join");
  assert.equal(f.mine, "defender");
  assert.deepEqual(f.defender.armies, [...battle.sides.b.armies, "army_8"]);
  assert.ok(f.rounds >= 0 && f.rounds <= rules.combat.maxRounds - battle.combat.round);
  // A minor's army (not one of the two sides) can't join.
  s.armies.army_9 = { ...structuredClone(s.armies.army_3), id: "army_9", role: "field", location: FM };
  const busy = forecastBattle(rules, world, s, "army_9", { province: GW });
  assert.equal(busy.kind, "busy");
  assert.deepEqual(busy.busyRealms.sort(), ["east", "west"]);
});

test("a garrison alone behind walls: no battle; nobody there: no forecast", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = HC; // east's field army leaves Ironhold; its garrison stays
  const f = forecastBattle(rules, world, s, "army_1", { province: IH });
  assert.equal(f.kind, "walls");
  assert.equal(f.walls.realm, "east");
  assert.equal(f.walls.fortLevel, 3);
  assert.equal(f.walls.companies, 3);
  delete s.armies.army_6;
  assert.equal(forecastBattle(rules, world, s, "army_1", { province: IH }), null);
  assert.equal(forecastBattle(rules, world, s, "army_1", { province: GW }), null, "own land");
});

test("the garrison sallies out beside its field army and is counted", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  const f = forecastBattle(rules, world, s, "army_1", { province: IH });
  assert.equal(f.kind, "battle");
  assert.deepEqual([...f.defender.armies].sort(), ["army_2", "army_6"]);
  assert.equal(f.defender.start.levy_spearmen, 5);
});

test("hostile armies marching to the target are named, not counted", () => {
  let s = setup();
  s.armies.army_2.location = IH;
  s = ok(s, "p_east", "Move", { armyId: "army_2", provinceId: HC });
  s.armies.army_2b = undefined;
  delete s.armies.army_2b;
  const f = forecastBattle(rules, world, s, "army_1", { province: HC });
  assert.equal(f, null, "nobody standing in Highcrag (no fort) and no battle");
  s = structuredClone(s);
  s.armies.army_7 = { ...structuredClone(s.armies.army_2), id: "army_7", move: null, location: HC, units: { levy_spearmen: 1 } };
  const g = forecastBattle(rules, world, s, "army_1", { province: HC });
  assert.deepEqual(g.defender.armies, ["army_7"]);
  assert.deepEqual(g.approaching, [{ armyId: "army_2", realm: "east" }]);
});
