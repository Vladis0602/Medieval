// Bending the way of an army (D-299): stops on the drawn line, what is under the pointer, the new list of stops.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAG, bentStops, gripAt, stopXY, wayPieces } from "../../ui/map/bends.js";
import { createWays } from "../../ui/map/ways.js";
import { routeStretches } from "../../ui/map/wayMarks.js";
import { createSelection } from "../../ui/selection.js";
import { orderFor } from "../../ui/orders.js";
import { wayInfo } from "../../ui/panels/crossing.js";
import { undoOrders } from "../../ui/undo.js";
import { engine, world, setup, ok, WM, HC } from "../fixtures/seaWorld.js";

const seats = { a: [0, 0], b: [100, 0], c: [100, 100], d: [200, 100] };
const ways = createWays(seats);
const same = (x, y) => [x, y];
const pieces = (path, via, from = { seat: path[0] }) => wayPieces(routeStretches(from, path), via, ways);

test("each piece of a way knows the stop it leads to", () => {
  assert.deepEqual(pieces(["a", "b", "c", "d"], []).map((p) => p.next), [0, 0, 0]);
  assert.deepEqual(pieces(["a", "b", "c", "d"], ["b"]).map((p) => p.next), [0, 1, 1]);
  const road = { a: "c", b: "b", f: 0.25 };
  const cut = pieces(["a", "b", "c", "d"], [road, "c"]);
  assert.deepEqual(cut.map((p) => p.next), [0, 0, 1, 2]);
  assert.deepEqual(cut[1].points.at(-1), stopXY(road, seats, ways), "a road is cut at the stop on it");
  assert.deepEqual(pieces(["b", "c"], ["b"], { road: { a: "a", b: "b", f: 0.5 } }).map((p) => p.next), [0, 1], "from the middle of a road");
});

test("a flag is taken before the line; the ends of the way are left to armies and towns", () => {
  const way = { pieces: pieces(["a", "b", "c", "d"], ["b"]), flags: [stopXY("b", seats, ways)] };
  assert.deepEqual(gripAt(way, same, 100 + FLAG.x, FLAG.y, false), { index: 0, stop: true });
  assert.deepEqual(gripAt(way, same, 50, 3, false), { index: 0, stop: false });
  assert.deepEqual(gripAt(way, same, 150, 97, false), { index: 1, stop: false });
  assert.equal(gripAt(way, same, 5, 0, false), null);
  assert.equal(gripAt(way, same, 195, 100, false), null);
  assert.equal(gripAt(way, same, 50, 10, false), null);
  assert.deepEqual(gripAt(way, same, 50, 10, true), { index: 0, stop: false }, "a finger reaches further");
});

test("pulling adds a stop, moves it or takes it away", () => {
  const road = { a: "a", b: "b", f: 0.5 };
  assert.deepEqual(bentStops(["x", "y"], { index: 1, stop: false }, road), ["x", road, "y"]);
  assert.deepEqual(bentStops(["x", "y"], { index: 1, stop: true }, "z"), ["x", "z"]);
  assert.deepEqual(bentStops(["x", "y"], { index: 0, stop: true }, null), ["y"]);
  assert.deepEqual(bentStops(["x", "y"], { index: 1, stop: false }, "x"), ["x", "y"], "no stop twice in a row");
});

test("stops by click: towns and roads, after a target picked before, and back again", () => {
  const sel = createSelection(), road = { a: "a", b: "b", f: 0.5 };
  sel.pickArmy("army_1");
  sel.aimAt({ province: "x" });
  sel.adding = true;
  sel.addStop({ road, near: "a" });
  assert.deepEqual(sel.target, { road, via: ["x"] });
  assert.equal(sel.adding, true);
  sel.addStop({ province: "z" });
  assert.deepEqual(sel.target, { province: "z", via: ["x", road] });
  sel.dropStop();
  assert.deepEqual(sel.target, { road, via: ["x"] });
  sel.setMode(null);
  assert.equal(sel.adding, false);
});

/** West holds all but Highcrag, with a Port on every coast; its army stands in Westmarch. */
function game() {
  const s = setup();
  for (const p of world.provinceIds) { s.provinces[p].owner = p === HC ? "south" : "west"; s.provinces[p].buildings = world.seas.ofProvince[p] ? { port: 1 } : {}; }
  s.armies = { army_a: { ...Object.values(s.armies)[0], id: "army_a", owner: "west", location: WM, units: { men_at_arms: 4 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false } };
  return s;
}
const ctxOf = (s) => ({ world, engine, state: s, playerId: "p_west" });

test("by ship with stops: from the last Port, in the order and when it is taken back", () => {
  const s = game(), ports = world.provinceIds.filter((p) => p !== HC && p !== WM && world.seas.ofProvince[p]);
  let tried = 0;
  for (const port of ports) for (const dest of ports) {
    const target = { province: dest, via: [port] };
    const way = port !== dest && wayInfo("army_a", target, ctxOf(s), "sea");
    if (!way || way.blocked) continue;
    tried++;
    assert.equal(way.portId, port);
    const { payload } = orderFor("Embark", dest, { province: null, army: "army_a", target });
    assert.deepEqual(payload.via, [port]);
    const before = ok(s, "west", "Embark", payload), other = world.provinceIds.find((p) => ![WM, HC, port].includes(p));
    const after = ok(before, "west", "Redirect", { armyId: "army_a", provinceId: other });
    const [back] = undoOrders(["army_a"], before, after);
    assert.deepEqual([back.type, back.payload.via], ["Embark", [port]]);
    assert.equal(ok(after, "west", back.type, back.payload).embarks.army_a.port, port);
  }
  assert.ok(tried > 0);
});
