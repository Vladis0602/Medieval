// What the player sees of his agents (D-306): offers, the Agents page, the orders of its buttons, the news.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { agentOrder, agentsHtml, agentsInfo, missionHtml, missionOffer, watchHtml, watchInfo } from "../../ui/panels/agents.js";
import { ally, FIXTURE_MAPS, order, rules } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario), engine = createEngine(rules, { world });
const start = () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p1", realmId: "west" }, { id: "p2", realmId: "east" }] }));
  s.realms.west.resources.gold = 1000;
  return s;
};
const ctx = (s) => ({ world, engine, state: engine.visibleState(s, "p1"), playerId: "p1" });

test("a foreign province offers a scout with his price and both chances; own land and allies don't", () => {
  const s = start(), pid = s.realms.east.capital;
  const html = missionHtml(missionOffer("scout", pid, ctx(s)));
  assert.match(html, /Send a scout/);
  assert.match(html, /\d+% to succeed · \d+% to be seen/);
  assert.match(html, /counter-spies/i, "it says what can't be known");
  assert.equal(missionOffer("scout", s.realms.west.capital, ctx(s)), null);
  ally(s, "west", "east");
  assert.equal(missionOffer("scout", pid, ctx(s)), null);
  assert.equal(missionHtml(null), "");
});

test("the button's order is taken; then the window and the page say he is on his way", () => {
  const s = start(), pid = s.realms.east.capital;
  const { type, payload } = agentOrder(/data-spy="([^"]+)"/.exec(missionHtml(missionOffer("scout", pid, ctx(s))))[1]);
  const r = engine.applyOrder(s, order("p1", type, payload), s.time);
  assert.ok(r.ok, r.reason);
  assert.match(missionHtml(missionOffer("scout", pid, ctx(r.state))), /on his way/);
  const page = agentsHtml(agentsInfo(ctx(r.state)));
  assert.match(page, /data-spy="RecallAgent:/);
  assert.match(page, /1 at work/);
  const survey = engine.advanceTo(engine.applyOrder(s, order("p1", "SendAgent", { mission: "survey", target: "east" }), s.time).state, hours(12));
  survey.espionage.west.reports.east ??= { realm: "east", at: survey.time, stocks: { gold: 5 }, income: { gold: 3 }, upkeep: { gold: 1 }, trades: [] };
  assert.match(agentsHtml(agentsInfo(ctx(survey))), /No trade contracts/);
});

test("counter-spies are posted and sent away with one button", () => {
  const s = start(), pid = s.realms.west.capital;
  assert.deepEqual(agentOrder(/data-spy="([^"]+)"/.exec(watchHtml(watchInfo(pid, ctx(s))))[1]).payload, { provinceId: pid, on: true });
  const on = engine.applyOrder(s, order("p1", "SetCounterSpies", { provinceId: pid, on: true }), s.time).state;
  assert.match(watchHtml(watchInfo(pid, ctx(on))), /on watch/);
  assert.match(agentsHtml(agentsInfo(ctx(on))), /1 of 3 provinces/);
});
