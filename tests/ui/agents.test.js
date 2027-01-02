// What the player sees of his agents (D-306): offers, the Agents page, the orders of its buttons, the news.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { agentOrder, agentsHtml, agentsInfo, harmHtml, harmOffer, missionHtml, missionOffer, watchHtml, watchInfo } from "../../ui/panels/agents.js";
import { noticeFor } from "../../ui/notifications/rules.js";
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

test("sabotage is offered against an enemy's province only, folded, and arson names the buildings we know of", () => {
  const s = start(), pid = s.realms.east.capital;
  s.relations = {};
  assert.equal(harmOffer(pid, ctx(s)), null);
  assert.equal(harmHtml(null, true), "");
  s.relations = { "east|west": { status: "war", since: 0, attacker: "west" } };
  Object.assign(s.provinces[pid], { buildings: { farmland: 2 }, construction: [] });
  assert.doesNotMatch(harmHtml(harmOffer(pid, ctx(s)), false), /data-spy/);
  const blind = harmHtml(harmOffer(pid, ctx(s)), true);
  assert.match(blind, /SendAgent:unrest:/);
  assert.match(blind, /send a scout first/);
  assert.doesNotMatch(blind, /Farmland/, "it doesn't tell what stands there");
  s.espionage.west = { missions: {}, away: [], reveals: [{ mission: "scout", target: pid, until: hours(48) }], reports: {}, tried: {}, guards: [] };
  const button = /data-spy="(SendAgent:arson:[^"]+)"/.exec(harmHtml(harmOffer(pid, ctx(s)), true))[1];
  const { type, payload } = agentOrder(button);
  assert.deepEqual(payload, { mission: "arson", target: pid, building: "farmland" });
  const r = engine.applyOrder(s, order("p1", type, payload), s.time);
  assert.ok(r.ok, r.reason);
  assert.match(harmHtml(harmOffer(pid, ctx(r.state)), true), /about to set a fire/);
  assert.match(agentsHtml(agentsInfo(ctx(r.state))), /Farmland in /);
});

test("the news of sabotage: the victim reads what is lost, and not who did it", () => {
  const s = start(), pid = s.realms.east.capital;
  const say = (type, payload, realmId) => noticeFor({ id: "e", at: 0, type, payload }, { world, rules, state: s, realmId });
  for (const [mission, facts, words] of [["unrest", { morale: 41 }, /41%/], ["arson", { building: "farmland", level: 1 }, /Farmland/], ["spoil", { food: 1.5 }, /1\.5 days/]]) {
    const theirs = say("Sabotaged", { owner: "east", mission, provinceId: pid, ...facts }, "east");
    assert.match(`${theirs.title} ${theirs.text}`, words);
    const mine = say("MissionEnded", { realm: "west", mission, target: pid, provinceId: pid, worked: true, seen: false, ...facts }, "west");
    assert.match(mine.text, words);
    assert.match(say("MissionEnded", { realm: "west", mission, target: pid, provinceId: pid, worked: false, seen: true }, "west").text, /did no damage.*seen/);
  }
});
