// Selecting several armies and ordering them together (D-170). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { extend, inside, lassoShape } from "../../ui/map/lasso.js";
import { groupBarHtml, groupBlocked, groupInfo, groupMarch, groupOrders, groupTooltipHtml, mergePlan } from "../../ui/panels/armyGroup.js";
import { createOrders } from "../../ui/orders.js";
import { createSelection } from "../../ui/selection.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood";
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
/** Three own armies: two in Westmarch (army_1 with its commander), one in Greenwood. */
function three() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  s.armies.army_1.location = WM;
  s.armies.army_8 = { ...structuredClone(s.armies.army_1), id: "army_8", commanderId: null, units: { knights: 9 } };
  s.armies.army_9 = { ...structuredClone(s.armies.army_8), id: "army_9", location: GW };
  return s;
}
const IDS = ["army_1", "army_8", "army_9"];

test("a loop selects what is inside it, a straight pull the rectangle between its ends", () => {
  const loop = lassoShape([[0, 0], [100, 0], [100, 100], [0, 100]]);
  assert.equal(inside(loop, [50, 50]), true);
  assert.equal(inside(loop, [150, 50]), false);
  const bay = lassoShape([[0, 0], [100, 0], [100, 100], [60, 100], [60, 30], [0, 30]]);
  assert.equal(inside(bay, [30, 60]), false, "left out by the loop, though within its bounds");
  const box = lassoShape([[0, 0], [30, 32], [100, 100]]);
  assert.equal(inside(box, [90, 10]), true);
  assert.equal(inside(lassoShape([[5, 5]]), [5, 5]), false);
});

test("a stroke keeps no points that hardly move", () => {
  assert.equal(extend([[0, 0]], [1, 1]).length, 1);
  assert.equal(extend([[0, 0]], [9, 0]).length, 2);
});

test("the selection is one army, or a group of at least two", () => {
  const s = createSelection();
  s.pickArmies(["a", "b"]);
  assert.deepEqual([s.army, s.group, s.armies()], [null, ["a", "b"], ["a", "b"]]);
  s.pickArmies(["a"]);
  assert.deepEqual([s.army, s.group, s.armies()], ["a", [], ["a"]]);
  s.pickArmies([]);
  assert.deepEqual(s.armies(), []);
});

test("merging: only armies in the same place, into the one with a commander", () => {
  const s = three();
  s.armies.army_1.commanderId ??= "char_x";
  assert.deepEqual(mergePlan(IDS, s, engine.rules), [{ into: "army_1", from: ["army_8"] }]);
  s.armies.army_1.commanderId = null;
  assert.equal(mergePlan(IDS, s, engine.rules)[0].into, "army_8", "without one: the largest");
  assert.deepEqual(mergePlan(["army_1", "army_9"], s, engine.rules), []);
  s.armies.army_8.units = { knights: 20 };
  assert.deepEqual(mergePlan(IDS, s, engine.rules), [], "too large together (D-269)");
});

test("a march of the group: arrivals in order, and those already there left out", () => {
  const s = three();
  const m = groupMarch(IDS, { province: GW }, ctx(s));
  assert.deepEqual(m.going.map((a) => a.id).sort(), ["army_1", "army_8"]);
  assert.ok(m.first <= m.last && m.first > 0);
  assert.match(groupTooltipHtml(m), /Right-click: 2 armies to Greenwood/);
  assert.equal(groupMarch(["army_9"], { province: GW }, ctx(s)), null);
});

