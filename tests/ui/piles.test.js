// Armies of one realm on the same spot share one mark (D-286).
import test from "node:test";
import assert from "node:assert/strict";
import { armyMarkers, markerAt } from "../../ui/map/armies.js";
import { pileUp } from "../../ui/map/piles.js";

const army = (id, owner, n, more = {}) => ({ id, owner, role: "field", location: "p", units: { knights: n }, move: null, road: null, ...more });
const look = (list, o = {}) => {
  const m = armyMarkers({ p: [100, 100], q: [105, 100], r: [200, 100] }, { armies: Object.fromEntries(list.map((a) => [a.id, a])), ...o.view }, 0);
  pileUp(m, { ppu: o.ppu ?? 3, height: 31, spacing: 40, isOpen: (id) => (o.selected ?? []).includes(id) });
  return Object.fromEntries(m.map((x) => [x.id, x]));
};

test("armies of one realm in one town share a mark: the largest stands for them", () => {
  const m = look([army("a", "west", 2), army("b", "west", 5), army("c", "west", 1)]);
  assert.deepEqual([m.a.hidden, m.b.hidden, m.c.hidden], [true, false, true]);
  assert.deepEqual(m.b.others, ["a", "c"]);
  assert.equal(m.b.dx, 0);
});

test("the pile opens side by side while one of its armies is selected", () => {
  const m = look([army("a", "west", 2), army("b", "west", 5)], { selected: ["b"] });
  assert.deepEqual([m.a.hidden, m.b.hidden, m.b.others.length], [false, false, 0]);
  assert.equal(m.b.dx - m.a.dx, 40);
});

test("another realm keeps its own mark beside the pile", () => {
  const m = look([army("a", "west", 2), army("b", "west", 5), army("c", "east", 1)]);
  assert.deepEqual([m.b.hidden, m.c.hidden], [false, false]);
  assert.equal(Math.abs(m.b.dx - m.c.dx), 40);
});

test("the same spot is judged on screen: apart when zoomed in, one mark from afar", () => {
  const two = [army("a", "west", 2), army("b", "west", 5, { location: "q" })];
  assert.equal(look(two, { ppu: 6 }).a.hidden, false);
  assert.equal(look(two, { ppu: 3 }).a.hidden, true);
  const open = look(two, { ppu: 3, selected: ["a"] });
  const at = (m) => [m.x * 3 + m.dx, m.y * 3 + m.dy];
  assert.equal(Math.abs(at(open.a)[0] - at(open.b)[0]), 40, "opened, they stand in one row");
});

test("a mark never hides that one army fights or flees, nor one only remembered", () => {
  const flee = army("b", "west", 5, { move: { retreat: true, leg: null } });
  assert.equal(look([army("a", "west", 2), flee]).a.hidden, false);
  const seen = { lastSeen: { x: { ...army("x", "west", 3), at: 0 } } };
  const m = look([army("a", "west", 2)], { view: seen });
  assert.deepEqual([m.a.hidden, m["seen:x"].hidden], [false, false]);
});

test("a hidden army is not under the pointer: the one that stands for it is", () => {
  const m = Object.values(look([army("a", "west", 5), army("b", "west", 2)]));
  assert.equal(markerAt(m, (x, y) => [x, y], 100, 80, 40), "a");
});
