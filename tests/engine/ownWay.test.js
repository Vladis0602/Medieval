// Marches go round hostile land unless they are told to go through it, and take the stops they are given (D-275).
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyStarts, days, pairKey, planCrossing, planMove } from "../../engine/index.js";
import { findRoute } from "../../engine/movement.js";
import { rules, order } from "../helpers.js";
import { MIGRATIONS } from "../../storage/migrations/index.js";
import { stopsAhead } from "../../engine/stops.js";
import { engine, world, setup, WM, HC } from "../fixtures/seaWorld.js";

const army = (s, location, units = { men_at_arms: 4 }) => (s.armies.army_w = { id: "army_w", owner: "west", location, units, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} });
const route = (s, a, dest) => findRoute(rules, world, s, a, armyStarts(rules, world, s, a, s.time), dest);
/** All but Highcrag at the end of the map is West's. */
function mine(wars = []) {
  const s = setup({ wars });
  for (const p of world.provinceIds) { s.provinces[p].owner = p === HC ? "south" : "west"; s.provinces[p].buildings = {}; }
  for (const [id, a] of Object.entries(s.armies)) if (a.owner !== "west") delete s.armies[id];
  return s;
}
/** A province two roads away with the one between on the fastest way. */
function trip(s, a) {
  for (const dest of world.provinceIds) { const r = dest !== WM && route(s, a, dest); if (r && dest !== HC && r.path.length === 3) return { dest, mid: r.path[1] }; }
  throw new Error("no such trip");
}
const send = (s, type, payload) => engine.applyOrder(s, order("p_west", type, { armyId: "army_w", ...payload }, s.time), s.time);

test("hostile land on the way is gone round, and crossed only if nothing else leads there", () => {
  const s = mine([["west", "east"]]), a = army(s, WM), { dest, mid } = trip(s, a);
  s.provinces[mid].owner = "east";
  const r = route(s, a, dest);
  assert.ok(r.path.includes(mid) ? r.hostile === true : !r.hostile);
  for (const p of world.provinceIds) if (![WM, dest].includes(p)) s.provinces[p].owner = "east";
  assert.equal(route(s, a, dest).hostile, true, "there is no other");
  assert.equal(route(s, a, mid).hostile, undefined, "it is the target itself");
  delete s.relations[pairKey("west", "east")];
  assert.equal(route(s, a, dest), null, "closed by peace");
});

test("a march goes through the stops it was given, in their order", () => {
  let s = mine();
  const a = army(s, WM), { dest, mid } = trip(s, a);
  const stop = world.provinces[WM].neighbors.map((n) => n.id).find((p) => p !== mid && p !== dest) ?? dest;
  const plan = planMove(rules, world, s, a, 0, { province: dest, via: [stop, WM] });
  assert.deepEqual(plan.path.slice(0, 3), [WM, stop, WM]);
  const straight = planMove(rules, world, s, a, 0, { province: dest });
  assert.ok(plan.arriveAt > straight.arriveAt);
  const r = send(s, "Move", { provinceId: dest, via: [stop, WM] });
  assert.ok(r.ok, r.reason);
  assert.deepEqual([r.state.armies.army_w.move.leg.b, ...r.state.armies.army_w.move.path], plan.path.slice(1));
  s = engine.advanceTo(r.state, Math.ceil(plan.arriveAt) + 1000);
  assert.equal(s.armies.army_w.location, dest);
  assert.equal(s.armies.army_w.move, null);
  const round = send(mineWith(WM), "Move", { provinceId: WM, via: [stop] });
  assert.ok(round.ok, "there and back");
});
const mineWith = (at) => { const s = mine(); army(s, at); return s; };

test("a redirected army on the road takes the stops too", () => {
  let s = mine();
  const a = army(s, WM), { dest, mid } = trip(s, a);
  s = engine.advanceTo(send(s, "Move", { provinceId: mid }).state, 3_600_000);
  const r = send(s, "Redirect", { provinceId: dest, via: [WM] });
  assert.ok(r.ok, r.reason);
  assert.equal(r.state.armies.army_w.move.leg.toFrac, 0, "back first");
  assert.equal(engine.advanceTo(r.state, days(12)).armies.army_w.location, dest);
});

test("bad stops are refused", () => {
  const s = mineWith(WM), dest = world.provinces[WM].neighbors[0].id;
  const code = (via) => send(s, "Move", { provinceId: dest, via }).code;
  assert.equal(code(["prov_nowhere"]), "UnknownProvince");
  assert.equal(code("prov_x"), "BadPayload");
  assert.equal(code([3]), "BadPayload");
  assert.equal(code(Array(21).fill(dest)), "BadPayload");
  assert.equal(code([HC]), "CannotEnter");
});

test("a crossing marches to a Port it reaches without hostile land", () => {
  const s = mine([["west", "east"]]);
  const a = army(s, WM);
  const dest = world.provinceIds.find((p) => p !== WM && world.seas.ofProvince[p] && planCrossing(rules, world, s, a, p));
  if (dest) assert.ok(!planCrossing(rules, world, s, a, dest).march?.hostile);
});

