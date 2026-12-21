// Positions on roads and garrisons in city battles (M5, GDD §9, §10, D-097) on the tiny test map:
// Halt, marching to a point on a road, hostile armies meeting on a road (head-on, overtaking, one
// standing in the way), reinforcements and retreat on a road, garrisons sallying out beside their
// realm's army and falling back behind the walls, free garrisons from forts, determinism and
// catch-up. West owns Westmarch (fort 3) and Greenwood (fort 1); east owns Ironhold (fort 3) and
// Highcrag (no fort); the scenario starts them at war.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, hours, days, armyLinkHours, seasonAt, planMove, canonPoint, samePoint, pointSide,
  meeting, battleOf, battleAt, fighters, FORT_ID, MS_PER_HOUR,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const H = hours(1);
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const PLAYER = { west: "p_west", east: "p_east" };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);
const GARRISONS = ["army_4", "army_5", "army_6"]; // realms' free garrisons in WM, GW, IH

/** A fresh game; the realms' free garrisons are kept only if asked. */
function setup({ garrisons = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  if (!garrisons) for (const id of GARRISONS) delete s.armies[id];
  return s;
}
function ok(state, type, payload, time = state.time) {
  const owner = state.armies[payload.armyId]?.owner ?? "west";
  const r = engine.applyOrder(state, order(PLAYER[owner], type, payload), time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function no(state, type, payload, code) {
  const owner = state.armies[payload.armyId]?.owner ?? "west";
  const r = engine.applyOrder(state, order(PLAYER[owner], type, payload), state.time);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  assert.equal(r.code, code, r.reason);
}
/** Game ms for an army to walk the whole road a → b now. */
function roadMs(s, armyId, a, b) {
  const season = seasonAt(rules.terrain, s.time, world.scenario.startSeason);
  return armyLinkHours(rules, world, s, s.armies[armyId], a, b, season) * MS_PER_HOUR;
}
/** Advance until an event of `type` has been logged (hour steps). */
function until(state, type, limit = days(20)) {
  let s = state;
  const n = eventsOf(s, type).length;
  while (eventsOf(s, type).length === n) {
    assert.ok(s.time < limit, `no ${type} before ${limit}`);
    s = engine.advanceTo(s, s.time + H);
  }
  return s;
}

test("road points: canonical form, same spot, the side of the border", () => {
  assert.deepEqual(canonPoint({ a: GW, b: WM, f: 0.25 }), { a: GW, b: WM, f: 0.25 });
  assert.deepEqual(canonPoint({ a: WM, b: GW, f: 0.25 }), { a: GW, b: WM, f: 0.75 });
  assert.equal(samePoint({ a: WM, b: GW, f: 0.25 }, { a: GW, b: WM, f: 0.75 }), true);
  assert.equal(samePoint({ a: WM, b: GW, f: 0.25 }, { a: WM, b: GW, f: 0.26 }), false);
  assert.equal(samePoint(null, { a: WM, b: GW, f: 0.5 }), false);
  assert.equal(pointSide({ a: WM, b: GW, f: 0.3 }), WM);
  assert.equal(pointSide({ a: GW, b: WM, f: 0.7 }), WM);
  assert.equal(pointSide({ a: WM, b: GW, f: 0.5 }), pointSide({ a: GW, b: WM, f: 0.5 }), "halfway: the same side whichever way it's written");
});

test("meeting: head-on, overtaking; never together already, behind, or at a city", () => {
  const until = Infinity;
  assert.deepEqual(meeting({ x: 0, v: 0.01, until: 100 }, { x: 1, v: -0.01, until: 100 }, 0), { at: 50, x: 0.5 });
  assert.equal(meeting({ x: 0, v: 0.02, until: 50 }, { x: 0.5, v: 0.01, until: 50 }, 0), null, "they'd only meet at the city");
  const caught = meeting({ x: 0, v: 0.02, until: 60 }, { x: 0.3, v: 0.01, until: 70 }, 0);
  assert.ok(near(caught.at, 30) && near(caught.x, 0.6), "the faster one catches up at 0.6");
  assert.deepEqual(meeting({ x: 0, v: 0.01, until: 100 }, { x: 0.4, v: 0, until }, 0), { at: 40, x: 0.4 }, "walks into one standing");
  assert.equal(meeting({ x: 0.4, v: -0.01, until: 100 }, { x: 0.4, v: 0, until }, 0), null, "walking away from where both are");
  assert.equal(meeting({ x: 0.4, v: 0, until }, { x: 0.4, v: 0, until }, 0), null, "standing together: that's contact, not a meeting");
  assert.equal(meeting({ x: 0, v: 0.01, until: 30 }, { x: 0.4, v: 0, until }, 0), null, "stops short");
  assert.equal(meeting({ x: 0.5, v: 0.01, until: 100 }, { x: 0.2, v: 0, until }, 0), null, "already past it");
});

test("Halt stops a march on the road; the army counts as in the province on its side", () => {
  let s = ok(setup(), "Move", { armyId: "army_1", provinceId: GW });
  const leg = s.armies.army_1.move.leg;
  const t = leg.startAt + Math.round((leg.endAt - leg.startAt) * 0.4);
  s = ok(engine.advanceTo(s, t), "Halt", { armyId: "army_1" });
  const a = s.armies.army_1;
  assert.equal(a.move, null);
  assert.equal(a.road.a, WM);
  assert.equal(a.road.b, GW);
  assert.ok(near(a.road.f, (t - leg.startAt) / (leg.endAt - leg.startAt)));
  assert.equal(a.location, WM, "0.4 of the way: still on Westmarch's side");
  assert.deepEqual(eventsOf(s, "ArmyHalted").at(-1).payload, { realm: "west", armyId: "army_1", provinceId: WM, road: a.road });
  // It holds the road: no arrival comes.
  const later = engine.advanceTo(s, s.time + days(3));
  assert.deepEqual(later.armies.army_1.road, a.road);
  assert.equal(eventsOf(later, "ArmyArrived").length, eventsOf(s, "ArmyArrived").length);
  no(s, "Halt", { armyId: "army_1" }, "NotMoving");
});

test("from a road the army can go on or turn back, at the speed of that road", () => {
  let s = ok(setup(), "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.25 });
  s = until(s, "ArmyArrived");
  const H_WG = roadMs(s, "army_1", WM, GW);
  const on = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  assert.deepEqual(on.armies.army_1.move.leg, { a: WM, b: GW, fromFrac: 0.25, toFrac: 1, startAt: s.time, endAt: Math.ceil(s.time + 0.75 * H_WG) });
  assert.equal(on.armies.army_1.road, null);
  const back = ok(s, "Move", { armyId: "army_1", provinceId: WM });
  assert.deepEqual(back.armies.army_1.move.leg, { a: WM, b: GW, fromFrac: 0.25, toFrac: 0, startAt: s.time, endAt: Math.ceil(s.time + 0.25 * H_WG) });
  const home = engine.advanceTo(back, back.armies.army_1.move.leg.endAt);
  assert.equal(home.armies.army_1.location, WM);
  assert.equal(home.armies.army_1.road, null);
});

test("Move to a point on a road: from the city at its end, straight along it, or through the far city", () => {
  const s0 = setup();
  const H_WG = roadMs(s0, "army_1", WM, GW);
  // From Westmarch onto its own road toward Greenwood.
  let s = ok(s0, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.3 });
  assert.deepEqual(s.armies.army_1.move.leg, { a: WM, b: GW, fromFrac: 0, toFrac: 0.3, startAt: 0, endAt: Math.ceil(0.3 * H_WG) });
  assert.equal(s.armies.army_1.move.dest, WM);
  assert.deepEqual(eventsOf(s, "ArmyMoveOrdered").at(-1).payload.road, { a: WM, b: GW, f: 0.3 });
  s = engine.advanceTo(s, Math.ceil(0.3 * H_WG));
  assert.deepEqual(s.armies.army_1.road, { a: WM, b: GW, f: 0.3 });
  assert.equal(s.armies.army_1.location, WM);
  assert.deepEqual(eventsOf(s, "ArmyArrived").at(-1).payload, { realm: "west", armyId: "army_1", provinceId: WM, final: true, road: { a: WM, b: GW, f: 0.3 } });
  // Already on that road: straight to a point further along (named from the other end).
  const plan = planMove(rules, world, s, s.armies.army_1, s.time, { province: GW, toward: WM, frac: 0.4 });
  assert.equal(plan.direct, true);
  const s2 = ok(s, "Move", { armyId: "army_1", provinceId: GW, toward: WM, frac: 0.4 });
  const leg = s2.armies.army_1.move.leg;
  assert.deepEqual([leg.a, leg.b, leg.fromFrac, leg.toFrac], [WM, GW, 0.3, 0.6]);
  assert.equal(s2.armies.army_1.move.dest, GW, "0.6 of the way: Greenwood's side");
  // A point on another road: through the nearer city, then out onto the road.
  const far = planMove(rules, world, s0, s0.armies.army_1, 0, { province: GW, toward: IH, frac: 0.2 });
  assert.equal(far.direct, false);
  assert.deepEqual(far.path, [WM, GW]);
  assert.deepEqual(far.point, { a: GW, b: IH, f: 0.2 });
  let s3 = ok(s0, "Move", { armyId: "army_1", provinceId: GW, toward: IH, frac: 0.2 });
  s3 = until(s3, "ArmyArrived"); // Greenwood
  assert.equal(s3.armies.army_1.location, GW);
  assert.deepEqual([s3.armies.army_1.move.leg.a, s3.armies.army_1.move.leg.b, s3.armies.army_1.move.leg.toFrac], [GW, IH, 0.2]);
  s3 = engine.advanceTo(s3, s3.armies.army_1.move.leg.endAt);
  assert.deepEqual(s3.armies.army_1.road, { a: GW, b: IH, f: 0.2 });
  assert.ok(near(eventsOf(s3, "ArmyMoveOrdered").at(-1).payload.etaAt, s3.time, 1e-6), "the ETA it was given");
});

test("Move to a road point: refusals", () => {
  const s = setup();
  no(s, "Move", { armyId: "army_1", provinceId: WM, toward: IH, frac: 0.5 }, "NoRoad");
  no(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0 }, "BadOrder");
  no(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 1 }, "BadOrder");
  no(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW }, "BadOrder");
  no(s, "Move", { armyId: "army_1", provinceId: WM, frac: 0.5 }, "BadOrder");
  const halted = engine.advanceTo(ok(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.3 }), days(2));
  no(halted, "Move", { armyId: "army_1", provinceId: GW, toward: WM, frac: 0.7 }, "AlreadyThere");
  // At peace with east: its side of a road is closed, its own side is not.
  const peace = setup();
  delete peace.relations["east|west"];
  no(peace, "Move", { armyId: "army_1", provinceId: GW, toward: IH, frac: 0.6 }, "CannotEnter");
  ok(peace, "Move", { armyId: "army_1", provinceId: GW, toward: IH, frac: 0.4 });
});

