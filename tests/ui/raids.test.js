// Raiding on screen (M5, D-099): the Pillage / Stop raiding switch in the army bar, the raid
// section and tooltip line in the province panel, the "after the raid" penalty, and the raid
// markers. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, minutes, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { raidMarkers, flamePath } from "../../ui/map/armies.js";
import { captureInfo, captureSectionHtml, captureTooltipHtml } from "../../ui/panels/capture.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const HC = "prov_highcrag";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];
const seats = Object.fromEntries(files.map.provinces.map((p, i) => [p.id, [i * 100, i * 10]]));
const ctx = (state, playerId = "player_1") => ({ world, engine, state, playerId });

/** West's army_1 raiding Highcrag for an hour. */
function raiding() {
  let s = structuredClone(engine.createGame({ gameSeed: 5, players: PLAYERS }));
  s.armies.army_1.location = HC;
  delete s.armies.army_2;
  s.provinces[HC].buildings = { farmland: 1 };
  const r = engine.applyOrder(s, order("player_1", "Pillage", { armyId: "army_1" }), 0);
  assert.equal(r.ok, true, r.reason);
  return engine.advanceTo(r.state, hours(1));
}

test("army bar: Pillage, pressed while raiding, with a note", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: PLAYERS }));
  const calm = armyBarHtml(armyInfo("army_1", null, ctx(s)));
  assert.match(calm, /data-command="raid"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(calm, /Raiding:/);
  const html = armyBarHtml(armyInfo("army_1", null, ctx(raiding())));
  assert.match(html, /data-command="raid"[^>]*aria-pressed="true"/);
  assert.match(html, /Raiding[\s\S]*Loots enemy provinces where it stands, doesn&#39;t besiege, and marches 20% slower/);
  assert.doesNotMatch(armyBarHtml(armyInfo("army_1", null, ctx(raiding(), "player_2"))), /data-command/, "not for someone else's army");
});

test("province panel: the raid section and tooltip, for both sides", () => {
  const s = raiding();
  const mine = captureInfo(HC, ctx(s));
  assert.equal(mine.raid.realm, "west");
  assert.equal(mine.raid.mine, true);
  const html = captureSectionHtml(mine);
  assert.match(html, /#icon-flame"\/><\/svg> Raid/);
  assert.match(html, /Raided by .*Kingdom|Raided by/);
  assert.match(html, /Taken so far: \d/);
  assert.match(html, /Next: morale −10 about Day 1 · 12:00, a building level about Day 1 · 12:00/);
  assert.match(html, /Raided: output −50% until/);
  assert.match(captureSectionHtml(captureInfo(HC, ctx(s, "player_2"))), /Raided by[\s\S]*Taken so far/);
  assert.match(captureTooltipHtml(mine), /#icon-flame"\/><\/svg> Raided by/);
});

test("after the raid: the penalty stays with its own heading; markers", () => {
  let s = raiding();
  assert.deepEqual(raidMarkers(seats, s), [{ id: HC, realm: "west", x: seats[HC][0], y: seats[HC][1] }]);
  assert.match(flamePath(), /^M/);
  s = structuredClone(s);
  delete s.armies.army_1;
  s = engine.advanceTo(s, hours(1) + minutes(10));
  const c = captureInfo(HC, ctx(s));
  assert.equal(c.raid, null);
  assert.match(captureSectionHtml(c), /#icon-flame"\/><\/svg> After the raid/);
  assert.deepEqual(raidMarkers(seats, s), []);
  assert.equal(captureTooltipHtml(c), "");
});
