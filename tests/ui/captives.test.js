// Captives at court (M8, D-131): wording, prices, alerts, presses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { courtHtml, courtInfo } from "../../ui/panels/court.js";
import { pressCourt } from "../../ui/panels/captives.js";
import { alertsInfo } from "../../ui/panels/alerts.js";
import { orderFor } from "../../ui/orders.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
function state(id, by, ransom = null) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  if (id) Object.assign(s.characters[id], { name: "Ulrich <b>", martial: 5, status: "captured", captivity: { realm: by, since: 0, ransom } });
  return s;
}
const ctx = (s) => ({ world, engine, state: s, playerId: "player_1" });
const html = (s, v = {}) => courtHtml(courtInfo(ctx(s)), v);
const waits = (s) => alertsInfo(ctx(s)).some((a) => a.id === "captives");

test("no captives: the court says so, no alert", () => {
  assert.match(html(state()), /None\. Beat an army/);
  assert.equal(waits(state()), false);
});

test("a captive you hold: the usual price, more or less, release, and execution asked twice", () => {
  const s = state("char_5", "west");
  const h = html(s);
  assert.match(h, /Ulrich &lt;b&gt;/);
  assert.match(h, /data-captive="Ransom:char_5:2000"/);
  assert.match(h, /data-captive="price:char_5:2500"/);
  assert.match(h, /data-captive="Release:char_5"/);
  assert.doesNotMatch(h, /data-captive="Execute:/);
  assert.match(html(s, { executing: "char_5" }), /data-captive="Execute:char_5"/);
  assert.match(html(s, { asks: { char_5: 4000 } }), /data-captive="price:char_5:4500"[^>]* disabled/);
  assert.ok(waits(s));
  s.characters.char_5.captivity.ransom = 2000;
  assert.match(html(s), /You ask 2,000 gold/);
  assert.equal(waits(s), false, "decided");
  assert.match(html(state("char_4", "west"), { executing: "char_4" }), /succession crisis/, "a ruler");
});

test("your own lord: pay what is asked, if you can", () => {
  const s = state("char_2", "east");
  assert.match(html(s), /asks no ransom/);
  assert.equal(waits(s), false);
  s.characters.char_2.captivity.ransom = 900;
  assert.match(html(s), /data-captive="Ransom:char_2:900">Pay ransom/);
  assert.ok(waits(s));
  s.realms.west.resources.gold = 10;
  assert.match(html(s), /disabled>Pay ransom[\s\S]*Not enough gold/);
});

test("presses: prices and the question stay in the interface, the rest are orders", () => {
  const selection = { asks: {}, executing: null };
  const sent = [];
  const press = (captive) => pressCourt({ dataset: { captive }, hasAttribute: () => false }, { selection, orders: { button: (t, v) => sent.push(orderFor(t, v, { province: null, army: null })) }, refresh() {} });
  press("price:char_5:2500"); press("execute:char_5");
  assert.deepEqual([selection.asks.char_5, selection.executing, sent.length], [2500, "char_5", 0]);
  press("cancel:char_5");
  assert.equal(selection.executing, null);
  press("Ransom:char_5:2500"); press("Release:char_5"); press("Execute:char_5");
  assert.deepEqual(sent.map((o) => [o.type, o.payload]), [["Ransom", { characterId: "char_5", gold: 2500 }], ["Release", { characterId: "char_5" }], ["Execute", { characterId: "char_5" }]]);
  assert.equal(pressCourt({ dataset: {}, hasAttribute: () => false }, {}), false);
});
