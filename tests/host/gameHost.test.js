// The game behind a line of messages, as in the Web Worker (M11, D-157).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine, days } from "../../engine/index.js";
import { applyDelta, createDelta } from "../../host/delta.js";
import { openGame, pageLine } from "../../host/gameHost.js";
import { loadWorld } from "../../host/loadGame.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { createSession } from "../../host/session.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const load = (mapId, scenarioId) => loadWorld(mapId, scenarioId, { root: FIXTURE_MAPS, rules });
const { world } = await load("tiny", "duel");
const engine = createEngine(rules, { world });
const START = { gameSeed: 7, realmId: "west", playerId: "p" };
const settle = () => new Promise((r) => setImmediate(r));

/** A line that copies everything like a worker does, and counts what it carries. */
function copyingLine(session, seen = []) {
  const line = pageLine(async (m) => { const a = structuredClone(await session(structuredClone(m))); seen.push({ m, a }); return a; });
  line.where = "worker";
  return line;
}
async function open(o = {}, clock = { ms: 0 }) {
  const seen = [];
  const host = await openGame({ mapId: "tiny", scenarioId: "duel", lines: [() => copyingLine(createSession({ load, now: () => clock.ms }), seen)] }).start({ ...START, ...o });
  return { host, clock, seen };
}
/** The same game without a line. */
function direct(clock, debug = false) {
  return createPlayerHost({ engine, state: engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), playerId: "p", debug, now: () => clock.ms });
}
const frame = async (host) => { host.update(); await settle(); return host.getState(); };

test("a delta carries only the parts that changed, and rebuilds the same object", () => {
  const delta = createDelta();
  const first = { time: 1, a: { x: 1 }, b: [1, 2] };
  let got = applyDelta(null, delta(first));
  assert.deepEqual(got, first);
  const d = delta({ time: 2, a: { x: 1 }, b: [1, 2] });
  assert.deepEqual(d, { parts: { time: 2 }, gone: [] });
  const next = applyDelta(got, d);
  assert.equal(next.a, got.a, "unchanged parts stay the same objects");
  assert.equal(applyDelta(next, delta({ time: 2, a: { x: 1 }, b: [1, 2] })), next, "nothing new: the same object");
  got = applyDelta(next, delta({ time: 2, b: [1] }));
  assert.deepEqual(got, { time: 2, b: [1] });
});

test("over the line the player sees exactly what the game shows him, for days", async () => {
  const { host, clock, seen } = await open();
  const plain = direct(clock);
  assert.deepEqual(host.getState(), structuredClone(plain.getState()));
  for (let i = 0; i < 60; i++) {
    clock.ms += days(0.1) / host.getSpeed();
    assert.deepEqual(await frame(host), structuredClone(plain.update()));
  }
  const small = seen.filter((x) => x.m.call === "frame" && Object.keys(x.a.view.parts).length < 8).length;
  assert.ok(small > 30, "most answers are small");
  assert.ok(host.getState().gameSeed === null && !("fullState" in host) && !("setFullMap" in host));
  for (const { a } of seen) assert.ok(!("full" in a) && !("mind" in a));
});

test("one question at a time: a slow game never holds up the screen", async () => {
  const answers = [];
  const session = createSession({ load, now: () => 0 });
  let hold = false;
  const line = pageLine((m) => (hold ? new Promise((r) => answers.push(() => r(session(m)))) : session(m)));
  const host = await openGame({ mapId: "tiny", scenarioId: "duel", lines: [() => line] }).start(START);
  hold = true;
  const before = host.getState();
  for (let i = 0; i < 5; i++) assert.equal(host.update(), before);
  assert.equal(answers.length, 1);
  answers[0]();
  await settle();
  host.update();
  assert.equal(answers.length, 2);
});