/** Two towns joined by a road that the fastest way from WM to `dest` doesn't use, and `dest`. */
function sideRoad(s, a) {
  for (const x of world.provinceIds) for (const { id: y } of world.provinces[x].neighbors) for (const dest of world.provinceIds) {
    if ([x, y, dest].includes(HC) || dest === WM || x > y) continue;
    const { path } = route(s, a, dest) ?? { path: [] };
    if (path.length && !path.some((p, i) => (p === x && path[i + 1] === y) || (p === y && path[i + 1] === x))) return { a: x, b: y, dest };
  }
  throw new Error("no such road");
}
const uses = (path, { a, b }) => path.some((p, i) => (p === a && path[i + 1] === b) || (p === b && path[i + 1] === a));

test("a stop on a road leads along that road, and the stops passed are struck off (D-299)", () => {
  let s = mine();
  const a = army(s, WM), road = sideRoad(s, a), stop = { a: road.a, b: road.b, f: 0.4 };
  const plan = planMove(rules, world, s, a, 0, { province: road.dest, via: [stop] });
  assert.ok(uses(plan.path, stop), plan.path.join());
  const r = send(s, "Move", { provinceId: road.dest, via: [stop] });
  assert.ok(r.ok, r.reason);
  s = r.state;
  assert.deepEqual(s.armies.army_w.move.via, [stop]);
  let passed = null;
  for (let h = 1; h < 24 * 20 && s.armies.army_w.move; h++) {
    s = engine.advanceTo(s, h * 3_600_000);
    if (s.armies.army_w.move && !s.armies.army_w.move.via.length) passed ??= s.armies.army_w.location;
  }
  assert.equal(s.armies.army_w.location, road.dest);
  assert.ok(passed === null || [road.a, road.b].includes(passed));
  assert.ok(Math.abs(s.events.findLast((e) => e.type === "ArmyArrived").time - plan.arriveAt) <= 10);
});

test("an army on that road already goes on past the point", () => {
  let s = mineWith(WM);
  const to = world.provinces[WM].neighbors.find((n) => n.id !== HC).id;
  s.armies.army_w.road = { a: WM, b: to, f: 0.3 };
  const plan = (f) => planMove(rules, world, s, s.armies.army_w, 0, { province: to, via: [{ a: WM, b: to, f }] });
  assert.equal(plan(0.6).arriveAt, armyStarts(rules, world, s, s.armies.army_w, 0).find((x) => x.province === to).at);
  assert.deepEqual(plan(0.6).path, [to]);
  assert.deepEqual(plan(0.1).path, [WM, to], "back to the point behind it, by way of the town");
});

test("bad road stops are refused; the list of those ahead", () => {
  const s = mineWith(WM), dest = world.provinces[WM].neighbors.find((n) => n.id !== HC).id;
  const code = (stop) => send(s, "Move", { provinceId: dest, via: [stop] }).code;
  assert.equal(code({ a: WM, b: WM, f: 0.5 }), "NoRoad");
  assert.equal(code({ a: WM, b: dest, f: 1 }), "BadPayload");
  assert.equal(code({ a: WM, b: dest, f: 0.5, x: 1 }), "BadPayload");
  assert.equal(code({ a: WM, b: Object.keys(world.provinces[WM].coast)[0], f: 0.3 }), "NoRoad", "not down to the shore");
  const r = { a: "p", b: "q", f: 0.5 };
  assert.deepEqual(stopsAhead([r, "p", "x"], "q", "p"), ["x"]);
  assert.deepEqual(stopsAhead([r, "p"], "z", "p"), [r, "p"]);
  assert.deepEqual(stopsAhead(["a", "b"], null, "a"), ["b"]);
});

test("a crossing goes through its stops, and boards in the last one if that is a Port", () => {
  const s = mine();
  const ports = world.provinceIds.filter((p) => p !== HC && world.seas.ofProvince[p]);
  for (const p of ports) s.provinces[p].buildings = { port: 1 };
  const a = army(s, WM);
  let tried = 0;
  for (const dest of ports) for (const port of ports) {
    if (port === dest || port === WM || dest === WM) continue;
    const plan = planCrossing(rules, world, s, a, dest, { via: [port] });
    if (!plan) continue;
    tried++;
    assert.equal(plan.port, port);
    assert.equal(plan.march.path.at(-1), port);
    const r = send(s, "Embark", { provinceId: dest, via: [port] });
    assert.ok(r.ok, r.reason);
    assert.equal(r.state.embarks.army_w.port, port);
    assert.deepEqual(r.state.armies.army_w.move.via, []);
    const inland = send(s, "Embark", { provinceId: dest, via: [port, WM, port] });
    assert.deepEqual(inland.state.armies.army_w.move.via, [port, WM]);
  }
  assert.ok(tried > 0);
});

test("v31 → v32: marches of an older save have no stops", () => {
  const old = { schemaVersion: 31, armies: { a: { id: "a", move: { dest: "x" } }, b: { id: "b", move: null } } };
  assert.deepEqual(MIGRATIONS[31](old), { schemaVersion: 32, armies: { a: { id: "a", move: { dest: "x", via: [] } }, b: { id: "b", move: null } } });
  assert.ok(!("via" in old.armies.a.move));
});
