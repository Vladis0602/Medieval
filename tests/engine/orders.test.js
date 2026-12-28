// Order validation framework: every malformed, unknown or illegal order is rejected with a code
// and a reason, and a rejected order changes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../../engine/index.js";
import { checkPayload } from "../../engine/orders/validate.js";
import { rules, testEngine, testSetup, order } from "../helpers.js";

const engine = testEngine();
const start = () => engine.createState(testSetup);

function rejected(result, code) {
  assert.equal(result.ok, false, `expected rejection ${code}`);
  assert.equal(result.code, code);
  assert.equal(typeof result.reason, "string");
  assert.ok(result.reason.length > 0);
}

test("a valid order is applied and gets an engine reference", () => {
  const r = engine.applyOrder(start(), order("player_1", "TestGrant", { amount: 50 }), 0);
  assert.equal(r.ok, true);
  assert.equal(r.ref, "ord_1");
  assert.equal(r.state.realms.realm_a.gold, 50);
});

test("malformed envelopes are rejected as BadOrder", () => {
  const s = start();
  const good = order("player_1", "TestGrant", { amount: 5 });
  const cases = [
    null, 42, "TestGrant", [],
    { ...good, extra: 1 },
    { ...good, orderId: "" },
    { ...good, orderId: "has space" },
    { ...good, orderId: "x".repeat(65) },
    { ...good, playerId: 7 },
    { ...good, issuedAt: -1 },
    { ...good, issuedAt: "now" },
    { ...good, type: "testGrant" },
    { ...good, payload: null },
    { ...good, payload: [1] },
    { ...good, payload: { amount: 5, note: "x".repeat(5000) } },
  ];
  for (const bad of cases) rejected(engine.applyOrder(s, bad, 0), "BadOrder");
  const { payload, ...missing } = good;
  rejected(engine.applyOrder(s, missing, 0), "BadOrder");
});

test("unknown order types are rejected", () => {
  rejected(engine.applyOrder(start(), order("player_1", "SummonDragon"), 0), "UnknownOrderType");
  rejected(engine.applyOrder(start(), order("player_1", "Constructor"), 0), "UnknownOrderType");
  // The plain engine (no fixtures) knows no test orders.
  const plain = createEngine(rules);
  rejected(plain.applyOrder(plain.createState(testSetup), order("player_1", "TestGrant", { amount: 1 }), 0), "UnknownOrderType");
});

test("unknown and eliminated players are rejected", () => {
  rejected(engine.applyOrder(start(), order("player_9", "TestGrant", { amount: 1 }), 0), "UnknownPlayer");
  rejected(engine.applyOrder(start(), order("__proto__", "TestGrant", { amount: 1 }), 0), "UnknownPlayer");
  const s = structuredClone(start());
  s.players.player_1.status = "eliminated";
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: 1 }), 0), "PlayerEliminated");
});

test("an order id can be used once per player", () => {
  const o = order("player_1", "TestGrant", { amount: 5 });
  const first = engine.applyOrder(start(), o, 0);
  assert.equal(first.ok, true);
  rejected(engine.applyOrder(first.state, o, 0), "DuplicateOrder");
  // The same id from another player is a different order.
  assert.equal(engine.applyOrder(first.state, { ...o, playerId: "bot_1" }, 0).ok, true);
});

test("payloads are checked against the order schema", () => {
  const s = start();
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", {}), 0), "BadPayload");
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: 0 }), 0), "BadPayload");
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: 1001 }), 0), "BadPayload");
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: 2.5 }), 0), "BadPayload");
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: "5" }), 0), "BadPayload");
  rejected(engine.applyOrder(s, order("player_1", "TestGrant", { amount: 5, realmId: "realm_b" }), 0), "BadPayload");
});

test("game-rule validation rejects with the handler's own code", () => {
  const r = engine.applyOrder(start(), order("player_1", "TestRoll", { delayMinutes: 5, cost: 10 }), 0);
  rejected(r, "NotEnoughGold");
  assert.match(r.reason, /Needs 10 gold, has 0/);
});

test("a rejected order changes nothing except the time", () => {
  const s = start();
  const snapshot = structuredClone(s);
  const r = engine.applyOrder(s, order("player_1", "TestGrant", { amount: 0 }), 0);
  assert.equal(r.state, s, "same state object when the time did not move");
  assert.deepEqual(s, snapshot);
  const later = engine.applyOrder(s, order("player_1", "TestGrant", { amount: 0 }), 3_600_000);
  assert.deepEqual(later.state, engine.advanceTo(s, 3_600_000));
});

test("orders take effect at the host time and cannot go back in time", () => {
  const s = engine.advanceTo(start(), 1_000_000);
  assert.throws(() => engine.applyOrder(s, order("player_1", "TestGrant", { amount: 1 }), 999_999), RangeError);
  assert.throws(() => engine.applyOrder(s, order("player_1", "TestGrant", { amount: 1 }), 1.5e6 + 0.5), RangeError);
  // issuedAt is the client's claim and does not move the clock.
  const r = engine.applyOrder(s, order("player_1", "TestGrant", { amount: 1 }, 9e12), 1_000_000);
  assert.equal(r.ok, true);
  assert.equal(r.state.time, 1_000_000);
});

test("checkPayload supports every field type", () => {
  const schema = {
    id: { type: "id" },
    name: { type: "string", maxLength: 3 },
    n: { type: "number", min: 0, max: 1 },
    flag: { type: "boolean" },
    stance: { type: "enum", values: ["blockade", "assault"] },
    note: { type: "string", optional: true },
  };
  const ok = { id: "prov_1", name: "abc", n: 0.5, flag: false, stance: "assault" };
  assert.equal(checkPayload(ok, schema), null);
  assert.equal(checkPayload({ ...ok, note: "hi" }, schema), null);
  for (const bad of [
    { ...ok, id: "bad id" }, { ...ok, name: "abcd" }, { ...ok, n: 2 }, { ...ok, n: NaN },
    { ...ok, flag: 1 }, { ...ok, stance: "pray" }, { ...ok, note: 5 },
  ]) {
    assert.equal(checkPayload(bad, schema)?.code, "BadPayload", JSON.stringify(bad));
  }
  assert.throws(() => checkPayload({ x: 1 }, { x: { type: "weird" } }));
});

test("several orders at once give the same as one after the other, refused ones too, and leave the state before alone (D-271)", () => {
  const list = [["TestGrant", { amount: 50 }], ["Nonsense", {}], ["TestRoll", { delayMinutes: 0, repeat: 3, cost: 5 }], ["TestRoll", { delayMinutes: 9, repeat: 1, cost: 9999 }], ["TestGrant", { amount: 7 }]]
    .map(([type, payload], i) => ({ ...order("player_1", type, payload), orderId: `o_${i}` }));
  list.push(list[0]); // sent twice
  const s0 = start(), before = JSON.stringify(s0);
  let one = s0;
  const singly = list.map((o) => { const { state, ...r } = engine.applyOrder(one, o, 60_000); one = state; return r; });
  const { state, results } = engine.applyOrders(s0, list, 60_000);
  assert.deepEqual(results, singly);
  assert.deepEqual(results.map((r) => r.ok), [true, false, true, false, true, false]);
  assert.equal(JSON.stringify(state), JSON.stringify(one));
  assert.equal(JSON.stringify(s0), before);
});
