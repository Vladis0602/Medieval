// What an order would mean at a point of the map, and dragging an army there (ui/map/aim.js, carry.js; D-345).

import assert from "node:assert/strict";
import { test } from "node:test";
import { createAim } from "../../ui/map/aim.js";
import { createCarry } from "../../ui/map/carry.js";

const classes = () => { const on = new Set(); return { on, classList: { add: (c) => on.add(c), remove: (c) => on.delete(c), toggle: (c, v) => (v ? on.add(c) : on.delete(c)) } }; };
const ROAD = { a: "prov_a", b: "prov_b", f: 0.5 };

/** A map where `under` is what lies at every point. */
function setup({ under = {}, state = {}, plan = null, mayDrag = true } = {}) {
  const log = [], svg = classes();
  const pick = Object.fromEntries(["army", "fleet", "fort", "port", "province", "onRoad", "onLane", "place", "grip"].map((k) => [k, (...a) => (typeof under[k] === "function" ? under[k](...a) : under[k] ?? null)]));
  pick.toBox = (x, y) => [x, y];
  const view = { armies: { army_1: { id: "army_1", location: "prov_a" }, army_2: { id: "army_2", location: "prov_b", road: null } }, fleets: {}, voyages: {}, ...state };
  const aim = createAim({ svg, world: {}, chart: { zones: { sea_1: [0, 0] } }, pick, state: () => view, bending: () => plan, onAim: (t) => log.push(["aim", t]), onGrip: (g) => log.push(["grip", g]), onChosen: (armies, fleet) => log.push(["chosen", [...armies], fleet]) });
  const camera = { stop() {}, redraw() {}, push() {}, boxSize: () => ({ width: 800, height: 600 }), pad: () => ({}) };
  const carry = createCarry({ els: [svg], camera, pick, aim, marks: { hover() {} }, mayDrag: () => mayDrag, onDrop: (...a) => log.push(["drop", ...a]), onPull: (...a) => log.push(["pull", ...a]) });
  return { aim, carry, log, svg, under };
}

test("nothing selected: nothing to aim at", () => {
  assert.equal(setup({ under: { province: "prov_b" } }).aim.at(1, 1), null);
});

test("an army aims at the fort, then another army, then the road, then the province", () => {
  const under = { fort: { point: ROAD }, army: "army_2", onRoad: ROAD, province: "prov_b" };
  const { aim } = setup({ under });
  aim.selectArmies(["army_1"]);
  assert.deepEqual(aim.at(1, 1), { road: ROAD });
  under.fort = null;
  assert.deepEqual(aim.at(1, 1), { province: "prov_b" });
  under.army = null;
  assert.deepEqual(aim.at(1, 1), { road: ROAD, near: "prov_b" });
  under.onRoad = null;
  assert.deepEqual(aim.at(1, 1), { province: "prov_b" });
});

test("with Shift a stop is never on the coast road, nor a fort", () => {
  const { aim } = setup({ under: { fort: { point: ROAD }, onRoad: { a: "prov_a", b: "sea_1", f: 0.5 }, province: "prov_a" } });
  aim.selectArmies(["army_1"]);
  assert.deepEqual(aim.at(1, 1, true), { province: "prov_a" });
});

test("selecting a fleet takes the army's place, and a finger bends only a way being planned", () => {
  const { aim, log } = setup({ under: { grip: { index: 0, stop: false } }, plan: "way" });
  aim.selectArmies(["army_1"]);
  assert.ok(aim.gripAt(1, 1, false), "the mouse");
  assert.equal(aim.gripAt(1, 1, true), null, "a finger moves the map");
  aim.selectFleet("fleet_1");
  assert.deepEqual(log.at(-1), ["chosen", [], "fleet_1"]);
  assert.equal(aim.armyChosen(), false);
  const planned = setup({ under: { grip: { index: 0, stop: false } }, plan: "plan" }).aim;
  planned.selectArmies(["army_1"]);
  assert.ok(planned.gripAt(1, 1, true), "a finger, on a way being planned");
});

const press = (x, y) => ({ pointerId: 1, clientX: x, clientY: y, shiftKey: false, pointerType: "mouse" });

test("an army dragged and let go is ordered there; stopped, nothing is", () => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  for (const [dropAt, target] of [[[90, 90], { province: "prov_b" }], [undefined, null]]) {
    const { aim, carry, log, svg, under } = setup({ under: { army: "army_1", province: "prov_b" } });
    aim.selectArmies(["army_1"]);
    assert.ok(carry.grab(/** @type {any} */ (press(10, 10))));
    carry.move(/** @type {any} */ (press(12, 10)), () => assert.fail("not a drag yet"));
    assert.equal(carry.dragging(), false);
    carry.move(/** @type {any} */ (press(90, 90)), () => {});
    assert.ok(carry.dragging() && svg.on.has("carrying"));
    under.army = null;
    carry.end(/** @type {any} */ (dropAt));
    assert.deepEqual(log.at(-1), ["drop", target, false]);
    assert.ok(!carry.holds() && !svg.on.has("carrying"));
  }
});

test("an army let go on itself, or one the player may not send, gets no order", () => {
  const { aim, carry, log } = setup({ under: { army: "army_1", province: "prov_a" } });
  aim.selectArmies(["army_1"]);
  carry.grab(/** @type {any} */ (press(10, 10)));
  carry.move(/** @type {any} */ (press(40, 10)), () => {});
  carry.end([12, 10]);
  assert.deepEqual(log.at(-1), ["drop", null, false]);
  const other = setup({ under: { army: "army_1" }, mayDrag: false });
  other.aim.selectArmies(["army_1"]);
  assert.equal(other.carry.grab(/** @type {any} */ (press(10, 10))), false);
});
