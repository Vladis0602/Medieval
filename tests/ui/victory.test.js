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
const fresh = () => structuredClone(engine.createGame({ gameSeed: 1, years: 1, players: [{ id: "player_1", realmId: "france" }] }));
const html = (state, realmId = "france") => victoryHtml(victoryInfo({ world, rules, state, realmId }));

test("during the match: the ways to win with the scenario's numbers, and every realm ranked", () => {
  const h = html(fresh());
  assert.match(h, /Day 1 of 28/);
  assert.match(h, /80 VP<\/strong> alone[\s\S]*50% of all 159 victory points/);
  assert.match(h, /96 VP<\/strong> with allies[\s\S]*60% of all 159 victory points together, and each ally at least 16 \(10%\)/);
  assert.equal((h.match(/<tr data-key/g) ?? []).length, 9);
  assert.match(h, /class="is-mine"[\s\S]*\(you\)/);
  assert.doesNotMatch(h, /Alliances and lone realms|New game/);
});

test("the end: who won and why, for the winner and the others, sides and realms ranked", () => {
  const s = fresh();
  ally(s, "france", "venice");
  s.time = days(28);
  s.result = { reason: "yearEnd", allianceId: "alliance_test", winners: ["france", "venice"], at: s.time };
  const h = html(s);
  assert.match(h, /<h2 id="victory-title">Victory<\/h2>/);
  assert.match(h, /The time is up\. [^<]* and [^<]* hold the most victory points/);
  assert.match(h, /Alliances and lone realms/);
  assert.match(h, /data-key="(france\+venice|venice\+france)" class="is-mine is-winner"/);
  assert.match(h, /New game/);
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

test("the chart: you and the leader stand out, the table and the pointer give every number", () => {
  const s = fresh();
  s.time = days(9);
  const pid = world.provinceIds.find((id) => s.provinces[id].owner === "bulgaria" && world.provinces[id].vp === 1);
  s.provinces[pid].owner = "france";
  s.events.push({ id: "x", type: "ProvinceCaptured", time: days(3), payload: { provinceId: pid, from: "bulgaria", to: "france" } });
  const of = (look) => victoryHtml(victoryInfo({ world, rules, state: s, realmId: "france" }, look));
  assert.equal((of().match(/<path class="is-/g) ?? []).length, 9);
  assert.equal((of().match(/<path class="is-me"/g) ?? []).length, 1);
  assert.match(of(), /Ahead: /);
  assert.match(of(), /<strong>Day 10<\/strong>.*France 13</);
  assert.match(of({ at: days(1) }), /<strong>Day 2<\/strong>.*France 12</);
  assert.match(of({ table: true }), /Start<\/th><th scope="col">Day 7<\/th><th scope="col">Now[\s\S]*France<\/th><td>12<\/td><td>13<\/td><td>13<\/td>/);
  assert.match(of(), /<dt>Provinces taken<\/dt><dd>1<\/dd>/);
});

test("a fallen realm: told so, with a way back only while an army stands", () => {
  const s = fresh();
  s.realms.france.status = "eliminated";
  assert.match(html(s), /Your realm has fallen[\s\S]*still have an army[\s\S]*Fight on[\s\S]*New game/);
  for (const [id, a] of Object.entries(s.armies)) if (a.owner === "france") delete s.armies[id];
  assert.match(html(s), /fight on without you[\s\S]*Look at the map/);
  assert.doesNotMatch(html(s, "hungary"), /has fallen/);
});
