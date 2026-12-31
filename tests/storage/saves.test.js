// Saved games (M12, D-164): a loaded game goes on exactly as if it had never stopped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { days, SCHEMA_VERSION } from "../../engine/index.js";
import { openGame, pageLine } from "../../host/gameHost.js";
import { loadWorld } from "../../host/loadGame.js";
import { createSession } from "../../host/session.js";
import { AUTOSAVES_KEPT, checkFits, createSaves } from "../../storage/saves.js";
import { localStore } from "../../storage/store.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const load = (mapId, scenarioId) => loadWorld(mapId, scenarioId, { root: FIXTURE_MAPS, rules });
const { world } = await load("tiny", "duel");
const settle = () => new Promise((r) => setImmediate(r));

/** A browser's localStorage, in memory. */
function fakeStorage() {
  const kept = new Map();
  return { kept, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } };
}
function setup() {
  const storage = fakeStorage();
  let time = 1000;
  const saves = createSaves({ store: async () => localStore(storage), now: () => (time += 1) });
  const clock = { ms: 0 };
  const seen = [];
  const open = (o) => openGame({ mapId: "tiny", scenarioId: "duel", lines: [() => pageLine(async (m) => { const a = structuredClone(await createdSession(m)); seen.push({ m, a }); return a; })] }).start({ playerId: "p", ...o });
  let createdSession;
  const start = (o) => { createdSession = createSession({ load, saves, now: () => clock.ms }); return open(o); };
  const run = async (host, d) => { for (let i = 0; i < d * 4; i++) { clock.ms += days(0.25) / host.getSpeed(); host.update(); await settle(); } return host.getState(); };
  return { storage, saves, start, run, seen };
}
const NEW = { gameSeed: 7, realmId: "west", difficulty: "hard" };

