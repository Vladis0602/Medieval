// The drawn way of a march (D-296): its stretches, enemy land, the days, and the end of the line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWays } from "../../ui/map/ways.js";
import { dayMarks, routeStretches, trimEnd, wayParts } from "../../ui/map/wayMarks.js";

const DAY = 24 * 3600 * 1000;
const seats = { a: [0, 0], b: [10, 0], c: [10, 10] };
const ways = createWays(seats);

test("stretches: from a city, from the middle of a road, to a point on one", () => {
  const clock = { now: 0, startAt: 0, times: [DAY, 3 * DAY] };
  assert.deepEqual(routeStretches({ seat: "a" }, ["a", "b", "c"], null, clock), [{ a: "a", b: "b", f0: 0, f1: 1, t0: 0, t1: DAY }, { a: "b", b: "c", f0: 0, f1: 1, t0: DAY, t1: 3 * DAY }]);
  assert.deepEqual(routeStretches({ road: { a: "a", b: "b", f: 0.4 } }, ["b", "c"], null, { now: 5, startAt: 9, times: [20] }).map((s) => [s.f0, s.f1, s.t0, s.t1]), [[0.4, 1, 5, 9], [0, 1, 9, 20]]);
  assert.deepEqual(routeStretches({ road: { a: "a", b: "b", f: 0.4 } }, [], { a: "b", b: "a", f: 0.3 }).map((s) => [s.f0, s.f1]), [[0.4, 0.7]]);
  assert.deepEqual(routeStretches({ seat: "a" }, ["a", "b"], { a: "c", b: "b", f: 0.75 }, clock).at(-1), { a: "b", b: "c", f0: 0, f1: 0.25, t0: DAY, t1: 3 * DAY });
  assert.deepEqual(routeStretches({ seat: "a" }, [], { a: "a", b: "b", f: 0.2 }).map((s) => [s.a, s.f1]), [["a", 0.2]], "without times too");
});

test("a line is cut at the border between two provinces", () => {
  const parts = wayParts(routeStretches({ seat: "a" }, ["a", "b", "c"]), ways);
  assert.deepEqual(parts.map((p) => p.province), ["a", "b", "b", "c"]);
  assert.deepEqual(parts[1].points, [[5, 0], [10, 0]]);
  assert.deepEqual(wayParts(routeStretches({ road: { a: "a", b: "b", f: 0.8 } }, ["a"]), ways).map((p) => p.province), ["b", "a"], "going back");
});

test("a mark where each new day finds the army", () => {
  const marks = dayMarks(routeStretches({ seat: "a" }, ["a", "b", "c"], null, { now: DAY / 2, startAt: DAY / 2, times: [1.5 * DAY, 3.5 * DAY] }), ways);
  assert.deepEqual(marks, [{ day: 2, at: [5, 0] }, { day: 3, at: [10, 2.5] }, { day: 4, at: [10, 7.5] }]);
  assert.deepEqual(dayMarks(routeStretches({ seat: "a" }, ["a", "b"]), ways), [], "no times, no marks");
});

test("the line stops short of its end, pointing the way it went", () => {
  assert.deepEqual(trimEnd([[0, 0], [10, 0], [10, 10]], 4), { points: [[0, 0], [10, 0], [10, 6]], tip: [10, 6], angle: 90 });
  assert.deepEqual(trimEnd([[0, 0], [10, 0], [10, 10]], 12).points, [[0, 0], [8, 0]]);
  assert.equal(trimEnd([[0, 0], [1, 0]], 5), null);
});
