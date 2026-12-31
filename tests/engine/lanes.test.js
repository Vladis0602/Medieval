// Fleets that stop and meet between two places (D-301).
import test from "node:test";
import assert from "node:assert/strict";
import { fleetRoute, lanePoint } from "../../engine/index.js";
import { meetingAt, sameSpot } from "../../engine/lanes.js";
import { MIGRATIONS } from "../../storage/migrations/index.js";
import { rules } from "../helpers.js";
import { E, FM, GW, IH, W, WM, engine, fleet, later, no, of, ok, setup, world } from "../fixtures/seaWorld.js";

const go = (s, realm, id, to, toward, frac, more = {}) => ok(s, realm, "MoveFleet", { fleetId: id, to, ...(toward && { toward, frac }), ...more });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const H = 3_600_000;

test("a point of a way is told from the sea it belongs to", () => {
  assert.deepEqual(lanePoint(world, { at: W, to: E, f: 0.75 }), { at: E, to: W, f: 0.25 });
  assert.deepEqual(lanePoint(world, { at: WM, to: W, f: 0.25 }), { at: W, to: WM, f: 0.75 });
  assert.deepEqual(lanePoint(world, { at: W, to: WM, f: 0.75 }), { at: W, to: WM, f: 0.75 }, "a town has no sea of its own");
});

test("a fleet stops at a point, belongs to the nearer sea, and goes on from there", () => {
  let s = setup();
  const id = fleet(s, "west", W, { war_galley: 4 });
  const whole = fleetRoute(rules, world, s, s.fleets[id], E).hours;
  s = go(s, "west", id, W, E, 0.7);
  assert.equal(of(s, "FleetSailed").at(-1).to, E);
  s = later(s, whole * 0.7 + 0.01);
  assert.deepEqual([s.fleets[id].at, s.fleets[id].move], [E, null]);
  assert.equal(s.fleets[id].spot.to, W);
  near(s.fleets[id].spot.f, 0.3);
  assert.equal(of(s, "FleetArrived").length, 1);
  no(s, "AlreadyThere", "west", "MoveFleet", { fleetId: id, to: E, toward: W, frac: 0.3 });
  near(fleetRoute(rules, world, s, s.fleets[id], E).hours, whole * 0.3, 1e-3);
  near(fleetRoute(rules, world, s, s.fleets[id], W).hours, whole * 0.7, 1e-3);
  const on = later(go(s, "west", id, E), whole * 0.3 + 0.01);
  assert.deepEqual([on.fleets[id].at, on.fleets[id].spot, on.fleets[id].move], [E, null, null], "to the middle of its own sea");
  const along = later(go(s, "west", id, W, E, 0.4), whole * 0.3 + 0.01);
  near(along.fleets[id].spot.f, 0.4);
  assert.equal(along.fleets[id].at, W);
});

test("sent elsewhere on the way: it turns to a point behind it, or stops earlier or later", () => {
  let s = setup();
  const id = fleet(s, "west", W, { war_galley: 4 });
  const whole = fleetRoute(rules, world, s, s.fleets[id], E).hours;
  s = later(go(s, "west", id, E), whole * 0.5);
  const back = later(go(s, "west", id, W, E, 0.2), whole * 0.3 + 0.01);
  assert.equal(back.fleets[id].at, W);
  near(back.fleets[id].spot.f, 0.2, 1e-4);
  const ahead = later(go(s, "west", id, W, E, 0.8), whole * 0.3 + 0.01);
  assert.equal(ahead.fleets[id].at, E);
  near(ahead.fleets[id].spot.f, 0.2, 1e-4);
  const through = later(go(go(s, "west", id, W, E, 0.8), "west", id, E), whole * 0.5 + 0.02);
  assert.deepEqual([through.fleets[id].at, through.fleets[id].spot], [E, null], "the stop is called off");
});

test("turned about after setting out from a point of a way: it still arrives at a whole ms (D-318)", () => {
  let s = setup();
  const id = fleet(s, "west", W, { war_galley: 4 });
  const whole = fleetRoute(rules, world, s, s.fleets[id], E).hours;
  s = later(go(s, "west", id, W, E, 0.37), whole * 0.37 + 0.01);
  assert.equal(s.fleets[id].move, null);
  s = later(go(s, "west", id, E), whole * 0.21);
  assert.ok(!Number.isInteger(s.fleets[id].move.leg.startedAt), "it counts as begun between two ms");
  s = go(s, "west", id, W);
  assert.ok(Number.isInteger(s.fleets[id].move.leg.arriveAt));
  s = later(s, whole * 0.58 + 0.01);
  assert.deepEqual([s.fleets[id].at, s.fleets[id].spot, s.fleets[id].move], [W, null, null]);
});

test("off a Port, also a foreign one; bad points are refused", () => {
  let s = setup();
  const id = fleet(s, "west", WM, { raider: 2 });
  s = later(go(s, "west", id, W, WM, 0.5), 60);
  assert.deepEqual([s.fleets[id].at, s.fleets[id].spot], [W, { to: WM, f: 0.5 }]);
  const home = later(go(s, "west", id, WM), 60);
  assert.deepEqual([home.fleets[id].at, home.fleets[id].spot, home.fleets[id].port], [WM, null, world.provinces[WM].ports[W]]);
  const off = later(go(s, "west", id, W, FM, 0.9), 200);
  assert.deepEqual(off.fleets[id].spot, { to: FM, f: 0.9 });
  const away = later(go(off, "west", id, E), 400);
  assert.equal(away.fleets[id].at, E, "not through the closed Port, though it is near");
  no(s, "NoRoute", "west", "MoveFleet", { fleetId: id, to: W, toward: IH, frac: 0.5 });
  no(s, "BadPayload", "west", "MoveFleet", { fleetId: id, to: W, toward: E });
  no(s, "BadPayload", "west", "MoveFleet", { fleetId: id, to: W, toward: E, frac: 1 });
});

