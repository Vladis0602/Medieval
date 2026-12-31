// The clock of a match doesn't play the hours the computer slept (D-318).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LONGEST_STEP_MS, wakefulClock } from "../../host/wakefulClock.js";

test("it runs like the real clock, but time away counts as one short step", () => {
  let real = 1000;
  const clock = wakefulClock(() => real);
  assert.equal(clock(), 0);
  for (let i = 0; i < 10; i++) { real += 16; clock(); }
  assert.equal(clock(), 160);
  real += 8 * 3_600_000; // a night
  assert.equal(clock(), 160 + LONGEST_STEP_MS);
  real -= 500;
  assert.equal(clock(), 160 + LONGEST_STEP_MS, "never backwards");
  real += 20;
  assert.equal(clock(), 180 + LONGEST_STEP_MS);
});
