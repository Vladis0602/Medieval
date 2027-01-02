// Saved games as files (D-348): a file goes round unchanged, and nothing bad gets in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { SCHEMA_VERSION } from "../../engine/index.js";
import { fileName, packSave, unpackSave } from "../../storage/saveFile.js";
import { createSaves } from "../../storage/saves.js";
import { localStore } from "../../storage/store.js";

const fixture = (v) => JSON.parse(readFileSync(`tests/fixtures/saves/v${v}.json`, "utf8"));
const now = fixture(SCHEMA_VERSION);
const text = (change = (_f) => {}) => { const f = { format: "restless-crowns-save", formatVersion: 1, gameVersion: "0.9.0", ...structuredClone(now) }; change(f); return new Blob([JSON.stringify(f)]); };
const refused = (blob, why, limits) => assert.rejects(unpackSave(blob, limits), why);

test("a save goes into a file and out again unchanged, packed or not", async () => {
  const file = await packSave(now, "0.9.0");
  assert.ok(file.size < JSON.stringify(now).length / 2, "packed");
  const back = await unpackSave(file);
  assert.deepEqual(back.game, now.game);
  const { realmId, realmName, color, difficulty, time, over } = now.head;
  assert.deepEqual([back.head.realmId, back.head.realmName, back.head.color, back.head.difficulty, back.head.time, back.head.over, back.head.kind], [realmId, realmName, color, difficulty, time, over, "manual"]);
  assert.deepEqual(await unpackSave(text()), back);
});

test("files of every older version can still be read", async () => {
  for (const f of readdirSync("tests/fixtures/saves")) {
    const save = JSON.parse(readFileSync(`tests/fixtures/saves/${f}`, "utf8"));
    const back = await unpackSave(await packSave(save, "0.9.0"));
    assert.deepEqual(back.game.state, save.game.state, f);
  }
});

test("what the list shows comes from the state, not from what the file claims", async () => {
  const { head } = await unpackSave(text((f) => Object.assign(f.head, { id: "auto_x", gameId: "x", kind: "auto", time: 5, realmId: "east", over: true })));
  assert.deepEqual([head.time, head.realmId, head.over, head.kind, head.id, head.gameId], [now.head.time, now.head.realmId, now.head.over, "manual", undefined, undefined]);
});

test("foreign, damaged, newer and oversized files are refused in plain words", async () => {
  await refused(new Blob(["hello"]), /isn't a saved game/);
  await refused(new Blob([]), /isn't a saved game/);
  await refused(new Blob(["[1]"]), /isn't a saved game/);
  const file = await packSave(now, "0.9.0");
  await refused(file.slice(0, file.size / 2), /damaged/);
  await refused(text((f) => { f.formatVersion = 2; }), /newer than this game/);
  await refused(text((f) => { f.game.state.schemaVersion = SCHEMA_VERSION + 1; }), /newer than this game/);
  await refused(text((f) => { delete f.game.state.players; }), /damaged/);
  await refused(text((f) => { f.game.speed = -1; }), /damaged/);
  await refused(text((f) => { f.game.playerId = "toString"; }), /damaged/);
  await refused(file, /too large/, { maxFile: 100 });
  await refused(file, /too large/, { maxText: 5000 }); // small, but large once unpacked
});

test("text that could be read as HTML never gets in, nor a name that changes how objects work", async () => {
  await refused(text((f) => { f.head.realmName = "<img src=x onerror=alert(1)>"; }), /damaged/);
  await refused(text((f) => { f.game.state.time = "<b>"; }), /damaged/);
  await refused(text((f) => { f.game.state.armies["\"><script>"] = {}; }), /damaged/);
  const raw = (await text().text()).replace("\"state\":{", "\"state\":{\"__proto__\":{\"x\":1},");
  await refused(new Blob([raw]), /damaged/);
  assert.equal(/** @type {any} */ ({}).x, undefined);
});

test("a file becomes a match of its own: it writes over no save that is here", async () => {
  const kept = new Map();
  const saves = createSaves({ store: async () => localStore({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } }), now: () => 5000 });
  const about = { ...now.head, kind: "auto" };
  delete about.id;
  const auto = await saves.write(about, now.game);
  const file = await unpackSave(await packSave(await saves.raw(auto.id), "0.9.0"));
  const [one, two] = [await saves.adopt(file), await saves.adopt(file)];
  assert.equal(new Set([auto.gameId, one.gameId, two.gameId]).size, 3);
  assert.equal((await saves.list()).length, 3);
  assert.deepEqual((await saves.read(two.id)).game.state, (await saves.read(auto.id)).game.state);
  await assert.rejects(saves.raw("gone"), /no longer exists/);
});

test("a file's name says whose match it is and how far", () => {
  assert.equal(fileName({ realmId: "hungary", time: 0 }), "restless-crowns-hungary-day-1.crowns");
  assert.equal(fileName({ realmId: "a/../b", time: 86_400_000 * 11.5 }), "restless-crowns-a-b-day-12.crowns");
});
