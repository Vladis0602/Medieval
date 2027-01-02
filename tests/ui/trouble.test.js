// Errors while a game runs: the rest of the screen goes on, and the player is told.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eachOf, mountTrouble, Silence, troubleText } from "../../ui/trouble.js";

test("one part that fails doesn't keep the others from being drawn", () => {
  const done = [];
  assert.throws(() => eachOf([() => { throw new Error("map"); }, () => done.push("clock"), () => { throw new Error("news"); }, () => done.push("end")]), /map/);
  assert.deepEqual(done, ["clock", "end"]);
  eachOf([() => done.push("fine")]);
  assert.equal(done.length, 3);
});

test("the message says whether the game goes on", () => {
  assert.match(troubleText(new Error("x"), true), /has stopped[\s\S]*last save[\s\S]*\(x; version \d/);
  assert.match(troubleText(new Error("x"), false), /goes on/);
});

test("a game that doesn't answer is told, and the message goes when it answers again (D-319)", (t) => {
  t.mock.method(console, "error", () => {});
  const made = [], done = [];
  const el = () => { const e = { hidden: false, kids: [], setAttribute() {}, append() {}, addEventListener(_, press) { e.press = press; }, replaceChildren(...k) { e.kids = k; } }; made.push(e); return e; };
  const tell = mountTrouble({ page: { createElement: el, body: { append() {} }, defaultView: null }, onReport: (text) => done.push(text) });
  tell(null);
  assert.equal(made.length, 0);
  tell(new Silence());
  assert.match(made[0].kids[0].textContent, /hasn't answered/);
  tell(null);
  assert.equal(made[0].hidden, true);
  tell(new Error("x"), true);
  tell(null);
  assert.equal(made[0].hidden, false, "another trouble stays");
  made[0].kids.find((k) => k.textContent === "Send feedback").press();
  assert.match(done[0], /has stopped[\s\S]*\(x; /, "the report names the error");
});