/** East's army_2 standing in Greenwood's city (west's free garrison there is taken out). */
function facing() {
  const s = setup();
  s.armies.army_2.location = GW;
  return s;
}

test("head-on meeting: both stop at the meeting point and fight there; the one that set out last attacks", () => {
  let s = facing();
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  s = engine.advanceTo(s, H);
  s = ok(s, "Move", { armyId: "army_2", provinceId: WM });
  const l1 = s.armies.army_1.move.leg, l2 = s.armies.army_2.move.leg;
  const v1 = 1 / (l1.endAt - l1.startAt), v2 = 1 / (l2.endAt - l2.startAt);
  // x1 = v1 (t - l1.startAt), x2 = 1 - v2 (t - l2.startAt)
  const t = (1 + v2 * l2.startAt + v1 * l1.startAt) / (v1 + v2);
  const x = v1 * (t - l1.startAt);
  s = until(s, "BattleStarted");
  const start = eventsOf(s, "BattleStarted")[0].payload;
  assert.equal(samePoint(start.road, { a: WM, b: GW, f: x }), true, JSON.stringify(start.road));
  assert.equal(start.provinceId, pointSide({ a: WM, b: GW, f: x }));
  assert.deepEqual(start.attacker, { realm: "east", armies: ["army_2"] });
  assert.deepEqual(start.defender, { realm: "west", armies: ["army_1"] });
  for (const id of ["army_1", "army_2"]) {
    const a = s.armies[id];
    assert.equal(a.move, null);
    assert.equal(samePoint(a.road, start.road), true);
  }
  const stopped = eventsOf(s, "ArmyStopped").map((e) => e.payload.armyId).sort();
  assert.deepEqual(stopped, ["army_1", "army_2"]);
  // The battle is on the road, not in either city.
  assert.ok(battleAt(s, { province: start.provinceId, road: start.road }));
  assert.equal(battleAt(s, { province: WM }), null);
  assert.equal(battleAt(s, { province: GW }), null);
  const geo = world.provinces[start.provinceId];
  assert.equal(s.battles.battle_1.combat.terrain, geo.terrain, "the terrain of the side it's on");
});

