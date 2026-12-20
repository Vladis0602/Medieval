// advanceTo: economy ticks, scheduled events in order, append-only log, purity, state shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, minutes, hours, days, SCHEMA_VERSION } from "../../engine/index.js";
import { rules, testEngine, testSetup, order } from "../helpers.js";

const engine = testEngine();
const start = () => engine.createState(testSetup);

test("state v1 is plain JSON with a schemaVersion and string-keyed collections", () => {
  const s = start();
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.equal(s.mapId, "test");
  assert.equal(s.scenarioId, "test");
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, "survives a JSON round trip");
  for (const key of ["players", "realms", "provinces", "armies", "characters"]) {
    assert.equal(Object.getPrototypeOf(s[key]), Object.prototype, `${key} is a plain object keyed by id`);
  }
  assert.deepEqual(Object.keys(s.players), ["player_1", "bot_1"]);
  assert.equal(s.players.bot_1.kind, "bot");
  assert.deepEqual(s.events.map((e) => e.type), ["GameStarted"]);
  assert.equal(JSON.stringify(s.events).includes(String(s.gameSeed)), false, "the seed is not in the log");
});

test("createState refuses bad setups", () => {
  assert.throws(() => engine.createState({ ...testSetup, gameSeed: 1.5 }));
  assert.throws(() => engine.createState({ ...testSetup, mapId: "" }));
  assert.throws(() => engine.createState({ ...testSetup, players: [{ id: "p", realmId: "nowhere" }] }));
  assert.throws(() => engine.createState({ ...testSetup, realms: [{ id: "a" }, { id: "a" }] }));
});

test("economy ticks every 10 game minutes (from time.json)", () => {
  assert.equal(rules.time.economyTickMs, minutes(10));
  const s = createEngine(rules).createState(testSetup);
  const engineNoSystems = createEngine(rules);
  assert.equal(engineNoSystems.advanceTo(s, minutes(10) - 1).tick, 0);
  assert.equal(engineNoSystems.advanceTo(s, minutes(10)).tick, 1);
  assert.equal(engineNoSystems.advanceTo(s, hours(1)).tick, 6);
  const week = engineNoSystems.advanceTo(s, days(7));
  assert.equal(week.tick, 7 * 144);
  assert.equal(week.nextTickAt, days(7) + minutes(10));
  assert.equal(week.time, days(7));
});

test("tick systems run once per tick", () => {
  const s = engine.advanceTo(start(), hours(1));
  // +1 per tick plus a seeded 10% bonus: at least 6 gold after 6 ticks.
  assert.ok(s.realms.realm_a.gold >= 6 && s.realms.realm_a.gold <= 12);
});

test("advanceTo never changes its input", () => {
  const s = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 100 }), 0).state;
  const withRoll = engine.applyOrder(s, order("player_1", "TestRoll", { delayMinutes: 25, repeat: 3, cost: 10 }), 0).state;
  const snapshot = structuredClone(withRoll);
  engine.advanceTo(withRoll, days(1));
  assert.deepEqual(withRoll, snapshot);
});

test("advanceTo refuses to go back in time or take bad times", () => {
  const s = engine.advanceTo(start(), hours(2));
  assert.throws(() => engine.advanceTo(s, hours(1)), RangeError);
  assert.throws(() => engine.advanceTo(s, NaN), RangeError);
  assert.throws(() => engine.advanceTo(s, hours(3) + 0.5), RangeError);
  assert.equal(engine.advanceTo(s, s.time), s, "no-op returns the same object");
});

test("states from another schema version must be migrated first", () => {
  assert.throws(() => engine.advanceTo({ ...start(), schemaVersion: 0 }, 1), /migrate/);
});

