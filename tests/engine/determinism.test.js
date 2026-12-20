// The two M1 guarantees every later system relies on:
//  - determinism: the same seed and the same orders always give the same state;
//  - catch-up: advanceTo in one call equals advancing in many small steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { days, hours, minutes } from "../../engine/index.js";
import { fingerprint } from "../../host/headless.js";
import { testEngine, testSetup } from "../helpers.js";

const engine = testEngine();

/** A fixed script of orders: [game time, playerId, type, payload]. */
const SCRIPT = [
  [0, "player_1", "TestGrant", { amount: 500 }],
  [0, "bot_1", "TestGrant", { amount: 300 }],
  [minutes(3), "player_1", "TestRoll", { delayMinutes: 17, repeat: 40, cost: 20 }],
  [minutes(45), "bot_1", "TestRoll", { delayMinutes: 10, repeat: 30, cost: 15 }],
  [hours(5) + 1234, "player_1", "TestRoll", { delayMinutes: 0, repeat: 5, cost: 5 }],
  [hours(9), "bot_1", "TestRoll", { delayMinutes: 120, repeat: 10, cost: 1000 }], // rejected: too expensive
  [days(1) + minutes(7), "player_1", "TestGrant", { amount: 1 }],
];

/**
 * Play the script, advancing between orders in steps of `step` game ms (0 = single jumps).
 * @returns {{state: object, results: object[]}}
 */
function play({ gameSeed = testSetup.gameSeed, step = 0, end = days(3) } = {}) {
  let state = engine.createState({ ...testSetup, gameSeed });
  const results = [];
  const advance = (target) => {
    if (step > 0) while (state.time + step < target) state = engine.advanceTo(state, state.time + step);
    state = engine.advanceTo(state, target);
  };
  SCRIPT.filter(([time]) => time <= end).forEach(([time, playerId, type, payload], i) => {
    advance(time);
    const r = engine.applyOrder(state, { orderId: `o_${i}`, playerId, issuedAt: time, type, payload }, time);
    results.push({ ok: r.ok, code: r.code, ref: r.ref });
    state = r.state;
  });
  advance(end);
  return { state, results };
}

test("determinism: same seed + same orders = identical state", () => {
  const a = play();
  const b = play();
  assert.deepEqual(a.state, b.state);
  assert.equal(fingerprint(a.state), fingerprint(b.state));
  assert.deepEqual(a.results, b.results);
  // The script really exercised randomness, scheduling and a rejection.
  assert.ok(a.state.events.filter((e) => e.type === "TestRolled").length > 60);
  assert.deepEqual(a.results.map((r) => r.ok), [true, true, true, true, true, false, true]);
  assert.equal(a.results[5].code, "NotEnoughGold");
});

test("determinism: a different seed gives a different game", () => {
  assert.notEqual(fingerprint(play().state), fingerprint(play({ gameSeed: 99 }).state));
});

test("catch-up: one jump equals many small steps", () => {
  const jump = play();
  for (const step of [1, minutes(1) + 7, minutes(10), hours(1) - 1, hours(7)]) {
    if (step === 1) {
      // 1 ms steps over 3 days would take minutes; check the first 21 game minutes instead
      // (two ticks, two orders and the first roll).
      const end = minutes(21);
      const fine = play({ step, end }).state;
      assert.deepEqual(fine, play({ end }).state);
      assert.equal(fine.tick, 2);
      continue;
    }
    assert.deepEqual(play({ step }).state, jump.state, `step ${step} ms`);
  }
});

test("catch-up: a server that sleeps a whole match catches up in one call", () => {
  const s = engine.createState(testSetup);
  const oneCall = engine.advanceTo(s, days(28));
  let daily = s;
  for (let d = 1; d <= 28; d++) daily = engine.advanceTo(daily, days(d));
  assert.equal(oneCall.tick, 28 * 144);
  assert.deepEqual(oneCall, daily);
});