test("an army halted on the road blocks it: an enemy marching along walks into it", () => {
  let s = facing();
  s = ok(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.5 });
  s = until(s, "ArmyArrived");
  assert.deepEqual(s.armies.army_1.road, { a: WM, b: GW, f: 0.5 });
  s = ok(s, "Move", { armyId: "army_2", provinceId: WM });
  s = until(s, "BattleStarted");
  const start = eventsOf(s, "BattleStarted")[0].payload;
  assert.equal(samePoint(start.road, { a: WM, b: GW, f: 0.5 }), true);
  assert.deepEqual(start.attacker, { realm: "east", armies: ["army_2"] }, "the one marching attacks");
  assert.equal(s.armies.army_2.location, pointSide(start.road));
  assert.equal(s.armies.army_1.location, s.armies.army_2.location, "both count as in the same province");
});

test("an army halting next to an enemy already halted there fights it", () => {
  let s = facing();
  s = ok(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.5 });
  s = until(s, "ArmyArrived");
  // East targets the same spot (named from Greenwood): it walks into army_1 there.
  s = ok(s, "Move", { armyId: "army_2", provinceId: GW, toward: WM, frac: 0.5 });
  s = until(s, "BattleStarted");
  assert.equal(Object.keys(s.battles).length, 1);
});