test("scheduled events fire at their time, in order, before a tick at the same time", () => {
  let s = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 100 }), 0).state;
  // Fires at 10, 20 and 30 minutes: the same moments as ticks 1–3.
  s = engine.applyOrder(s, order("player_1", "TestRoll", { delayMinutes: 10, repeat: 2, cost: 0 }), 0).state;
  assert.equal(s.scheduled.length, 1);
  const before = engine.advanceTo(s, minutes(10) - 1);
  assert.equal(before.events.filter((e) => e.type === "TestRolled").length, 0);
  const after = engine.advanceTo(s, minutes(30));
  const rolls = after.events.filter((e) => e.type === "TestRolled");
  assert.deepEqual(rolls.map((e) => e.time), [minutes(10), minutes(20), minutes(30)]);
  assert.equal(after.scheduled.length, 0);
  // The first roll happened before tick 1 added its gold: 100 + roll.
  assert.equal(rolls[0].payload.gold, 100 + rolls[0].payload.roll);
});

test("equal times resolve in creation order", () => {
  let s = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 100 }), 0).state;
  s = engine.applyOrder(s, order("bot_1", "TestGrant", { amount: 100 }), 0).state;
  s = engine.applyOrder(s, order("bot_1", "TestRoll", { delayMinutes: 5, cost: 0 }), 0).state;
  s = engine.applyOrder(s, order("player_1", "TestRoll", { delayMinutes: 5, cost: 0 }), 0).state;
  const rolled = engine.advanceTo(s, minutes(5)).events.filter((e) => e.type === "TestRolled");
  assert.deepEqual(rolled.map((e) => e.payload.realmId), ["realm_b", "realm_a"]);
});

test("an event scheduled for now resolves inside the same applyOrder call", () => {
  let s = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 10 }), 0).state;
  s = engine.applyOrder(s, order("player_1", "TestRoll", { delayMinutes: 0, cost: 0 }), 0).state;
  assert.equal(s.scheduled.length, 0);
  assert.equal(s.events.at(-1).type, "TestRolled");
});

test("the event log is append-only and its entries are frozen", () => {
  let s = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 100 }), 0).state;
  s = engine.applyOrder(s, order("player_1", "TestRoll", { delayMinutes: 7, repeat: 20, cost: 0 }), 0).state;
  let prev = s;
  for (let t = hours(1); t <= hours(4); t += hours(1)) {
    const next = engine.advanceTo(prev, t);
    assert.deepEqual(next.events.slice(0, prev.events.length), prev.events, "old entries unchanged");
    assert.ok(next.events.length >= prev.events.length);
    prev = next;
  }
  const ids = prev.events.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, "event ids are unique");
  const last = prev.events.at(-1);
  assert.ok(Object.isFrozen(last) && Object.isFrozen(last.payload));
  assert.ok(prev.events.every((e, i) => i === 0 || e.time >= prev.events[i - 1].time), "log is in time order");
});

test("a handler that keeps scheduling at the same time is stopped", () => {
  const looping = createEngine(rules, {
    orders: { Loop: { schema: {}, apply: (d, o, ctx) => ctx.schedule(ctx.time, "Again") } },
    scheduled: { Again: (d, item, ctx) => ctx.schedule(ctx.time, "Again") },
  });
  const s = looping.createState(testSetup);
  assert.throws(() => looping.applyOrder(s, order("player_1", "Loop"), 0), /stuck/);
});

test("handlers can only schedule known types and never in the past", () => {
  const bad = createEngine(rules, {
    orders: {
      Unknown: { schema: {}, apply: (d, o, ctx) => ctx.schedule(ctx.time + 1, "Nope") },
      Past: { schema: {}, apply: (d, o, ctx) => ctx.schedule(ctx.time - 1, "Ok") },
    },
    scheduled: { Ok: () => {} },
  });
  const s = bad.advanceTo(bad.createState(testSetup), 1000);
  assert.throws(() => bad.applyOrder(s, order("player_1", "Unknown"), 1000), /no handler/);
  assert.throws(() => bad.applyOrder(s, order("player_1", "Past"), 1000), RangeError);
});
