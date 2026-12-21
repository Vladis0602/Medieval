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
    submit: (o) => { sent.push(o); return ok ? { ok } : { ok, reason: "No" }; },
  };
  const selection = Object.assign(createSelection(), sel);
  let refreshed = 0;
  return { sent, selection, orders: createOrders({ host, playerId: "p", selection, onDone: () => { refreshed += 1; } }), count: () => refreshed };
}

test("a refused order's reason shows in its own section until the next order", () => {
  const { orders, count } = setup(false);
  orders.button("Recruit", "knights");
  assert.equal(orders.notice("recruit"), "No");
  assert.equal(orders.notice("build"), "");
  orders.clearNotice("army");
  assert.equal(orders.notice("recruit"), "No");
  orders.clearNotice();
  assert.equal(orders.notice("recruit"), "");
  assert.equal(count(), 1);
});

test("marching redirects a moving army and clears the road aimed at only when accepted", () => {
  const good = setup(true);
  good.selection.roadTarget = { a: "x", b: "y", f: 0.5 };
  good.orders.march({ province: "prov_b" });
  assert.equal(good.sent[0].type, "Redirect");
  assert.equal(good.selection.roadTarget, null);
  good.selection.army = "army_2";
  good.orders.march({ province: "prov_b" });
  assert.equal(good.sent[1].type, "Move");
  const bad = setup(false);
  bad.selection.roadTarget = { a: "x", b: "y", f: 0.5 };
  bad.orders.march({ province: "prov_b" });
  assert.ok(bad.selection.roadTarget);
});
