// The bots at sea (D-193), on the two seas of tests/fixtures/seaWorld.js. The bot plays west.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBots } from "../../bots/index.js";
import { admiral } from "../../bots/admiral.js";
import { rules, order } from "../helpers.js";
import { WM, IH, W, E, setup, fleet, engine } from "../fixtures/seaWorld.js";

const A = rules.data.bots.global.admiral;
const think = (s) => createBots(engine, { behaviours: [admiral] }).think(s, "p_west");
const at = (s) => { s.time = A.fromDay * 864e5; return s; };
/** Every order it gives must be one the engine takes. */
const orders = (s) => { const out = think(s); for (const t of out) { const r = engine.checkOrder(s, order("p_west", t.type, t.payload)); assert.ok(!r, `${t.type}: ${r?.reason}`); } return out; };
const war = () => at(setup({ wars: [["west", "east"]] }));

test("no enemy at sea: no ships, and fleets go home", () => {
  assert.deepEqual(orders(at(setup())), []);
  const s = at(setup());
  const id = fleet(s, "west", W, { cog: 1 });
  assert.deepEqual(orders(s).map((t) => [t.type, t.payload]), [["MoveFleet", { fleetId: id, to: WM }]]);
});

test("at war it builds a Shipyard, then Raiders, within its budget", () => {
  const s = war();
  s.provinces[WM].buildings = { port: 1 };
  assert.deepEqual(orders(s).map((t) => [t.type, t.payload.building]), [["Build", "shipyard"]]);
  s.provinces[WM].buildings.shipyard = 1;
  assert.deepEqual(orders(s).map((t) => [t.type, t.payload.ship]), [["BuildShip", "raider"]]);
  fleet(s, "west", WM, { raider: 1, cog: 40 });
  assert.ok(!orders(s).some((t) => t.type === "BuildShip"), "too dear already");
});

test("a hostile coast in reach is worth more ships than the idle two (D-206)", () => {
  const s = war();
  fleet(s, "west", WM, { raider: A.idleShips });
  for (const p of Object.values(s.provinces)) if (p.id !== IH) p.owner = "west"; // rich enough for a third
  s.realms.west.resources.gold = 90000;
  const t = orders(s).find((x) => x.type === "BuildShip");
  assert.equal(t.payload.ship, "raider");
  assert.match(t.why, /coasts/);
});

test("against ships it has seen it builds the one that beats them", () => {
  const s = war();
  fleet(s, "east", W, { war_galley: 2 }, "raid");
  assert.equal(orders(s).find((t) => t.type === "BuildShip").payload.ship, "cog");
  for (const f of Object.values(s.fleets)) f.ships = { cog: 2 };
  assert.equal(orders(s).find((t) => t.type === "BuildShip").payload.ship, "raider");
});

test("a fleet raids the enemy's coast, but not into a stronger guard, and goes home to repair", () => {
  const s = war();
  const id = fleet(s, "west", WM, { raider: 2 });
  assert.deepEqual(orders(s).find((t) => t.type === "MoveFleet").payload, { fleetId: id, to: E, task: "raid" });
  fleet(s, "west", E, { cog: 0.2 }); // eyes there
  fleet(s, "east", E, { war_galley: 4 });
  assert.ok(!orders(s).some((t) => t.payload.fleetId === id && t.payload.to === E));
  s.fleets[id].at = W;
  s.fleets[id].lost = { raider: 3 };
  assert.deepEqual(orders(s).find((t) => t.payload.fleetId === id).payload, { fleetId: id, to: WM });
});

test("it guards where its own goods pass and raiders were at work, and joins fleets that meet", () => {
  const s = war();
  const id = fleet(s, "west", WM, { cog: 2 });
  s.trades.trade_1 = { id: "trade_1", from: "west", to: "north", suspended: null, route: { lanes: [[W]], sea: [], path: [], harbours: [] }, give: {}, get: {} };
  s.events.push({ id: "evt_x", type: "GoodsRaided", time: s.time, payload: { by: "east", realm: "west", zoneId: W } });
  assert.deepEqual(orders(s).find((t) => t.type === "MoveFleet").payload, { fleetId: id, to: W, task: "guard" });
  const other = fleet(s, "west", WM, { cog: 1 });
  assert.deepEqual(orders(s).find((t) => t.type === "MergeFleets").payload, { fleetId: other, intoFleetId: id });
  void IH;
});

test("with enough ships it blockades hostile Ports, first where it besieges; it chases off who closes its own", () => {
  const s = war();
  const id = fleet(s, "west", WM, { cog: rules.sea.fleet.holdShips });
  fleet(s, "west", E, { cog: 0.2 }); // eyes there
  assert.deepEqual(orders(s).find((t) => t.payload.fleetId === id && t.type === "MoveFleet").payload, { fleetId: id, to: E, task: "blockade" });
  fleet(s, "east", W, { raider: 1 }, "blockade");
  s.blockades = { [WM]: { zones: [W], by: "east", since: 0 } };
  assert.deepEqual(orders(s).find((t) => t.payload.fleetId === id && t.type === "MoveFleet").payload, { fleetId: id, to: W, task: "guard" });
});

test("it hunts hostile ships it beats, and stops building Raiders when three can take the full share", () => {
  const s = war();
  const id = fleet(s, "west", WM, { war_galley: 2 });
  fleet(s, "east", W, { raider: 1 }, "raid");
  assert.deepEqual(orders(s).find((t) => t.type === "MoveFleet").payload, { fleetId: id, to: W, task: "guard" });
  const t = war();
  fleet(t, "west", WM, { raider: 3 });
  t.realms.west.resources.gold = 90000;
  const built = orders(t).find((x) => x.type === "BuildShip");
  if (built) assert.notEqual(built.payload.ship, "raider");
});

test("it sees an own army across, and catches a hostile one at sea", () => {
  const s = war();
  const id = fleet(s, "west", WM, { cog: 2 });
  s.armies.army_x = { id: "army_x", owner: "west", role: "field", units: { knights: 4 }, location: WM, move: null, lost: {}, homes: {} };
  s.embarks.army_x = { port: WM, dest: IH, boardedAt: null, scheduleId: null };
  assert.deepEqual(orders(s).find((t) => t.payload.fleetId === id).payload, { fleetId: id, task: "escort" });
  s.embarks = {};
  s.voyages.army_e = { id: "army_e", owner: "east", army: { id: "army_e", owner: "east", role: "field", units: { knights: 4 }, location: IH, move: null, lost: {}, homes: {} }, from: IH, dest: WM, at: W, path: [], leg: { from: W, to: WM, startedAt: s.time - 95 * 3.6e6, arriveAt: s.time + 5 * 3.6e6 }, retreat: false, scheduleId: null };
  assert.deepEqual(orders(s).find((t) => t.payload.fleetId === id).payload, { fleetId: id, to: W, task: "guard" });
});
