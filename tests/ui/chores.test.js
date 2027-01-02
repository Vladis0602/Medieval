// Spreading the windows' refreshing over frames (M5.5, D-113).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createChores, PATIENCE_MS } from "../../ui/chores.js";

function setup() {
  const log = [];
  const env = { t: 0, timer: null };
  const chores = createChores([{ every: 100, run: () => log.push("a") }, { every: 400, run: () => log.push("b") }],
    { now: () => env.t, later: (fn, ms) => { env.timer = { fn, at: env.t + ms }; return env.timer; }, cancel: () => { env.timer = null; } });
  return { log, env, chores };
}

test("one chore per frame, each as often as it asked", () => {
  const { log, env, chores } = setup();
  chores.all();
  assert.deepEqual(log.splice(0), ["a", "b"]);
  for (env.t = 16; env.t <= 816; env.t += 16) { const n = log.length; chores.tick(); assert.ok(log.length - n <= 1); }
  assert.ok([1, 2].includes(log.filter((x) => x === "b").length));
  assert.ok(log.filter((x) => x === "a").length >= 6);
});

test("when the game stops, everything catches up once", () => {
  const { log, env, chores } = setup();
  chores.all();
  log.length = 0;
  env.t = 10;
  chores.tick();
  assert.deepEqual(log, [], "nothing is due yet");
  env.t = env.timer.at;
  env.timer.fn();
  assert.deepEqual(log, ["a", "b"]);
  assert.equal(env.timer, null);
});

test("while the map is moving the windows wait, but not for ever, and catch up when it stops", () => {
  const log = [], env = { t: 0, timer: null, busy: true };
  const chores = createChores([{ every: 100, run: () => log.push("a") }], { busy: () => env.busy, now: () => env.t, later: (fn, ms) => { env.timer = { fn, at: env.t + ms }; return env.timer; }, cancel: () => { env.timer = null; } });
  chores.all();
  log.length = 0;
  for (env.t = 16; env.t < PATIENCE_MS; env.t += 16) chores.tick();
  assert.deepEqual(log, []);
  env.t = PATIENCE_MS + 100;
  chores.tick();
  assert.deepEqual(log, ["a"]);
  env.timer.fn();
  assert.deepEqual(log, ["a"], "still moving: it waits on");
  env.busy = false;
  env.timer.fn();
  assert.deepEqual(log, ["a", "a"]);
});
