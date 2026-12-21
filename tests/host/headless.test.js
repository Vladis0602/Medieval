// M1 "done when": an empty game runs for 4 game weeks headless (Node here; the browser runs the
// same code in tools/headless.html).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runEmptyGame } from "../../host/headless.js";
import { rules } from "../helpers.js";

test("an empty game runs 4 game weeks frame by frame and matches a single jump", () => {
  const r = runEmptyGame(rules, { days: 28, gameSeed: 1 });
  assert.equal(r.ticks, 28 * 24 * 6);
  assert.equal(r.ticks, r.expectedTicks);
  assert.equal(r.fingerprintStepped, r.fingerprintJumped);
  assert.equal(r.match, true);
  assert.ok(r.frames > 20_000, "really ran frame by frame");
});

test("the empty-game fingerprint is stable (same in Node and the browser)", () => {
  const r = runEmptyGame(rules, { days: 28, gameSeed: 1 });
  assert.equal(r.fingerprintStepped, "942f4acb4cc50e34aa889b4c4497506b");
});
