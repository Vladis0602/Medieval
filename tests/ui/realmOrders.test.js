// The Orders page (M12, D-167): what it lists and says, and the orders of its buttons. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { realmOrdersHtml, realmOrdersInfo, newRealmOrder, changeRealmOrder, realmOrderPayload, pressRealmOrder } from "../../ui/panels/realmOrders.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const start = () => engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] });
const ctx = (state) => ({ world, engine, state, playerId: "p" });
const give = (s, payload, type = "SetRealmOrder") => { const r = engine.applyOrder(s, order("p", type, payload), s.time); assert.ok(r.ok, r.reason); return r.state; };

test("the empty page offers every kind, and a new order can be given as proposed", () => {
  const c = ctx(start());
  const html = realmOrdersHtml(realmOrdersInfo(c));
  for (const k of ["SendLeviesHome", "RaiseLevies", "LimitRecruiting"]) {
    assert.match(html, new RegExp(`data-rule="new:${k}"`));
    give(c.state, realmOrderPayload(newRealmOrder(c, k)));
  }
});

test("orders are listed with Change and Delete; a contradiction is explained and can't be saved", () => {
  const s = give(start(), { kind: "SendLeviesHome", season: "winter" });
  const c = ctx(s);
  assert.match(realmOrdersHtml(realmOrdersInfo(c)), /Winter: send levies home/);
  assert.match(realmOrdersHtml(realmOrdersInfo(c)), /data-rule="edit:rule_1"[\s\S]*data-rule="delete:rule_1"/);
  const d = changeRealmOrder(c, newRealmOrder(c, "RaiseLevies"), "season", "winter");
  assert.match(realmOrdersHtml(realmOrdersInfo(c, d)), /same season[\s\S]*data-rule="save" disabled/);
  assert.match(realmOrdersHtml(realmOrdersInfo(c, changeRealmOrder(c, d, "season", "autumn"))), /harvest/);
});

test("the limit moves by its step and stays in range", () => {
  const c = ctx(start());
  const { min, max, step, start: first } = rules.data.economy.realmOrders.limitPct;
  let d = newRealmOrder(c, "LimitRecruiting");
  assert.equal(changeRealmOrder(c, d, "maxPct", "1").maxPct, first + step);
  for (let i = 0; i < 50; i++) d = changeRealmOrder(c, d, "maxPct", "-1");
  assert.equal(d.maxPct, min);
  assert.equal(changeRealmOrder(c, { ...d, maxPct: max }, "maxPct", "1").maxPct, max);
});

test("presses: add, choose, save, delete", async () => {
  const c = ctx(start());
  const given = [];
  const o = { selection: { rule: null }, ctx: () => c, refresh() {}, orders: { clearNotice() {}, give: (x) => { given.push(x); return Promise.resolve(true); } } };
  pressRealmOrder("new:SendLeviesHome", o);
  pressRealmOrder("season:winter", o);
  pressRealmOrder("save", o);
  await Promise.resolve();
  assert.deepEqual(given[0], { type: "SetRealmOrder", payload: { kind: "SendLeviesHome", season: "winter" }, section: "rules" });
  assert.equal(o.selection.rule, null, "saved: the form closes");
  pressRealmOrder("delete:rule_1", o);
  assert.equal(given[1].type, "ClearRealmOrder");
});

test("the news says what a standing order did, to its own realm only", () => {
  const p = { realm: "west", orderId: "rule_1", kind: "SendLeviesHome", season: "winter", companies: 3, provinces: 1, waiting: 2 };
  const see = (realmId, payload) => noticeFor({ id: "evt_9", type: "RealmOrderCarriedOut", time: 0, payload }, { world, state: start(), realmId, rules });
  assert.match(see("west", p).text, /^3 companies back to 1 province\. 2 armies follow/);
  assert.match(see("west", { ...p, kind: "RaiseLevies", companies: 0, waiting: 0 }).text, /No company was ready/);
  assert.equal(see("east", p), null);
});
