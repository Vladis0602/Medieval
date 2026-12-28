// Marches go round hostile land unless they are told to go through it, and take the stops they are given (D-275).
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyStarts, days, pairKey, planCrossing, planMove } from "../../engine/index.js";
import { findRoute } from "../../engine/movement.js";
import { rules, order } from "../helpers.js";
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
