// Blockades (stage 3 of the naval layer, D-195 to D-197): closed Ports, trade that looks for another way,
// castles fed by sea, and straits closed to armies. The world is tests/fixtures/seaWorld.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { straitClosed, siegeHunger, tradeRoute, visibleState, willFight, planMove, occupationStatus, buildWorld, createEngine, portShut } from "../../engine/index.js";
import { rules } from "../helpers.js";
import { WM, GW, FM, IH, W, E, setup, fleet, ok, no, later, of, world, map, scenario } from "../fixtures/seaWorld.js";

const N = rules.sea.fleet.holdShips;
const TICK = 1 / 6;
const army = (id, owner, location, units, extra = {}) => ({ id, owner, location, units, commanderId: null, role: "field", move: null, road: null, raiding: false, forced: false, standing: null, wait: null, homes: {}, lost: {}, siegeOrder: null, ...extra });

test("enough blockading ships close every enemy Port on the sea, and it opens when they go", () => {
  let s = setup({ wars: [["east", "west"], ["east", "north"]] });
  const id = fleet(s, "east", W, { cog: N - 1 }, "blockade");
  s = later(s, TICK);
  assert.deepEqual(s.blockades, {}, "too few");
  fleet(s, "east", W, { raider: 0.4 }, "blockade"); // a damaged ship is a ship
  s = later(s, TICK);
  assert.deepEqual(Object.keys(s.blockades).sort(), [GW, WM]);
  assert.deepEqual([s.blockades[WM].zones, s.blockades[WM].by], [[W], "east"]);
  assert.equal(of(s, "BlockadeBegan").find((e) => e.provinceId === WM).shut, true);
  s = ok(s, "east", "SetFleetTask", { fleetId: id, task: "guard" });
  s = later(s, TICK);
  assert.deepEqual([s.blockades, of(s, "BlockadeLifted").length], [{}, 2]);
});

test("peace ends a blockade, and it needs no peace partner's Port", () => {
  let s = setup({ wars: [["east", "west"]] });
  fleet(s, "east", W, { cog: N }, "blockade");
  s = later(s, TICK);
  assert.deepEqual(Object.keys(s.blockades), [WM]);
  s.relations = {};
  assert.deepEqual(later(s, TICK).blockades, {});
});

test("no goods pass a closed Port: the contract waits, and goes on when it opens", () => {
  let s = setup({ allies: ["west", "north"], wars: [["east", "west"], ["east", "north"]] });
  const sea = (x) => tradeRoute(rules, world, x, "west", "north");
  const free = sea(s);
  assert.ok(free);
  s.blockades = { [WM]: { zones: [W], by: "east", since: 0 } };
  const now = sea(s);
  assert.ok(!now || !now.sea.flat().includes(WM), "not through the closed Port");
  s.blockades = { [WM]: { zones: [E], by: "east", since: 0 } };
  assert.deepEqual(sea(s), free, "another sea's side doesn't matter");
});

test("a blockading fleet fights a raider and a guard; two raiders don't fight", () => {
  const s = setup({ wars: [["east", "west"]] });
  const f = (owner, task) => ({ owner, task });
  assert.ok(willFight(s, f("east", "blockade"), f("west", "raid")) && willFight(s, f("east", "blockade"), f("west", "blockade")));
  assert.ok(!willFight(s, f("east", "raid"), f("west", "raid")) && !willFight(s, f("east", "blockade"), f("north", "guard")));
});

test("a besieged castle with an open Port eats its food slower", () => {
  const s = setup({ wars: [["east", "west"]] });
  assert.equal(siegeHunger(rules, world, s, WM), rules.sea.fleet.openPortFood);
  s.provinces[WM].fortLevel = 2;
  s.provinces[WM].food = 4;
  s.armies.g = army("g", "west", WM, { men_at_arms: 2 }, { role: "garrison" });
  s.armies.b = army("b", "east", WM, { men_at_arms: 9 });
  let a = later(s, TICK);
  const open = occupationStatus(rules, world, a, WM).foodLasts;
  const shut = structuredClone(a);
  fleet(shut, "east", W, { cog: N }, "blockade");
  const b = later(shut, 1);
  assert.ok(portShut(world, b, WM));
  a = later(a, 1);
  const eaten = (x) => shut.provinces[WM].food - x.provinces[WM].food;
  assert.ok(eaten(b) > eaten(a) * 1.7, `${eaten(b)} against ${eaten(a)}`);
  assert.ok(Math.abs(occupationStatus(rules, world, b, WM).foodLasts / open - rules.sea.fleet.openPortFood) < 0.05);
  s.provinces[WM].buildings = {};
  assert.equal(siegeHunger(rules, world, s, WM), 1, "no Port, no food by sea");
});