test("overtaking: a faster enemy catching up on the same road fights there", () => {
  let s = setup();
  // East's levies walk from a point just outside Westmarch toward Greenwood...
  s.armies.army_2.location = WM;
  s.armies.army_2.road = { a: WM, b: GW, f: 0.05 };
  s = ok(s, "Move", { armyId: "army_2", provinceId: GW });
  // ...and west's knights, faster, set out after them.
  s.armies.army_k = { id: "army_k", owner: "west", location: WM, units: { knights: 2 }, commanderId: null, role: "field", move: null, road: null };
  delete s.armies.army_1;
  s = ok(s, "Move", { armyId: "army_k", provinceId: GW });
  s = until(s, "BattleStarted");
  const start = eventsOf(s, "BattleStarted")[0].payload;
  assert.ok(start.road, "on the road, before Greenwood");
  assert.deepEqual(start.attacker, { realm: "west", armies: ["army_k"] }, "the one that set out last attacks");
  assert.equal(eventsOf(s, "ArmyArrived").filter((e) => e.payload.provinceId === GW).length, 0);
});

test("friendly armies pass each other on a road; armies at peace too", () => {
  let s = setup();
  s.armies.army_w2 = { id: "army_w2", owner: "west", location: GW, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null, road: null };
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  s = ok(s, "Move", { armyId: "army_w2", provinceId: WM });
  s = engine.advanceTo(s, days(4));
  assert.equal(Object.keys(s.battles).length, 0);
  assert.equal(eventsOf(s, "RoadMeet").length, 0);
  assert.equal(s.armies.army_1.location, GW);
  assert.equal(s.armies.army_w2.location, WM);
});