test("an army that can't go says why, and doesn't stop the others", () => {
  const s = three();
  s.relations = {}; // at peace with every realm: its land is closed
  const m = groupMarch(IDS, { province: "prov_ironhold" }, ctx(s));
  assert.equal(m.going.length, 0);
  assert.equal(m.refused.length, 3);
  assert.match(groupTooltipHtml(m), /Can't march to Ironhold/);
});

test("the bar: every army, and commands that say why not", () => {
  const g = groupInfo(IDS, null, ctx(three()));
  const html = groupBarHtml(g);
  assert.match(html, /3 armies/);
  for (const id of IDS) assert.match(html, new RegExp(`data-pick-army="${id}"[\\s\\S]*data-drop-army="${id}"`));
  assert.equal(groupBlocked("halt", g), "None of them is marching");
  assert.equal(groupBlocked("merge", g), "");
  assert.equal(groupBlocked("raid", g), "Pick one army for this");
  assert.match(html, /data-command="halt" aria-disabled="true"/);
  const aimed = groupInfo(IDS, { province: GW }, ctx(three()));
  assert.match(groupBarHtml(aimed, { mode: "move" }), /data-group-move>[\s\S]*Move 2 armies/);
  assert.match(groupBarHtml(g, { mode: "move" }), /Click a province or a road/);
});

test("orders to several armies go one by one; a refusal is named and the rest goes on", async () => {
  let state = three(), n = 0;
  const host = {
    getState: () => state,
    makeOrder: (player, type, payload) => ({ ...order(player, type, payload), orderId: `t${n++}` }),
    submit: async (o) => { const r = engine.applyOrder(state, o, 0); state = r.state; return r; },
  };
  const orders = createOrders({ host, playerId: "player_1", selection: createSelection(), onDone() {} });
  await orders.each(IDS.map((armyId) => ({ type: "Move", payload: { armyId, provinceId: GW } })), (k) => `${k} went`);
  assert.equal(orders.done(), "2 went");
  assert.match(orders.notice("army"), /^Army 9: /);
  assert.ok(state.armies.army_1.move && state.armies.army_8.move && !state.armies.army_9.move);
  orders.clearNotice();
});

/** A host that takes orders at once, and keeps them. */
function hostOf(state) {
  const sent = [];
  let n = 0;
  return {
    sent, getState: () => state,
    makeOrder: (player, type, payload) => ({ ...order(player, type, payload), orderId: `g${n++}` }),
    submit: async (o) => { sent.push(o); const r = engine.applyOrder(state, o, state.time); state = r.state; return r; },
  };
}

test("arriving together: the slowest leaves at once, the others get its arrival (D-171)", async () => {
  const s = three();
  delete s.armies.army_2;
  const target = { province: "prov_ironhold" };
  const m = groupMarch(IDS, target, ctx(s), { together: true });
  assert.ok(m.together && m.last - m.first >= 1);
  assert.match(groupTooltipHtml(m), /arrives Day \d+ · \d\d:\d\d, all together[\s\S]*is the slowest. The others wait/);
  const host = hostOf(s);
  const orders = createOrders({ host, playerId: "player_1", selection: createSelection(), onDone() {} });
  await orders.each(groupOrders(m, { provinceId: "prov_ironhold" }, s.time), (k) => `${k} went`, m.together);
  orders.clearNotice();
  assert.equal(host.sent[0].payload.armyId, m.going.at(-1).id);
  const eta = host.getState().events.find((e) => e.type === "ArmyMoveOrdered").payload.etaAt;
  assert.deepEqual(host.sent.map((o) => o.payload.arriveAt), [undefined, eta, eta]);
  const now = host.getState();
  assert.ok(now.armies.army_9.wait, "the one next door waits");
  const g = groupInfo(IDS, null, ctx(now));
  assert.equal(groupBlocked("halt", g), "", "waiting can be called off");
  assert.match(groupBarHtml(g, { together: true }), /Leaves in \d+ h for Ironhold[\s\S]*data-group-together aria-pressed="true"/);
});

test("arriving together: an army on its way already sets the time and gets no order", async () => {
  let s = three();
  delete s.armies.army_2;
  const far = groupMarch(["army_1"], { province: "prov_ironhold" }, ctx(s)).going[0];
  s = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: "prov_ironhold" }), 0).state;
  const both = ["army_1", "army_9"];
  assert.deepEqual(groupMarch(both, { province: "prov_ironhold" }, ctx(s)).going.map((a) => a.id), ["army_9"]);
  const m = groupMarch(both, { province: "prov_ironhold" }, ctx(s), { together: true });
  assert.ok(Math.abs(m.last - far.preview.hours) < 0.01);
  const host = hostOf(s);
  const orders = createOrders({ host, playerId: "player_1", selection: createSelection(), onDone() {} });
  await orders.each(groupOrders(m, { provinceId: "prov_ironhold" }, s.time), () => "ok", true);
  orders.clearNotice();
  assert.deepEqual(host.sent.map((o) => o.payload.armyId), ["army_9"]);
  assert.ok(host.getState().armies.army_9.wait);
  assert.equal(groupMarch(["army_1"], { province: "prov_ironhold" }, ctx(s), { together: true }), null);
});
