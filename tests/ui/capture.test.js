// Occupation and capture on screen (M5, D-098): the siege and occupation section, running
// penalties, the Occupy / Pillage / Raze choice with the engine's own outcome numbers, the
// tooltip line and the siege markers. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, minutes, hours, captureOutcome } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { siegeMarkers, towerPath, crackPath } from "../../ui/map/armies.js";
import { captureInfo, captureSectionHtml, captureTooltipHtml } from "../../ui/panels/capture.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const GW = "prov_greenwood", HC = "prov_highcrag";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];
const seats = Object.fromEntries(files.map.provinces.map((p, i) => [p.id, [i * 100, i * 10]]));
const ctx = (state, playerId = "player_1") => ({ world, engine, state, playerId });

function fresh() {
  return structuredClone(engine.createGame({ gameSeed: 5, players: PLAYERS }));
}
/** East blockades Greenwood (west, fort 1, garrison army_5). */
function blockaded() {
  const s = fresh();
  s.armies.army_2.location = GW;
  delete s.armies.army_1;
  return engine.advanceTo(s, minutes(10));
}
/** West has just taken Highcrag (no fort), with a farm in it. */
function captured() {
  let s = fresh();
  s.armies.army_1.location = HC;
  delete s.armies.army_2;
  s.provinces[HC].buildings = { farmland: 2 };
  s = engine.advanceTo(s, minutes(10) + hours(1));
  assert.equal(s.provinces[HC].owner, "west");
  return s;
}

test("a blockade shows the besieger, the food left and when the fort falls", () => {
  const s = blockaded();
  const c = captureInfo(GW, ctx(s));
  assert.equal(c.occupation.phase, "blockade");
  assert.equal(c.occupation.realm, "east");
  assert.equal(c.occupation.mine, false);
  assert.equal(c.choice, null);
  const html = captureSectionHtml(c);
  assert.match(html, /#icon-castle"\/><\/svg> Siege/);
  assert.match(html, /Besieged by/);
  assert.match(html, /1 day of food left/);
  assert.match(html, /Food 9\d%|Food 100%/);
  assert.match(html, /aria-label="Walls 100%"/);
  assert.match(captureTooltipHtml(c), /Food for 1 day · walls 100%/);
  assert.match(html, /Falls about Day \d+ · \d\d:\d\d/);
  assert.match(captureTooltipHtml(c), /Besieged by/);
  assert.equal(captureInfo(GW, ctx(s, "player_2")).occupation.mine, true);
  // The panel puts it under the province header.
  const panel = provincePanelHtml(provinceInfo(GW, { world, rules, view: s }), { capture: html });
  assert.ok(panel.indexOf("capture-section") > panel.indexOf("panel-title"));
});

test("siege markers: one tower per occupied city, none while a battle is fought there", () => {
  const s = blockaded();
  assert.deepEqual(siegeMarkers(seats, s, () => 1), [{ id: GW, realm: "east", blockade: true, food: 8, breached: false, x: seats[GW][0], y: seats[GW][1] }]);
  const fighting = { ...s, battles: { battle_9: { id: "battle_9", provinceId: GW, road: null } } };
  assert.deepEqual(siegeMarkers(seats, fighting), []);
  const at = (food, fortHp) => { const m = siegeMarkers(seats, { ...s, provinces: { [GW]: { ...s.provinces[GW], food, fortHp } } }, () => 4)[0]; return [m.food, m.breached]; };
  assert.deepEqual([at(4, 9), at(2, 9), at(0.01, 0), at(0, 0)], [[8, false], [4, false], [1, true], [0, true]], "the ring shows the food left, the tower the walls");
  assert.match(crackPath(), /^M[-\d. L]+$/);
  assert.match(towerPath(), /^M[-\d. VHZ]+$/);
  assert.deepEqual(siegeMarkers(seats, fresh()), []);
});

test("a fresh capture offers Occupy, Pillage and Raze with the engine's numbers", () => {
  const s = captured();
  const c = captureInfo(HC, ctx(s));
  assert.equal(c.occupation, null);
  assert.equal(c.penalties.length, 1);
  assert.deepEqual(c.choice.options.map((o) => o.id), Object.keys(rules.buildings.capture.options));
  const pillage = c.choice.options.find((o) => o.id === "pillage");
  assert.deepEqual(pillage.out, captureOutcome(rules, world.provinces[HC], s.provinces[HC], "pillage"));
  assert.equal(pillage.blocked, null);
  const html = captureSectionHtml(c);
  assert.match(html, /#icon-flag"\/><\/svg> Captured/);
  assert.match(html, /Choose before Day/);
  assert.match(html, /Captured: output −70% until/);
  for (const id of ["occupy", "pillage", "raze"]) assert.match(html, new RegExp(`data-capture="${id}"`));
  assert.match(html, /every building destroyed/);
  // Only the conqueror sees the choice; the old owner sees nothing to choose.
  assert.equal(captureInfo(HC, ctx(s, "player_2")).choice, null);
});

test("nothing to show: no section", () => {
  assert.equal(captureInfo(HC, ctx(fresh())), null);
  assert.equal(captureSectionHtml(null), "");
  assert.equal(captureTooltipHtml(null), "");
});
