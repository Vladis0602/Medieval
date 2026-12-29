// The commander in the army bar (M8, D-129). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { orderFor } from "../../ui/orders.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const bar = (s) => armyBarHtml(armyInfo("army_1", null, ctx(s)));
const card = (s) => armyBarHtml(armyInfo("army_1", null, ctx(s), { commander: true }), { mode: "commander" });
const lead = (s, payload) => engine.applyOrder(s, order("player_1", "AssignCommander", payload), 0).state;

test("the bar says who leads, or what it costs to have nobody", () => {
  assert.match(bar(fresh()), /No commander<\/strong> <span class="muted">−10% damage/);
  const html = bar(lead(fresh(), { characterId: "char_2", armyId: "army_1" }));
  assert.match(html, /Led by <\/span><strong>Sir Bertram<\/strong>[\s\S]*data-hint="Martial skill: \+10% damage when leading an army[^"]*"[\s\S]*>7<[\s\S]*Brave[\s\S]*Cavalry Master/);
  assert.match(html, /data-command="commander"[^>]*>Change commander/);
});

test("the card lists every lord, and says why nobody new can be appointed", () => {
  const html = card(lead(fresh(), { characterId: "char_2", armyId: "army_1" }));
  assert.match(html, /data-relieve="char_2"/);
  assert.match(html, /data-lead="char_1" aria-label="Give command to Aldric the Fair"/);
  assert.match(html, /2 of 2/);
  assert.match(html, /a Training Grounds 3 allows one more/);
  assert.match(html, /data-appoint disabled/);
});

test("a lord elsewhere is sent for; the bar counts down his ride", () => {
  const s = fresh();
  s.provinces.prov_greenwood.owner = "west";
  s.armies.army_1.location = "prov_greenwood";
  assert.match(card(s), /In Westmarch · [^<]* ride/);
  assert.match(card(s), /aria-label="Send for Sir Bertram"/);
  assert.match(bar(lead(s, { characterId: "char_2", armyId: "army_1" })), /Sir Bertram takes command in /);
});

test("the buttons' orders, and the news", () => {
  const sel = { province: null, army: "army_1" };
  assert.deepEqual(orderFor("AssignCommander", "char_2", sel).payload, { characterId: "char_2", armyId: "army_1" });
  assert.deepEqual(orderFor("AssignCommander", "char_2:off", sel).payload, { characterId: "char_2" });
  assert.deepEqual(orderFor("AppointCommander", "", sel).payload, {});
  const e = lead(fresh(), { characterId: "char_2", armyId: "army_1" }).events.at(-1);
  assert.equal(noticeFor(e, { world, rules, realmId: "west" }).title, "Sir Bertram takes command");
  assert.equal(noticeFor(e, { world, rules, realmId: "east" }), null);
});