test("reinforcements: an army of either side marching to a road battle joins it", () => {
  let s = facing();
  s.armies.army_2.units = { levy_spearmen: 6, levy_bowmen: 2 }; // a long fight
  s = ok(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.5 });
  s = until(s, "ArmyArrived");
  s = ok(s, "Move", { armyId: "army_2", provinceId: WM });
  s = until(s, "BattleStarted");
  assert.ok(s.battles.battle_1);
  // A west company waiting a little way back on the same road marches up.
  s.armies.army_r = { id: "army_r", owner: "west", location: WM, units: { knights: 1 }, commanderId: null, role: "field", move: null, road: { a: WM, b: GW, f: 0.45 } };
  s = ok(s, "Move", { armyId: "army_r", provinceId: GW });
  s = until(s, "BattleJoined");
  const j = eventsOf(s, "BattleJoined")[0].payload;
  assert.deepEqual([j.armyId, j.side], ["army_r", "defender"]);
  assert.equal(samePoint(s.armies.army_r.road, s.battles.battle_1.road), true);
});

test("the loser of a road battle retreats from the road; the winner holds it", () => {
  let s = facing();
  s.armies.army_2.units = { knights: 4, men_at_arms: 4 };
  s = ok(s, "Move", { armyId: "army_1", provinceId: WM, toward: GW, frac: 0.5 });
  s = until(s, "ArmyArrived");
  s = ok(s, "Move", { armyId: "army_2", provinceId: WM });
  s = until(s, "BattleResolved");
  const r = eventsOf(s, "BattleResolved")[0].payload;
  assert.equal(r.winnerRealm, "east");
  const loser = s.armies.army_1;
  assert.ok(loser, "beaten, not destroyed");
  assert.equal(loser.move.retreat, true);
  assert.equal(loser.road, null);
  const leg = loser.move.leg;
  const fromWM = leg.a === WM ? leg.fromFrac : 1 - leg.fromFrac;
  assert.ok(near(fromWM, 0.5, 1e-6), "sets out from the battle's point");
  assert.deepEqual(eventsOf(s, "ArmyRetreated")[0].payload.road, r.road);
  assert.equal(samePoint(s.armies.army_2.road, r.road), true, "the winner stays on the road");
  assert.equal(s.armies.army_2.move, null);
});

test("a garrison alone behind walls doesn't fight; it sallies out beside its realm's army", () => {
  let s = setup({ garrisons: true });
  s.armies.army_2.location = GW; // east stands in Greenwood (fort 1, west garrison army_5)
  s.provinces[GW].food = 100; // a long blockade: the garrison doesn't starve before help comes (D-098)
  let c = engine.advanceTo(s, H);
  assert.equal(Object.keys(c.battles).length, 0, "army_5 stays behind the walls");
  assert.deepEqual(fighters(c, GW).map((a) => a.id), ["army_2"]);
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  s = until(s, "BattleStarted");
  const start = eventsOf(s, "BattleStarted")[0].payload;
  assert.deepEqual(start.attacker, { realm: "west", armies: ["army_1", "army_5"] });
  assert.deepEqual(start.defender, { realm: "east", armies: ["army_2"] });
  assert.equal(start.road, null);
});

