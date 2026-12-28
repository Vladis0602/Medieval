// Levies on screen (M6, D-114): the Recruit tab's levies, the army bar's Disband card and the orders
// their buttons give. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { recruitInfo, recruitSectionHtml } from "../../ui/panels/recruit.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { tipHtml } from "../../ui/panels/tips.js";
import { outlinerInfo } from "../../ui/panels/outliner.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { createOrders, orderFor } from "../../ui/orders.js";
import { createSelection } from "../../ui/selection.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const raised = () => engine.applyOrder(fresh(), order("player_1", "RaiseLevies", { provinceId: W, units: { levy_spearmen: 2 } }), 0).state;

test("the Recruit tab offers the ready levies and says why bowmen can't be raised", () => {
  const html = recruitSectionHtml(recruitInfo(W, ctx(fresh())));
  assert.match(html, /4 of 4 ready/);
  assert.match(html, /data-raise="levy_spearmen" data-count="4" aria-label/);
  assert.match(recruitSectionHtml(recruitInfo(W, ctx(fresh())), "", { picked: "levy_bowmen" }), /data-raise="levy_bowmen" data-count="1" disabled/);
  assert.match(html, /Needs Archery Range 1/);
  assert.match(html, /Whole realm \(\d+ companies ready\)/);
  assert.match(recruitSectionHtml(recruitInfo(W, ctx(fresh())), "", { folds: { "realm-levies": true } }), /data-raise-realm="levy_spearmen"/);
});

test("the tab says what raising costs, before and after; tooltips show it too", () => {
  const before = recruitSectionHtml(recruitInfo(W, ctx(fresh())), "", { folds: { "realm-levies": true } });
  assert.match(before, /The first one costs this province .*\/h.* and 10 morale\. More cost only grain/);
  assert.match(before, /The provinces also lose .*\/h.* and morale/);
  const s = raised();
  assert.match(recruitSectionHtml(recruitInfo(W, ctx(s))), /Levies raised: this province loses/);
  assert.match(tipHtml(`output:${W}:gold`, ctx(s)), /Levies raised<\/dt><dd>−40%/);
  assert.doesNotMatch(tipHtml(`output:${W}:timber`, ctx(s)), /Levies raised/);
  assert.match(tipHtml(`morale:${W}`, ctx(s)), /Levies raised<\/dt><dd>−10/);
});

test("mustering companies show in the tab and in the outliner", () => {
  const s = raised();
  assert.match(recruitSectionHtml(recruitInfo(W, ctx(s))), /2 Levy Spearmen<\/strong><br><span class="muted">Mustering · 2 h left/);
  assert.equal(outlinerInfo(ctx(s)).work[0].name, "Levies mustering");
  const done = engine.advanceTo(s, hours(2)).events.findLast((e) => e.type === "LeviesMustered");
  assert.match(noticeFor(done, { world, rules, realmId: "west" }).text, /^2 companies joined/);
});

test("Disband asks first: who goes home, and where", () => {
  const s = engine.advanceTo(raised(), hours(2));
  const html = armyBarHtml(armyInfo("army_1", null, ctx(s)), { mode: "disband" });
  assert.match(html, /5 Levy Spearmen/);
  assert.match(html, /Lost, because the pool is full: (3\.\d|4) in Westmarch/); // the starting levies never came from the pool
  assert.match(html, /Back to Westmarch \(2/);
  assert.match(html, /Professionals stay/);
  assert.match(html, /data-disband-go/);
  s.armies.army_1.units = { knights: 1 };
  assert.equal(armyInfo("army_1", null, ctx(s)).blocked.disband, "This army has no levies");
});

test("buttons give the orders; Raise all sends one order per province", async () => {
  assert.deepEqual(orderFor("RaiseLevies", "levy_spearmen:3", { province: W, army: null }).payload, { provinceId: W, units: { levy_spearmen: 3 } });
  assert.deepEqual(orderFor("Disband", "", { province: null, army: "army_1" }), { type: "Disband", payload: { armyId: "army_1" }, section: "army" });
  let state = fresh();
  const host = {
    getState: () => state, makeOrder: (p, type, payload) => order(p, type, payload),
    submit: (o) => { const r = engine.applyOrder(state, o, state.time); state = r.state; return r; },
  };
  const orders = createOrders({ host, playerId: "player_1", selection: createSelection(), onDone: () => {} });
  await orders.raiseRealm("levy_spearmen");
  assert.ok(state.provinces[W].muster.length === 1 && state.provinces[G].muster.length === 1);
  assert.equal(orders.notice("recruit"), "");
});
