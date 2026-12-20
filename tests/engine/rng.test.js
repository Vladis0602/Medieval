import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, hashString } from "../../engine/rng.js";

const draw = (rng, n = 5) => Array.from({ length: n }, () => rng.next());

test("same (gameSeed, eventId) gives the same stream", () => {
  assert.deepEqual(draw(seed(42, "battle_7/round_1")), draw(seed(42, "battle_7/round_1")));
  assert.deepEqual(draw(seed("abc", "x")), draw(seed("abc", "x")));
});

test("different seeds or event ids give different streams", () => {
  const base = draw(seed(42, "evt_1"));
  assert.notDeepEqual(base, draw(seed(43, "evt_1")));
  assert.notDeepEqual(base, draw(seed(42, "evt_2")));
});

test("fixed seed gives fixed values (guards against accidental algorithm changes)", () => {
  const rng = seed(1, "evt_1");
  const values = [rng.int(1, 6), rng.int(1, 6), rng.int(1, 6), rng.int(1, 100)];
  assert.deepEqual(values, [1, 5, 6, 54]);
  assert.equal(hashString("medieval"), "3d980abfbc07d57d4e6649fbe265c87a");
});

test("values stay in range and are roughly uniform", () => {
  const rng = seed(7, "uniform");
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 60_000; i++) {
    const f = rng.next();
    assert.ok(f >= 0 && f < 1);
    counts[rng.int(1, 6) - 1] += 1;
  }
  for (const c of counts) assert.ok(c > 9_000 && c < 11_000, `count ${c} is far from 10,000`);
});

test("helpers: range, chance, pick", () => {
  const rng = seed(3, "helpers");
  for (let i = 0; i < 1000; i++) {
    const r = rng.range(0.9, 1.1);
    assert.ok(r >= 0.9 && r < 1.1);
  }
  assert.equal(rng.chance(0), false);
  assert.equal(rng.chance(1), true);
  assert.ok(["a", "b", "c"].includes(rng.pick(["a", "b", "c"])));
  assert.throws(() => rng.pick([]), RangeError);
  assert.throws(() => rng.int(5, 1), RangeError);
});

test("bad seeds and event ids are refused", () => {
  assert.throws(() => seed(1.5, "x"), TypeError);
  assert.throws(() => seed("", "x"), TypeError);
  assert.throws(() => seed(1, ""), TypeError);
  assert.throws(() => seed(1, 5), TypeError);
});
