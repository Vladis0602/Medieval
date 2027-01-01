// Standing orders (M5, GDD §23 X2, D-056, D-102) on the tiny test map: RetreatIfStronger, "retreat
// to X if attacked by a stronger army". It fires on contact, before the battle, when the battle
// forecast says the army's side loses; otherwise the army fights as usual. Orders are validated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, forecastBattle, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);

/** A small west army_1 standing in Greenwood, east's army_2 in Ironhold next door; no garrisons. */
function setup({ westUnits = { levy_spearmen: 1 } } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_1.location = GW;
  s.armies.army_1.units = westUnits;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id];
  return s;
}
function ok(state, player, type, payload) {
  const r = engine.applyOrder(state, order(player, type, payload), state.time);
  assert.equal(r.ok, true, `${type} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function refused(state, player, type, payload, code) {
  const r = engine.applyOrder(state, order(player, type, payload), state.time);
  assert.equal(r.ok, false, `${type} should be refused`);
  if (code) assert.equal(r.code, code, r.reason);
}
/** East marches on Greenwood; run until it arrives (and a bit). */
function eastAttacks(s) {
  s = ok(s, "p_east", "Move", { armyId: "army_2", provinceId: GW });
  for (let h = 0; h < 400 && !s.events.some((e) => e.type === "ArmyArrived" && e.payload.armyId === "army_2"); h++) s = engine.advanceTo(s, s.time + hours(1));
  return s;
}
const standing = { armyId: "army_1", kind: "RetreatIfStronger", provinceId: WM };

test("SetStandingOrder and ClearStandingOrder: validated, stored, echoed", () => {
  let s = setup();
  refused(s, "p_east", "SetStandingOrder", standing, "NotOwner");
  refused(s, "p_west", "SetStandingOrder", { ...standing, provinceId: IH }, "NotOwnProvince");
  refused(s, "p_west", "SetStandingOrder", { ...standing, armyId: "army_5" }, "UnknownArmy");
  refused(s, "p_west", "SetStandingOrder", { ...standing, kind: "Whatever" });
  refused(s, "p_west", "ClearStandingOrder", { armyId: "army_1" }, "NoStandingOrder");
  s = ok(s, "p_west", "SetStandingOrder", standing);
  assert.deepEqual(s.armies.army_1.standing, { type: "RetreatIfStronger", provinceId: WM });
  assert.equal(eventsOf(s, "StandingOrderSet").length, 1);
  refused(s, "p_west", "SetStandingOrder", standing, "AlreadySet");
  s = ok(s, "p_west", "SetStandingOrder", { ...standing, provinceId: GW });
  assert.equal(s.armies.army_1.standing.provinceId, GW, "replaced");
  s = ok(s, "p_west", "ClearStandingOrder", { armyId: "army_1" });
  assert.equal(s.armies.army_1.standing, null);
  const g = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  refused(g, "p_west", "SetStandingOrder", { ...standing, armyId: "army_4" }, "NotFieldArmy");
});

// For what happens on contact: an enemy not so much stronger that the army leaves sooner (D-335).
const EVEN = { men_at_arms: 4.4 };

test("a weaker army with the order withdraws on contact: no battle, it marches to X", () => {
  let s = setup({ westUnits: { men_at_arms: 3 } });
  s.armies.army_2.units = EVEN;
  const f = forecastBattle(rules, world, { ...s, armies: { ...s.armies, army_2: { ...s.armies.army_2, location: GW } } }, "army_2", { province: GW });
  assert.equal(f.winner, "attacker", "the forecast: east wins");
  s = ok(s, "p_west", "SetStandingOrder", standing);
  s = eastAttacks(s);
  assert.equal(eventsOf(s, "BattleStarted").length, 0, "no battle");
  const w = eventsOf(s, "ArmyWithdrew");
  assert.equal(w.length, 1);
  assert.deepEqual({ ...w[0].payload, route: undefined, etaAt: undefined }, {
    realm: "west", armyId: "army_1", provinceId: GW, road: null, dest: WM, wanted: WM, enemy: "east", reason: "RetreatIfStronger", route: undefined, etaAt: undefined,
  });
  assert.equal(s.armies.army_1.move.dest, WM);
  assert.deepEqual(s.armies.army_1.standing, { type: "RetreatIfStronger", provinceId: WM }, "the order stays");
  s = engine.advanceTo(s, s.time + hours(200));
  assert.equal(s.armies.army_1.location, WM);
  assert.equal(s.armies.army_1.units.men_at_arms, 3, "no losses");
});

test("without the order, or when the forecast says it wins, it fights", () => {
  let s = eastAttacks(setup());
  assert.equal(eventsOf(s, "BattleStarted").length, 1, "no order: battle");
  assert.equal(eventsOf(s, "ArmyWithdrew").length, 0);
  let t = setup({ westUnits: { knights: 4, levy_spearmen: 6, levy_bowmen: 3 } });
  t = ok(t, "p_west", "SetStandingOrder", standing);
  t = eastAttacks(t);
  assert.equal(eventsOf(t, "BattleStarted").length, 1, "stronger: it holds and fights");
  assert.equal(eventsOf(t, "ArmyWithdrew").length, 0);
});

test("X is where it stands or out of reach: the realm's nearest province instead", () => {
  let s = setup();
  s = ok(s, "p_west", "SetStandingOrder", { ...standing, provinceId: GW });
  s = eastAttacks(s);
  const w = eventsOf(s, "ArmyWithdrew")[0];
  assert.equal(w.payload.wanted, GW);
  assert.equal(w.payload.dest, WM, "nearest own province other than the one it leaves");
});

test("an attacker's own standing order doesn't stop it attacking", () => {
  let s = setup({ westUnits: { levy_spearmen: 1 } });
  s.armies.army_2.location = IH;
  s = ok(s, "p_west", "SetStandingOrder", standing);
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: IH });
  s = engine.advanceTo(s, s.time + hours(300));
  assert.equal(eventsOf(s, "ArmyWithdrew").length, 0);
  assert.ok(eventsOf(s, "BattleStarted").length >= 1);
});

test("determinism and catch-up: the same orders give the same state, in one jump or in hours", () => {
  const set = order("p_west", "SetStandingOrder", standing);
  const move = order("p_east", "Move", { armyId: "army_2", provinceId: GW });
  const start = () => {
    let s = setup();
    for (const o of [set, move]) s = engine.applyOrder(s, o, s.time).state;
    return s;
  };
  const end = start().time + hours(180);
  const jump = engine.advanceTo(start(), end);
  let steps = start();
  while (steps.time < end) steps = engine.advanceTo(steps, Math.min(end, steps.time + hours(1)));
  assert.deepEqual(engine.advanceTo(start(), end), jump);
  assert.deepEqual(steps, jump);
  assert.equal(jump.events.filter((e) => e.type === "ArmyWithdrew").length, 1);
});

test("the garrison stays behind its walls when the field army withdraws: a blockade, no battle", () => {
  let s = setup();
  s.armies.army_5 = { ...structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }).armies.army_5) };
  s = ok(s, "p_west", "SetStandingOrder", standing);
  s = eastAttacks(s);
  assert.equal(eventsOf(s, "ArmyWithdrew").length, 1);
  assert.equal(eventsOf(s, "BattleStarted").length, 0, "the garrison doesn't sally out alone");
  assert.equal(s.armies.army_5.location, GW);
  assert.ok(s.events.some((e) => e.type === "SiegeStarted" && e.payload.provinceId === GW), "east blockades Greenwood");
});

// Sight is a distance now (D-334), so a much stronger enemy is seen coming (D-335).
const coming = (west, east, edit = () => {}) => {
  let s = setup({ westUnits: west });
  s.armies.army_2.units = east;
  edit(s);
  s = ok(s, "p_west", "SetStandingOrder", standing);
  s = ok(s, "p_east", "Move", { armyId: "army_2", provinceId: GW });
  for (let h = 0; h < 200 && !eventsOf(s, "ArmyWithdrew").length && !eventsOf(s, "BattleStarted").length; h++) s = engine.advanceTo(s, s.time + hours(1));
  return s;
};

test("with the order, an army leaves as soon as it sees a much stronger enemy coming, on an ordinary march", () => {
  const s = coming({ men_at_arms: 2 }, { men_at_arms: 8 });
  const [w] = eventsOf(s, "ArmyWithdrew");
  assert.deepEqual([w.payload.reason, w.payload.dest, w.payload.enemy], ["StrongerInSight", WM, "east"]);
  const { army_1: a, army_2: foe } = s.armies;
  assert.equal(a.move.dest, WM);
  assert.ok(!a.move.retreat, "it can be caught");
  assert.ok(foe.move.leg.endAt > s.time, "the enemy is still on the road");
  const later = engine.advanceTo(s, s.time + hours(6));
  assert.equal(eventsOf(later, "ArmyWithdrew").length, 1, "told once");
});

test("it waits for contact when the enemy isn't that much stronger, or the order is off", () => {
  const near = coming({ men_at_arms: 6 }, { men_at_arms: 8 });
  assert.ok(!eventsOf(near, "ArmyWithdrew").some((e) => e.payload.reason === "StrongerInSight"));
  let s = setup({ westUnits: { men_at_arms: 2 } });
  s.armies.army_2.units = { men_at_arms: 8 };
  s = eastAttacks(s);
  assert.equal(eventsOf(s, "ArmyWithdrew").length, 0);
});

test("an army far off is taken for the smallest of its size", () => {
  // Abroad, not on own land, where everything is counted: medium is six companies at least.
  const abroad = (west) => coming(west, { men_at_arms: 6 }, (s) => { s.provinces[GW].owner = "minor_fenmoor"; s.provinces[GW].fortLevel = 0; s.relations["east|minor_fenmoor"] = { status: "war", since: 0 }; s.relations["minor_fenmoor|west"] = { status: "war", since: 0 }; s.armies.army_1.road = { a: GW, b: IH, f: 0.2 }; });
  const early = eventsOf(abroad({ men_at_arms: 2 }), "ArmyWithdrew")[0];
  assert.equal(early?.payload.reason, "StrongerInSight");
});

test("it stays with friends who make up for it, and doesn't flee into the arms of another enemy", () => {
  const friend = (s, at, more = {}) => { s.armies.army_f = { ...structuredClone(s.armies.army_1), id: "army_f", location: at, units: { men_at_arms: 5 }, commanderId: null, ...more }; };
  const early = (s) => eventsOf(s, "ArmyWithdrew").filter((e) => e.payload.reason === "StrongerInSight" && e.payload.armyId === "army_1");
  assert.equal(early(coming({ men_at_arms: 2 }, { men_at_arms: 8 })).length, 1);
  assert.equal(early(coming({ men_at_arms: 2 }, { men_at_arms: 8 }, (s) => friend(s, GW))).length, 0, "beside it");
  assert.equal(early(coming({ men_at_arms: 2 }, { men_at_arms: 8 }, (s) => friend(s, GW, { role: "garrison" }))).length, 0, "the garrison");
  assert.equal(early(coming({ men_at_arms: 2 }, { men_at_arms: 8 }, (s) => friend(s, WM, { owner: "east", units: { men_at_arms: 9 } }))).length, 0, "an enemy waits where it would go");
});

test("one halted on a road looks out too: only who comes along it counts, friends in towns don't", () => {
  const s = coming({ men_at_arms: 2 }, { men_at_arms: 8 }, (x) => {
    x.armies.army_f = { ...structuredClone(x.armies.army_1), id: "army_f", location: WM, units: { men_at_arms: 9 }, commanderId: null };
    x.armies.army_1.road = { a: GW, b: IH, f: 0.3 };
  });
  assert.equal(eventsOf(s, "ArmyWithdrew")[0].payload.reason, "StrongerInSight");
});
