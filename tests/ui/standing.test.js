// Standing orders on screen (M5, D-102): the "Retreat to" card
// in the army bar, the order with Cancel once set, and the ArmyWithdrew notification. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];
const ctx = (state, playerId = "player_1") => ({ world, engine, state, playerId });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 5, players: PLAYERS }));

const card = (army, target, c) => armyBarHtml(armyInfo(army, target, c), { mode: "retreat" });

test("Retreat to: Set for a province of your own, a reason for enemy land, nothing for someone else's army", () => {
  const s = fresh();
  const html = card("army_1", GW, ctx(s));
  assert.match(html, /Retreat to Greenwood if attacked by a stronger army/);
  assert.match(html, new RegExp(`data-standing="set" data-target="${GW}">`));
  assert.doesNotMatch(html, /Replaces the order/);
  const enemy = card("army_1", IH, ctx(s));
  assert.match(enemy, /data-standing="set"[^>]* disabled/);
  assert.match(enemy, /class="blocked"/);
  assert.match(card("army_1", { road: { a: WM, b: GW, f: 0.5 } }, ctx(s)), /Pick a province, not a road/);
  assert.doesNotMatch(card("army_1", GW, ctx(s, "player_2")), /data-standing/, "someone else's army");
  assert.doesNotMatch(card("army_4", GW, ctx(s)), /data-standing/, "a garrison");
});

test("once set: the bar shows the order, the Orders card has the way back, and another province replaces it", () => {
  const r = engine.applyOrder(fresh(), order("player_1", "SetStandingOrder", { armyId: "army_1", kind: "RetreatIfStronger", provinceId: GW }), 0);
  assert.equal(r.ok, true, r.reason);
  const bar = armyBarHtml(armyInfo("army_1", null, ctx(r.state)));
  assert.match(bar, /Falls back to Greenwood before a stronger army/);
  assert.match(armyBarHtml(armyInfo("army_1", null, ctx(r.state)), { mode: "orders" }), /data-standing="clear"/);
  assert.match(card("army_1", GW, ctx(r.state)), /data-standing="set"[^>]* disabled/, "already set");
  assert.match(card("army_1", WM, ctx(r.state)), /Replaces the order to fall back to Greenwood/);
});

test("ArmyWithdrew: news for both sides, says where it went and if X was out of reach", () => {
  const p = { realm: "west", armyId: "army_1", provinceId: GW, road: null, dest: WM, wanted: WM, enemy: "east", reason: "RetreatIfStronger" };
  const e = { id: "evt_1", type: "ArmyWithdrew", time: 0, payload: p };
  const mine = noticeFor(e, { world, rules, realmId: "west" });
  assert.equal(mine.level, "news");
  assert.equal(mine.pause, false);
  assert.equal(mine.provinceId, WM);
  assert.match(mine.title, /Army 1 withdrew from Greenwood/);
  assert.match(mine.text, /falling back to Westmarch, as ordered/);
  const far = noticeFor({ ...e, payload: { ...p, wanted: GW } }, { world, rules, realmId: "west" });
  assert.match(far.text, /Greenwood couldn't be reached/);
  assert.match(noticeFor(e, { world, rules, realmId: "east" }).text, /fell back from Greenwood before your army/);
  assert.equal(noticeFor(e, { world, rules, realmId: "nobody" }), null);
});