test("an order's answer comes with its outcome already on screen", async () => {
  const { host } = await open();
  const army = Object.values(host.getState().armies).find((a) => a.owner === "west" && a.role === "field");
  const bad = await host.submit(host.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_nowhere" }));
  assert.ok(!bad.ok && bad.reason && bad.code);
  const good = await host.submit(host.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_greenwood" }));
  assert.ok(good.ok, good.reason);
  assert.equal(good.state, host.getState());
  assert.ok(good.state.armies[army.id].move);
  const two = await Promise.all([1, 2].map(() => host.submit(host.makeOrder("p", "Halt", { armyId: army.id }))));
  assert.ok(two.every((r) => typeof r.ok === "boolean"), "orders given together each get their own answer");
});

test("pause and speed are known at once and hold the clock", async () => {
  const { host, clock, seen } = await open();
  host.pause();
  assert.ok(host.isPaused());
  await settle();
  const { time } = host.getState();
  const asked = seen.length;
  clock.ms += 60_000;
  assert.equal((await frame(host)).time, time);
  assert.equal(seen.length, asked, "nothing is asked while paused");
  host.setSpeed(rules.time.gameSpeeds.debugMax);
  assert.equal(host.getSpeed(), rules.time.gameSpeeds.debugMax);
  host.resume();
  await settle();
  clock.ms += 1000;
  assert.equal((await frame(host)).time, time + 1000 * rules.time.gameSpeeds.debugMax);
});

test("debug: the real state, a bot's mind and the full map come when asked for, also while paused", async () => {
  const { host, clock } = await open({ debug: true });
  const plain = direct(clock, true);
  assert.deepEqual(host.fullState(), structuredClone(plain.fullState()));
  host.pause();
  await settle();
  assert.equal(host.botMind("east"), null);
  const before = host.getState();
  await frame(host);
  assert.deepEqual(host.botMind("east"), structuredClone(plain.botMind("east")));
  assert.notEqual(host.getState(), before, "the screen is told to look again");
  const after = await frame(host);
  assert.equal(await frame(host), after, "and left alone when there is no news");
  await host.setFullMap(true);
  assert.ok(host.isFullMap());
  assert.deepEqual(host.getState(), host.fullState());
  assert.ok(!("sight" in host.getState()));
  await host.setFullMap(false);
  assert.equal(host.getState().viewer, "west");
});

test("where no worker is allowed the game runs in the page; a broken game says so", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const page = () => pageLine(createSession({ load, now: () => 0 }));
  const dead = () => { const l = { where: "worker", send() { setImmediate(() => l.onBreak(new Error("blocked"))); }, onAnswer() {}, onBreak() {}, close() {} }; return l; };
  for (const first of [() => { throw new Error("no Worker"); }, dead]) {
    const host = await openGame({ mapId: "tiny", scenarioId: "duel", lines: [first, page] }).start(START);
    assert.equal(host.where, "page");
    assert.equal(host.getState().viewer, "west");
  }
  assert.equal(warn.mock.callCount(), 2);
  await assert.rejects(openGame({ mapId: "tiny", scenarioId: "nope", lines: [page, page] }).start(START));
  let line;
  const host = await openGame({ mapId: "tiny", scenarioId: "duel", lines: [() => (line = page())] }).start(START);
  line.onBreak(new Error("it crashed"));
  assert.throws(() => host.update(), /it crashed/);
  await assert.rejects(host.save("manual"), /it crashed/, "nobody waits for an answer that will never come");
});

test("the page loads neither the bots nor the real game", () => {
  for (const f of ["host/gameHost.js", "host/delta.js"]) assert.doesNotMatch(readFileSync(f, "utf8"), /^import .*(session|playerHost|localHost|bots)/m, f);
});

test("a game starts with the chosen difficulty and speed (D-163)", async () => {
  const { host } = await open({ difficulty: "easy", speed: rules.time.gameSpeeds.singleplayerFast });
  assert.equal(host.getState().players.p.difficulty, "easy");
  assert.equal(host.getSpeed(), rules.time.gameSpeeds.singleplayerFast);
});
