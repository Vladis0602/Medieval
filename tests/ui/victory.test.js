// The victory window and end screen (M10, D-144). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { createLocalHost } from "../../host/localHost.js";
import { victoryHtml, victoryInfo } from "../../ui/panels/victory.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules, ally } from "../helpers.js";

const files = await loadMapFiles("europe", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "player_1", realmId: "france" }] }));
const html = (state, realmId = "france") => victoryHtml(victoryInfo({ world, rules, state, realmId }));

test("during the match: the ways to win with the scenario's numbers, and every realm ranked", () => {
  const h = html(fresh());
  assert.match(h, /Day 1 of 28/);
  assert.match(h, /hold 50% of all victory points \(72 of 144\)/);
  assert.match(h, /hold 60% together \(87\)[\s\S]*at least 10% \(15\)/);
  assert.equal((h.match(/<tr data-key/g) ?? []).length, 9);
  assert.match(h, /class="is-mine"[\s\S]*\(you\)/);
  assert.doesNotMatch(h, /Alliances and lone realms|Play again/);
});

test("the end: who won and why, for the winner and the others, sides and realms ranked", () => {
  const s = fresh();
  ally(s, "france", "venice");
  s.time = days(28);
  s.result = { reason: "yearEnd", allianceId: "alliance_test", winners: ["france", "venice"], at: s.time };
  const h = html(s);
  assert.match(h, /<h2 id="victory-title">Victory<\/h2>/);
  assert.match(h, /The year is over\. [^<]* and [^<]* hold the most victory points/);
  assert.match(h, /Alliances and lone realms/);
  assert.match(h, /data-key="(france\+venice|venice\+france)" class="is-mine is-winner"/);
  assert.match(h, /Play again/);
  assert.match(html(s, "hungary"), /<h2 id="victory-title">Defeat<\/h2>/);
  const e = { id: "evt_9", type: "GameEnded", time: s.time, payload: { reason: "yearEnd", winners: ["france", "venice"] } };
  assert.match(noticeFor(e, { world, rules, realmId: "france" }).title, /won/);
  assert.match(noticeFor(e, { world, rules, realmId: "hungary" }).text, /Won by .*France/);
});

test("the host's clock stops for good when the match is over", () => {
  let now = 0;
  const s = fresh();
  s.time = days(28) - 1000;
  s.tick = 28 * 144 - 1;
  s.nextTickAt = days(28);
  const host = createLocalHost({ engine, state: s, now: () => now });
  now = 1000;
  assert.ok(host.update().result);
  assert.equal(host.isPaused(), true);
  const at = host.gameTime();
  now = 1e6;
  host.resume();
  assert.deepEqual([host.gameTime(), host.update().time, host.isPaused()], [at, at, true]);
});