test("beaten, the garrison falls back behind its walls; without a fort it is routed", () => {
  let s = setup({ garrisons: true });
  s.armies.army_2.location = GW;
  s.provinces[GW].food = 100;
  s.armies.army_2.units = { knights: 4 };
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  s = until(s, "BattleResolved");
  assert.equal(eventsOf(s, "BattleResolved")[0].payload.winnerRealm, "east");
  assert.ok(s.armies.army_5, "the garrison survives behind its walls");
  assert.deepEqual(eventsOf(s, "GarrisonWithdrew")[0].payload, { realm: "west", armyId: "army_5", provinceId: GW, battleId: "battle_1" });
  assert.equal(s.armies.army_5.location, GW);
  assert.equal(s.armies.army_5.move, null);
  assert.equal(Object.keys(s.battles).length, 0, "no new battle: the garrison is behind the walls again");
  // Without a fort it has nowhere to go.
  let n = setup({ garrisons: true });
  n.provinces[GW].fortLevel = 0;
  n.provinces[GW].food = 100;
  n.armies.army_2.location = GW;
  n.armies.army_2.units = { knights: 6, men_at_arms: 6 };
  n = ok(n, "Move", { armyId: "army_1", provinceId: GW });
  n = until(n, "BattleResolved");
  assert.equal(n.armies.army_5, undefined);
  assert.ok(eventsOf(n, "ArmyDestroyed").some((e) => e.payload.armyId === "army_5"));
});

test("free garrisons: a new fort level fills the garrison up, creating it if needed", () => {
  let s = setup();
  s.realms.east.resources = { ...s.realms.east.resources, gold: 5000, timber: 5000, stone: 5000, iron: 5000 };
  const r = engine.applyOrder(s, order("p_east", "Build", { provinceId: HC, building: FORT_ID }), 0);
  assert.ok(r.ok, r.reason);
  s = until(r.state, "BuildingCompleted");
  const filled = eventsOf(s, "GarrisonFilled")[0].payload;
  assert.equal(filled.provinceId, HC);
  assert.deepEqual(s.armies[filled.armyId].units, { [rules.buildings.fortifications.garrisonUnit]: rules.fortLevels[0].garrisonLevies });
  assert.equal(s.armies[filled.armyId].role, "garrison");
  assert.equal(s.armies[filled.armyId].owner, "east");
});

test("Merge works between two armies halted at the same road point, not across places", () => {
  let s = setup();
  const point = { a: WM, b: GW, f: 0.3 };
  s.armies.army_1.road = { ...point };
  s.armies.army_w2 = { id: "army_w2", owner: "west", location: WM, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null, road: { a: GW, b: WM, f: 0.7 } };
  s.armies.army_w3 = { id: "army_w3", owner: "west", location: WM, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null, road: null };
  no(s, "Merge", { armyId: "army_w3", intoArmyId: "army_1" }, "NotTogether");
  const m = ok(s, "Merge", { armyId: "army_w2", intoArmyId: "army_1" });
  assert.equal(m.armies.army_1.units.levy_spearmen, s.armies.army_1.units.levy_spearmen + 1);
  const sp = ok(m, "Split", { armyId: "army_1", units: { levy_spearmen: 1 } });
  const added = Object.values(sp.armies).find((a) => !m.armies[a.id]);
  assert.deepEqual(added.road, point, "a split-off army stands where its parent stands");
});

test("determinism and catch-up: a road battle comes out the same in one jump or hour by hour", () => {
  let s = facing();
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  s = ok(s, "Move", { armyId: "army_2", provinceId: WM }, H);
  const end = days(4);
  const jump = engine.advanceTo(s, end);
  let steps = s;
  for (let t = s.time + H; t <= end; t += H) steps = engine.advanceTo(steps, t);
  assert.deepEqual(steps, jump);
  assert.ok(eventsOf(jump, "BattleResolved").length === 1);
  assert.ok(eventsOf(jump, "BattleResolved")[0].payload.road);
  assert.deepEqual(engine.advanceTo(s, end), jump, "same seed, same orders: same state");
});
