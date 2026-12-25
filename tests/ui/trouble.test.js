// Errors while a game runs: the rest of the screen goes on, and the player is told.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eachOf, troubleText } from "../../ui/trouble.js";

test("one part that fails doesn't keep the others from being drawn", () => {
  const done = [];
  assert.throws(() => eachOf([() => { throw new Error("map"); }, () => done.push("clock"), () => { throw new Error("news"); }, () => done.push("end")]), /map/);
  assert.deepEqual(done, ["clock", "end"]);
  eachOf([() => done.push("fine")]);
  assert.equal(done.length, 3);
});

test("the message says whether the game goes on", () => {
  assert.match(troubleText(new Error("x"), true), /has stopped[\s\S]*last save[\s\S]*\(x\)/);
  assert.match(troubleText(new Error("x"), false), /goes on/);
});