test("a loaded game goes on like one that never stopped, bots, memory and all", async () => {
  const { start, run, saves } = setup();
  const speed = 1000; // whole milliseconds, so both runs end at the same instant
  const first = await start({ ...NEW, speed, debug: true });
  const army = Object.values(first.getState().armies).find((a) => a.owner === "west" && a.role === "field");
  assert.ok((await first.submit(first.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_greenwood" }))).ok);
  await run(first, 3);
  const head = await first.save("manual");
  const kept = structuredClone(first.getState());
  assert.deepEqual([head.realmId, head.realmName, head.difficulty, head.time, head.over, head.kind], ["west", world.realms.west.name, "hard", kept.time, false, "manual"]);

  const second = await start({ saveId: head.id, debug: true });
  assert.ok(second.isPaused(), "it waits for the player");
  assert.equal(second.getSpeed(), speed);
  assert.equal(second.gameId, first.gameId);
  assert.equal(second.seed, 7);
  assert.deepEqual(second.getState(), kept, "the same view, with the armies last seen");
  second.resume();
  await settle();
  const goneOn = structuredClone(await run(second, 4));

  const third = await start({ ...NEW, speed, debug: true });
  await third.submit(third.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_greenwood" }));
  await run(third, 3);
  assert.deepEqual(await run(third, 4), goneOn);
  assert.equal((await saves.list()).length, 1);
});

test("orders count on after loading: the first one isn't taken for a repeat", async () => {
  const { start } = setup();
  const first = await start(NEW);
  const army = Object.values(first.getState().armies).find((a) => a.owner === "west" && a.role === "field");
  await first.submit(first.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_greenwood" }));
  const { id } = await first.save("auto");
  const second = await start({ saveId: id });
  const halt = second.makeOrder("p", "Halt", { armyId: army.id });
  assert.equal(halt.orderId, "local_2");
  const r = await second.submit(halt);
  assert.ok(r.ok, r.reason);
});

test("the screen gets a save's head and never the game in it", async () => {
  const { start, seen, saves } = setup();
  const host = await start(NEW);
  await host.save("auto");
  const { a } = seen.find((x) => x.m.call === "save");
  assert.deepEqual(Object.keys(a.value).sort(), ["color", "difficulty", "gameId", "id", "kind", "mapId", "over", "pace", "realmId", "realmName", "savedAt", "scenarioId", "time", "years"]);
  assert.ok(!("seed" in seen.find((x) => x.m.call === "start").a.value), "nor the seed");
  assert.equal((await saves.read(a.value.id)).game.state.gameSeed, 7);
});

test("one autosave per match, written over; the oldest matches make room; saves by hand stay", async () => {
  const { saves, storage } = setup();
  const about = (gameId, kind = "auto") => ({ gameId, kind, realmName: gameId });
  await saves.write(about("g0", "manual"), {});
  await saves.write(about("g0"), {});
  await saves.write(about("g0"), {});
  assert.equal((await saves.list()).length, 2);
  for (let i = 1; i <= AUTOSAVES_KEPT; i++) await saves.write(about(`g${i}`), {});
  const list = await saves.list();
  assert.deepEqual(list.map((h) => h.gameId), [...Array(AUTOSAVES_KEPT).keys()].map((i) => `g${AUTOSAVES_KEPT - i}`).concat("g0"));
  assert.equal(list.at(-1).kind, "manual");
  await saves.remove(list[0].id);
  assert.equal((await saves.list()).length, AUTOSAVES_KEPT);
  assert.equal(storage.kept.size, AUTOSAVES_KEPT + 1, "nothing left behind");
  await assert.rejects(saves.read("save_gone"), /no longer exists/);
});

test("a match open twice: the tab left behind never writes over the newer autosave (D-318)", async () => {
  const storage = fakeStorage();
  let time = 0;
  const tab = () => createSaves({ store: async () => localStore(storage), now: () => (time += 1) });
  const about = (o) => ({ kind: "auto", gameId: "g", ...o });
  const [a, b] = [tab(), tab()];
  await a.follow("g");
  await a.write(about({ time: 1 }), {});
  await b.follow("g"); // it goes on with that autosave
  await a.write(about({ time: 9 }), {});
  await assert.rejects(b.write(about({ time: 2 }), {}), /another tab/);
  assert.equal((await a.list())[0].time, 9);
  await b.write(about({ time: 2, kind: "manual" }), {});
  await a.write(about({ time: 10 }), {});
  const c = tab();
  await c.follow("g"); // an older save of the match, loaded later on purpose, may take its place
  await c.write(about({ time: 3 }), {});
  await c.remove("auto_g");
  await c.write(about({ time: 4 }), {});
});

test("a full or forbidden browser store is told to the player, and the game goes on", async () => {
  const { start, storage, run } = setup();
  const host = await start(NEW);
  storage.setItem = () => { throw new Error("the store is full"); };
  await assert.rejects(host.save("auto"), /the store is full/);
  assert.ok((await run(host, 1)).time > 0);
  await assert.rejects(createSaves().list(), /doesn't let the game keep anything/); // Node has no store at all
});

test("a save from another map, a changed map or a newer game is refused, with the reason", async () => {
  const { start, saves } = setup();
  const host = await start(NEW);
  const { game } = await saves.read((await host.save("auto")).id);
  const s = game.state;
  assert.doesNotThrow(() => checkFits(s, world));
  assert.doesNotThrow(() => checkFits({ ...s, realms: { ...s.realms, minor_rebels: {} } }, world), "a revolt changes no map");
  assert.throws(() => checkFits({ ...s, realms: { ...s.realms, atlantis: {} } }, world), /map has changed/);
  assert.throws(() => checkFits({ schemaVersion: s.schemaVersion, mapId: s.mapId }, world), /damaged/);
  assert.throws(() => checkFits({ ...s, mapId: "moon" }, world), /another map/);
  const { prov_greenwood: _gone, ...fewer } = s.provinces;
  assert.throws(() => checkFits({ ...s, provinces: fewer }, world), /map has changed/);
  const { id } = await saves.write({ kind: "manual", gameId: "x" }, { ...game, state: { ...s, schemaVersion: SCHEMA_VERSION + 1 } });
  await assert.rejects(start({ saveId: id }), /newer than this game/);
});

// Real saves, one per schema version since saving exists. Never regenerate one: they are what
// players have. After a schema change add a new file (see the note in D-164).
for (const f of readdirSync("tests/fixtures/saves")) {
  test(`an old save still plays: ${f}`, async () => {
    const { start, run, saves } = setup();
    const { head, game } = JSON.parse(readFileSync(`tests/fixtures/saves/${f}`, "utf8"));
    assert.equal(game.state.schemaVersion, Number(/^v(\d+)/.exec(f)[1]));
    const { id } = await saves.write(head, game);
    const host = await start({ saveId: id });
    assert.equal(host.getState().time, head.time);
    host.resume();
    await settle();
    assert.ok((await run(host, 2)).time > head.time + days(1));
  });
}

test("there is a real save of this schema version", () => {
  assert.ok(readdirSync("tests/fixtures/saves").includes(`v${SCHEMA_VERSION}.json`));
});

test("a new save that doesn't fit whole leaves nothing behind; an older one stays", async () => {
  const storage = fakeStorage();
  const store = localStore(storage);
  await store.put({ id: "old" }, { n: 1 });
  const { setItem } = storage;
  storage.setItem = (k, v) => { if (k.endsWith("heads")) throw new Error("full"); setItem(k, v); };
  await assert.rejects(store.put({ id: "new" }, { n: 2 }), /full/);
  assert.equal(storage.kept.size, 2);
  assert.deepEqual((await store.heads()).map((h) => h.id), ["old"]);
  assert.deepEqual((await store.get("old")).game, { n: 1 });
});