test("hostile ships close a strait to armies, for a new march and for one under way", () => {
  const m = structuredClone(map);
  for (const p of m.provinces) for (const n of p.neighbors) if ([p.id, n.id].sort().join() === [GW, WM].sort().join()) n.link = "strait";
  const w2 = buildWorld(rules, m, scenario);
  const e2 = createEngine(rules, { world: w2 });
  const s = setup({ allies: ["west", "north"], wars: [["east", "west"], ["east", "north"]] });
  s.armies.a = army("a", "west", WM, { men_at_arms: 1 });
  const closed = (x) => straitClosed(rules, w2, x, "west", WM, GW);
  const direct = planMove(rules, w2, s, s.armies.a, 0, { province: GW }).path;
  assert.deepEqual([closed(s), direct], [false, [WM, GW]]);
  const id = fleet(s, "east", W, { cog: N }, "guard");
  assert.ok(closed(s));
  assert.ok(!straitClosed(rules, w2, s, "south", WM, GW), "not to others");
  const way = planMove(rules, w2, s, s.armies.a, 0, { province: GW });
  assert.notDeepEqual(way?.path, direct, "round it, or not at all");
  s.fleets[id].task = "raid";
  assert.ok(!closed(s), "raiders don't hold a strait");
  // Under way: it closes before the army gets to it, here from Fenmoor by way of Westmarch.
  s.fleets = {};
  s.provinces[FM].owner = "west";
  s.armies.a.location = FM;
  s.armies.a.move = null;
  const send = (x, id) => e2.applyOrder(x, { orderId: id, playerId: "p_west", issuedAt: x.time, type: "Move", payload: { armyId: "a", provinceId: WM } }, x.time);
  const r = send(s, "o1");
  assert.ok(r.ok, r.reason);
  const t = structuredClone(r.state);
  t.armies.a.move.path = [GW];
  t.armies.a.move.dest = GW;
  fleet(t, "east", W, { cog: N }, "guard");
  const after = e2.advanceTo(t, t.time + 6 * 24 * 3600e3);
  const end = after.state ?? after;
  const stop = end.events.find((e) => e.type === "ArmyMoveBlocked");
  assert.deepEqual([stop?.payload.strait, stop?.payload.blockedAt, end.armies.a.location, end.armies.a.move], [true, GW, WM, null]);
});

test("the view shows closed Ports of his own, his allies and the seas he sees", () => {
  const s = setup({ wars: [["east", "west"]] });
  s.blockades = { [WM]: { zones: [W], by: "east", since: 0 }, [IH]: { zones: [E], by: "west", since: 0 } };
  assert.deepEqual(Object.keys(visibleState(rules, world, s, "p_west").blockades), [WM]);
  assert.deepEqual(Object.keys(visibleState(rules, world, s, "p_south").blockades), []);
  assert.deepEqual(visibleState(rules, world, s, "p_west").portsSeen, [GW, WM], "Ports on the seas he sees");
  void [no, FM];
});

test("a siege on a coast is seen from the sea by who has news from those waters (D-334)", () => {
  const s = setup();
  s.provinces[GW].occupation = { realm: "east", since: 0, stance: "blockade" };
  const seen = (p) => visibleState(rules, world, s, p);
  assert.deepEqual([seen("p_west").sight[GW], seen("p_west").provinces[GW].occupation], ["none", { realm: "east", since: 0 }], "the town itself is too far away");
  assert.equal(seen("p_west").provinces[GW].buildings, null);
  assert.equal(seen("p_south").provinces[GW].occupation, null);
});
