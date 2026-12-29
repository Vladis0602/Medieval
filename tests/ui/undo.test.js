// Taking a march back (D-296): real orders through the engine, and the bar that offers it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { undoOrders } from "../../ui/undo.js";
import { armyBarHtml, armyInfo, groupTold, wayTold } from "../../ui/panels/army.js";
import { wayInfo } from "../../ui/panels/crossing.js";
import { createSelection } from "../../ui/selection.js";
import { engine, world, setup, later, ok, WM, GW, IH, HC } from "../fixtures/seaWorld.js";

function game() {
  const s = setup();
  for (const p of world.provinceIds) s.provinces[p].owner = p === HC ? "south" : "west";
  for (const [id, a] of Object.entries(s.armies)) if (a.owner !== "west") delete s.armies[id];
  s.armies.army_a = { ...Object.values(s.armies)[0], id: "army_a", owner: "west", location: WM, units: { men_at_arms: 4 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false };
  return s;
}
const back = (s, before) => undoOrders(["army_a"], before, s).reduce((x, o) => ok(x, "west", o.type, o.payload), s);
const go = (s, type, payload) => ok(s, "west", type, { armyId: "army_a", ...payload });

test("an army that stood in a city stands there again, at once or after the way back", () => {
  const before = game(), s = go(before, "Move", { provinceId: GW });
  assert.equal(undoOrders(["army_a"], before, s)[0].type, "Halt", "it has not gone anywhere yet");
  const same = back(s, before).armies.army_a;
  assert.deepEqual([same.move, same.road, same.location], [null, null, WM]);
  const home = later(back(later(s, 3), before), 4).armies.army_a;
  assert.deepEqual([home.move, home.road, home.location], [null, null, WM]);
});

test("a redirected army goes on to where it was going, by the same way", () => {
  const before = later(go(game(), "Move", { provinceId: IH }), 1);
  const s = back(go(before, "Redirect", { provinceId: WM }), before);
  assert.equal(s.armies.army_a.move.dest, IH);
  assert.deepEqual(s.armies.army_a.move.path, before.armies.army_a.move.path);
});

test("from a point on a road it goes back to that point; nothing to do, no order", () => {
  const road = { a: WM, b: GW, f: 0.3 }, before = game();
  before.armies.army_a.road = road;
  const s = later(go(before, "Move", { provinceId: GW }), 2);
  assert.deepEqual(undoOrders(["army_a"], before, s)[0].payload, { armyId: "army_a", provinceId: WM, toward: GW, frac: 0.3 });
  assert.deepEqual(later(back(s, before), 6).armies.army_a.road, road);
  assert.deepEqual(undoOrders(["army_a", "gone"], before, before), []);
});

test("a fleet goes back to its sea and its task", () => {
  const before = { time: 0, fleets: { f: { id: "f", at: "z1", task: "guard", move: null } } };
  const now = { time: 1, fleets: { f: { id: "f", at: "z1", task: "raid", move: { path: [], leg: { from: "z1", to: "z2" } } } } };
  assert.deepEqual(undoOrders(["f"], before, now), [{ type: "MoveFleet", payload: { fleetId: "f", to: "z1", task: "guard" } }]);
  assert.deepEqual(undoOrders(["f"], now, { ...now, fleets: { f: { ...now.fleets.f, move: { path: ["z3"], leg: now.fleets.f.move.leg } } } })[0].payload.to, "z2");
});

test("the bar: one line while it waits for a click, Undo after an order; the map is told the times", () => {
  const s = game(), ctx = (x) => ({ world, engine, state: engine.visibleState(x, "p_west"), playerId: "p_west" });
  const aiming = armyBarHtml(armyInfo("army_a", null, ctx(s)), { mode: "move", by: "sea" });
  assert.match(aiming, /class="army-aim"/);
  assert.match(aiming, /data-by="sea" aria-pressed="true"/);
  assert.doesNotMatch(aiming, /unit-cards/);
  assert.match(armyBarHtml(armyInfo("army_a", null, ctx(s)), { done: "Order given.", undo: true }), /data-undo/);
  assert.equal(wayTold("army_a", ctx(s)), null);
  const on = go(s, "Move", { provinceId: IH }), told = wayTold("army_a", ctx(on));
  assert.equal(told.name, world.provinces[IH].name);
  assert.equal(told.times.at(-1), told.eta);
  assert.ok(Math.abs(told.eta - on.events.findLast((e) => e.type === "ArmyMoveOrdered").payload.etaAt) < 2);
});

test("an army that boards tells its voyage and when it lands; a group the arrival of its last army", () => {
  const ctx = (x) => ({ world, engine, state: engine.visibleState(x, "p_west"), playerId: "p_west" });
  const s = go(game(), "Embark", { provinceId: IH }), told = wayTold("army_a", ctx(s));
  assert.equal(told.voyage.port, WM);
  assert.equal(told.voyage.line.at(-1), IH);
  const sailed = later(s, 12), landing = sailed.events.find((e) => e.type === "ArmyEmbarked").payload.etaAt;
  assert.ok(Math.abs(told.eta - landing) < 5, "the same time as once it sails");
  const inland = game();
  inland.armies.army_a.location = GW;
  const far = wayTold("army_a", ctx(go(inland, "Embark", { provinceId: IH })));
  if (far.voyage.port !== GW) assert.ok(far.eta > told.eta, "the march to the Port counts");
  const two = game();
  two.armies.army_b = { ...two.armies.army_a, id: "army_b", location: GW };
  const both = ok(go(two, "Move", { provinceId: IH }), "west", "Move", { armyId: "army_b", provinceId: IH });
  assert.deepEqual(Object.keys(groupTold(["army_a", "army_b"], ctx(both))).length, 1);
  assert.deepEqual(groupTold(["army_a"], ctx(game())), {});
});

test("who chose the ship is not sent by land: a road means its province, and a refusal tells why", () => {
  const pick = createSelection(), s = game(), ctx = { world, engine, state: engine.visibleState(s, "p_west"), playerId: "p_west" };
  pick.setMode("move");
  const road = { a: GW, b: WM, f: 0.1 };
  assert.deepEqual(pick.onRoute({ road }), { road });
  pick.by = "sea";
  assert.deepEqual(pick.onRoute({ road }), { province: GW });
  assert.equal(wayInfo("army_a", { province: IH }, ctx, "sea").sea, true);
  const inland = world.provinceIds.find((p) => !world.seas.ofProvince[p] && p !== WM && wayInfo("army_a", { province: p }, ctx));
  if (inland) { assert.match(wayInfo("army_a", { province: inland }, ctx, "sea").blocked, /coast/); assert.doesNotMatch(wayInfo("army_a", { province: inland }, ctx).blocked ?? "", /coast/); }
});
