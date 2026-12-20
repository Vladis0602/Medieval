// Local host: real clock × GAME_SPEED, pause, speed change, orders, and replay from the journal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalHost } from "../../host/localHost.js";
import { hours, minutes } from "../../engine/index.js";
import { rules, testEngine, testSetup } from "../helpers.js";

const engine = testEngine();

function setup(opts = {}) {
  const clock = { ms: 1000 };
  const host = createLocalHost({ engine, state: engine.createState(testSetup), now: () => clock.ms, ...opts });
  return { clock, host };
}

test("default speed is the single-player default from time.json (x168)", () => {
  const { host } = setup();
  assert.equal(host.mode, "singleplayer");
  assert.equal(host.getSpeed(), rules.time.gameSpeeds.singleplayerDefault);
  assert.equal(host.getSpeed(), 168);
});

test("game time = real time × GAME_SPEED", () => {
  const { clock, host } = setup({ speed: 168 });
  clock.ms += 1000; // one real second
  assert.equal(host.gameTime(), 168_000);
  // One game hour takes 3600 / 168 ≈ 21.4 real seconds (GDD §4).
  clock.ms += 3_600_000 / 168 - 1000;
  assert.equal(host.update().time, hours(1));
  assert.equal(host.getState().tick, 6);
});

test("pause stops the game clock; resume continues from the same moment", () => {
  const { clock, host } = setup({ speed: 100 });
  clock.ms += 10_000;
  host.pause();
  assert.equal(host.isPaused(), true);
  const frozen = host.gameTime();
  assert.equal(frozen, 1_000_000);
  clock.ms += 3_600_000; // the tab stays open an hour while paused
  assert.equal(host.update().time, frozen);
  host.resume();
  clock.ms += 1000;
  assert.equal(host.gameTime(), frozen + 100_000);
  host.pause();
  host.pause(); // pausing twice is harmless
  assert.equal(host.gameTime(), frozen + 100_000);
});

test("speed changes apply from the moment they are made", () => {
  const { clock, host } = setup({ speed: 168 });
  clock.ms += 1000;
  host.setSpeed(336);
  clock.ms += 1000;
  assert.equal(host.gameTime(), 168_000 + 336_000);
  host.setSpeed(5000);
  clock.ms += 1000;
  assert.equal(host.gameTime(), 168_000 + 336_000 + 5_000_000);
  assert.throws(() => host.setSpeed(5001), RangeError);
  assert.throws(() => host.setSpeed(0), RangeError);
  assert.throws(() => host.setSpeed(NaN), RangeError);
  assert.equal(host.getSpeed(), 5000);
});

test("game time never runs backwards, even if the real clock does", () => {
  const { clock, host } = setup({ speed: 10 });
  clock.ms += 5000;
  host.update();
  clock.ms -= 4000;
  assert.equal(host.gameTime(), 50_000);
  assert.equal(host.update().time, 50_000);
});

test("orders submitted while paused take effect at the paused time", () => {
  const { clock, host } = setup({ speed: 1000, paused: true });
  clock.ms += 60_000;
  const r = host.submit(host.makeOrder("player_1", "TestGrant", { amount: 40 }));
  assert.equal(r.ok, true);
  assert.equal(r.state.time, 0);
  assert.equal(host.getState().realms.realm_a.gold, 40);
  const bad = host.submit(host.makeOrder("player_1", "TestGrant", { amount: -1 }));
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "BadPayload");
  assert.equal(host.journal.length, 1, "only accepted orders are journalled");
});

test("the journal replays the match exactly", () => {
  const { clock, host } = setup({ speed: 5000 });
  const steps = [
    ["TestGrant", { amount: 300 }],
    ["TestRoll", { delayMinutes: 13, repeat: 20, cost: 10 }],
    ["TestRoll", { delayMinutes: 4, repeat: 9, cost: 25 }],
  ];
  for (const [type, payload] of steps) {
    clock.ms += 777;
    host.update();
    assert.equal(host.submit(host.makeOrder("player_1", type, payload)).ok, true);
  }
  clock.ms += 60_000;
  const live = host.update();

  let replay = engine.createState(testSetup);
  for (const { time, order } of host.journal) replay = engine.applyOrder(replay, order, time).state;
  replay = engine.advanceTo(replay, live.time);
  assert.deepEqual(replay, live);
  assert.ok(live.time > minutes(60));
});
