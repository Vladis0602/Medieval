// Buttons into orders, and the reason a refused order leaves behind (split from main.js, M5.5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrders, orderFor } from "../../ui/orders.js";
import { createSelection } from "../../ui/selection.js";
import { roadKey } from "../../ui/map/roads.js";

const sel = { province: "prov_a", army: "army_1" };

test("each button becomes the order the engine expects", () => {
  const p = (type, value) => orderFor(type, value, sel).payload;
  assert.deepEqual(p("Build", "farmland"), { provinceId: "prov_a", building: "farmland" });
  assert.deepEqual(p("Demolish", "farmland"), { provinceId: "prov_a", building: "farmland" });
  assert.deepEqual(p("CancelConstruction", "job_1"), { provinceId: "prov_a", jobId: "job_1" });
  assert.deepEqual(p("Recruit", "knights"), { provinceId: "prov_a", unit: "knights" });
  assert.deepEqual(p("CancelRecruitment", "rec_1"), { provinceId: "prov_a", jobId: "rec_1" });
  assert.deepEqual(p("CaptureChoice", "raze"), { provinceId: "prov_a", option: "raze" });
  for (const t of ["Halt", "Pillage", "StopPillage", "ClearStandingOrder"]) assert.deepEqual(p(t, ""), { armyId: "army_1" });
  assert.deepEqual(p("SetStandingOrder", "prov_b"), { armyId: "army_1", kind: "RetreatIfStronger", provinceId: "prov_b" });
  assert.deepEqual(p("Merge", "army_2"), { armyId: "army_2", intoArmyId: "army_1" }, "the other army joins the selected one");
  assert.deepEqual(orderFor("Split", "", { ...sel, split: { knights: 2 } }).payload, { armyId: "army_1", units: { knights: 2 } });
  assert.equal(p("Move", "prov_b").armyId, "army_1");
  assert.ok(JSON.stringify(p("Move", "prov_b")).includes("prov_b"));
  const road = { a: "prov_a", b: "prov_b", f: 0.5 };
  assert.ok(JSON.stringify(p("Move", `road:${roadKey(road)}`)).includes('"prov_a"'));
});

function setup(ok) {
  const sent = [];
  const host = {
    getState: () => ({ armies: { army_1: { move: {} }, army_2: { move: null } } }),
    makeOrder: (playerId, type, payload) => ({ playerId, type, payload }),
    submit: (o) => { sent.push(o); return ok ? { ok, state: { events: [{ type: "ArmySplit", payload: { newArmyId: "army_9" } }] } } : { ok, reason: "No" }; },
  };
  const selection = Object.assign(createSelection(), sel);
  let refreshed = 0;
  const made = [];
  return { sent, selection, made, orders: createOrders({ host, playerId: "p", selection, onDone: () => { refreshed += 1; }, onNewArmy: (id) => made.push(id) }), count: () => refreshed };
}

test("a refused order's reason shows in its own section until the next order", async () => {
  const { orders, count } = setup(false);
  await orders.button("Recruit", "knights");
  assert.equal(orders.notice("recruit"), "No");
  assert.equal(orders.notice("build"), "");
  orders.clearNotice("army");
  assert.equal(orders.notice("recruit"), "No");
  orders.clearNotice();
  assert.equal(orders.notice("recruit"), "");
  assert.equal(count(), 1);
});

test("marching redirects a moving army; the target aimed at is dropped only when accepted", async () => {
  const good = setup(true);
  good.selection.aimAt({ province: "prov_b" });
  await good.orders.march({ province: "prov_b" });
  assert.equal(good.sent[0].type, "Redirect");
  assert.equal(good.selection.mode, null);
  assert.equal(good.selection.target, null);
  assert.match(good.orders.done(), /on its way/);
  good.selection.pickArmy("army_2");
  await good.orders.march({ province: "prov_b" });
  assert.equal(good.sent[1].type, "Move");
  good.orders.clearNotice(); // stops the timer
  const bad = setup(false);
  bad.selection.aimAt({ province: "prov_b" });
  await bad.orders.march({ province: "prov_b" });
  assert.deepEqual(bad.selection.target, { province: "prov_b" });
  assert.equal(bad.orders.done(), "");
});

test("splitting reports the new army; a reason can be said without an order", async () => {
  const { orders, made, selection, sent } = setup(true);
  selection.setMode("split");
  selection.splitBy("knights", 1, 2);
  await orders.button("Split", "");
  assert.deepEqual(made, ["army_9"]);
  assert.deepEqual(sent[0].payload.units, { knights: 1 });
  assert.deepEqual(selection.split, {});
  orders.refuse("army", "It isn't marching.");
  assert.equal(orders.notice("army"), "It isn't marching.");
  assert.equal(sent.length, 1);
});

test("selection: aiming keeps the retreat mode, picking companies stays within bounds", () => {
  const s = createSelection();
  s.pickArmy("army_1");
  assert.equal(s.isAiming(), false);
  s.setMode("retreat");
  s.aimAt({ province: "prov_b" });
  assert.equal(s.mode, "retreat");
  s.setMode(null);
  s.aimAt({ province: "prov_b" }, { a: "prov_a", b: "prov_b", f: 0.4 });
  assert.equal(s.mode, "move");
  s.setMode("split");
  assert.equal(s.near, null);
  s.splitBy("knights", 5, 3);
  assert.deepEqual(s.split, { knights: 3 });
  s.splitBy("knights", -9, 3);
  assert.deepEqual(s.split, {});
});

test("an order the engine took is told once (the knock, D-344), a refused one isn't", async () => {
  for (const [ok, times] of [[true, 1], [false, 0]]) {
    let given = 0;
    const host = { getState: () => ({ armies: {} }), makeOrder: (p, type, payload) => ({ type, payload }), submit: () => (ok ? { ok, state: { events: [] } } : { ok, reason: "No" }) };
    const orders = createOrders({ host, world: {}, playerId: "p", selection: Object.assign(createSelection(), sel), onDone: () => {}, onGiven: () => { given += 1; } });
    await orders.button("Build", "farmland");
    assert.equal(given, times);
  }
});