test("enemies that meet between two seas fight there; the winner stays, the beaten flees", () => {
  let s = setup({ wars: [["west", "east"]] });
  const a = fleet(s, "west", W, { war_galley: 8 }), b = fleet(s, "east", E, { war_galley: 1 });
  const whole = fleetRoute(rules, world, s, s.fleets[a], E).hours;
  s = go(go(s, "west", a, E), "east", b, W);
  s = later(s, whole / 2 + 0.1);
  assert.equal(of(s, "SeaBattleStarted").length, 1);
  near(s.fleets[a].spot.f, 0.5, 0.01);
  assert.ok(sameSpot(s.fleets[a], s.fleets[b]));
  s = later(s, 60);
  const [end] = of(s, "SeaBattleResolved");
  assert.equal(end.winnerRealm, "west");
  assert.ok(!s.fleets[b] || s.fleets[b].at === IH || s.fleets[b].move?.retreat);
});

test("one that lies in wait on the way stops an enemy; peace, raiders and those behind pass", () => {
  const meet = (wars, task) => {
    let s = setup({ wars });
    const a = fleet(s, "west", W, { war_galley: 4 }, task), b = fleet(s, "east", E, { war_galley: 4 }, task);
    const whole = fleetRoute(rules, world, s, s.fleets[a], E).hours;
    s = later(go(s, "east", b, E, W, 0.4), whole * 0.4 + 0.1);
    s = go(s, "west", a, E);
    s = later(s, whole + 0.2);
    return { s, a, b };
  };
  const war = meet([["west", "east"]], "guard");
  assert.equal(of(war.s, "SeaBattleStarted").length, 1);
  const peace = meet([], "guard");
  assert.deepEqual([of(peace.s, "SeaBattleStarted").length, peace.s.fleets[peace.a].at, peace.s.fleets[peace.a].spot], [0, E, null]);
  const raid = meet([["west", "east"]], "raid");
  assert.equal(of(raid.s, "SeaBattleStarted").length, 0);
  assert.equal(raid.s.fleets[raid.a].at, E);
});

test("raiders that slip away leave the hunter on its course", () => {
  let s = setup({ wars: [["west", "east"]] });
  const a = fleet(s, "west", W, { war_galley: 8 }), b = fleet(s, "east", E, { raider: 1 }, "raid");
  const slow = rules.sea.units.raider.speedKmh > rules.sea.units.war_galley.speedKmh;
  s = later(go(s, "east", b, E, W, 0.4), 60);
  s = later(go(s, "west", a, E), 200);
  assert.equal(of(s, "FleetSlippedAway").length, slow ? 1 : 0);
  if (slow) assert.deepEqual([s.fleets[a].at, s.fleets[a].spot], [E, null]);
});

test("one step or many give the same, and fleets at different points don't merge", () => {
  let s = setup({ wars: [["west", "east"]] });
  const a = fleet(s, "west", W, { war_galley: 3 }), b = fleet(s, "east", E, { war_galley: 3 });
  const c = fleet(s, "west", W, { war_galley: 1 });
  s = go(go(s, "west", a, W, E, 0.6), "east", b, W);
  let t = s;
  for (let i = 1; i <= 60; i++) t = engine.advanceTo(t, s.time + i * H);
  assert.deepEqual(t, engine.advanceTo(s, s.time + 60 * H));
  let q = setup();
  const [x, y] = [fleet(q, "west", W, { war_galley: 2 }), fleet(q, "west", W, { war_galley: 1 })];
  q = later(go(q, "west", x, W, E, 0.3), 80);
  no(q, "NotTogether", "west", "MergeFleets", { fleetId: x, intoFleetId: y });
  q = ok(q, "west", "SplitFleet", { fleetId: x, ships: { war_galley: 1 } });
  const part = of(q, "FleetSplit")[0].newFleetId;
  assert.ok(sameSpot(q.fleets[x], q.fleets[part]));
  assert.ok(ok(q, "west", "MergeFleets", { fleetId: part, intoFleetId: x }));
  assert.ok(s.fleets[c]);
});

test("where they meet; v32 → v33", () => {
  const leg = (from, to, startedAt, arriveAt, stopAt = null) => ({ at: from, spot: null, move: { leg: { from, to, startedAt, arriveAt, stopAt } } });
  assert.equal(meetingAt(leg("a", "b", 0, 100), leg("b", "a", 0, 100), 0), 50);
  assert.equal(meetingAt(leg("a", "b", 0, 100), leg("a", "b", 20, 70), 20), 40, "overtaken");
  assert.equal(meetingAt(leg("a", "b", 0, 100, 40), leg("b", "a", 0, 100), 0), null, "it stops before that");
  assert.equal(meetingAt(leg("a", "b", 0, 100), leg("b", "c", 0, 100), 0), null);
  const old = { schemaVersion: 32, fleets: { f: { id: "f", move: { path: [], leg: { from: "a" } } }, g: { id: "g", move: null } } };
  assert.deepEqual(MIGRATIONS[32](old), { schemaVersion: 33, fleets: { f: { id: "f", spot: null, move: { path: [], stop: null, leg: { from: "a", stopAt: null } } }, g: { id: "g", spot: null, move: null } } });
});
