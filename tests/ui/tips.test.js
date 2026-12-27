// What the tooltips say (M5.5, D-111): every unit and building has one, and the parts add up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, moraleTarget, provinceProduction } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyInfo } from "../../ui/panels/army.js";
import { armyTipHtml, buildingTipHtml, moraleTipHtml, outputTipHtml, tipHtml, unitTipHtml } from "../../ui/panels/tips.js";
import { placeAside } from "../../ui/parts/tooltip.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch";
const ctx = (state = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }))) => ({ world, engine, state, playerId: "player_1" });
const clean = (html) => { assert.doesNotMatch(html, /undefined|NaN|null|\[object/); return html; };

test("every unit and building has a tooltip without gaps", () => {
  for (const id of Object.keys(engine.rules.units)) assert.match(clean(unitTipHtml(engine.rules, id)), /Health/);
  for (const [id, b] of Object.entries(engine.rules.buildings.buildings))
    for (let l = 0; l <= b.maxLevel; l++) assert.match(clean(buildingTipHtml(engine.rules, id, l)), /tip-rows/);
  assert.match(clean(tipHtml(`fort:${WM}`, ctx())), /garrison/);
  assert.equal(tipHtml("unit:nothing", ctx()), "");
  assert.equal(tipHtml("what:ever", ctx()), "");
});

test("a unit tells what it beats and where it is weak", () => {
  assert.match(unitTipHtml(engine.rules, "levy_spearmen"), /Bonus against.*cavalry \+70/);
  assert.match(unitTipHtml(engine.rules, "knights"), /Weak in .*forest −35%/);
});

test("units with an ability of their own say so (D-232)", () => {
  assert.match(clean(unitTipHtml(engine.rules, "teutonic_knights")), /Alone, retreats at<\/dt><dd>15% strength, not 30%/);
  assert.match(clean(unitTipHtml(engine.rules, "naffatun")), /Holding a border fort<\/dt><dd>\+20 armour/);
  assert.doesNotMatch(unitTipHtml(engine.rules, "knights"), /retreats at|border fort/);
});

test("a building shows this level and the next, and which units need it", () => {
  assert.match(buildingTipHtml(engine.rules, "farmland", 1), /Grain output<\/dt><dd>\+25% <span class="muted">→ \+50%/);
  assert.match(buildingTipHtml(engine.rules, "training_grounds", 0), /trains/);
});

test("morale: the parts and the target are the engine's", () => {
  const c = ctx();
  c.state.provinces[WM].morale = 40;
  const { target } = moraleTarget(engine.rules, world, c.state, WM);
  const html = clean(moraleTipHtml(WM, c));
  assert.match(html, /Morale 40%/);
  assert.match(html, new RegExp(`Heading for</b></dt><dd><b>${Math.round(target)}%`));
  assert.match(html, /\+1\.0\/h/);
});

test("output: the total matches the engine's production", () => {
  const c = ctx();
  const p = c.state.provinces[WM];
  const now = provinceProduction(engine.rules, world.provinces[WM], { season: world.scenario.startSeason, buildings: p.buildings, morale: p.morale });
  assert.match(clean(outputTipHtml(WM, "gold", c)), new RegExp(`Gold \\+${now.gold.toFixed(1).replace(".", "\\.")}/h`));
});

test("an army's tooltip names it, its owner and its companies", () => {
  const c = ctx();
  assert.match(clean(armyTipHtml(armyInfo("army_2", null, c, {}), engine.rules)), /<strong>.*Army 2/);
});

test("placeAside: beside the window, level with the row, kept on screen", () => {
  const tip = { width: 200, height: 300 }, box = { width: 1000, height: 600 };
  assert.deepEqual(placeAside({ top: 100 }, { left: 12, right: 384 }, tip, box), { x: 392, y: 100 });
  assert.deepEqual(placeAside({ top: 500 }, { left: 12, right: 384 }, tip, box), { x: 392, y: 292 });
  assert.equal(placeAside({ top: 0 }, { left: 0, right: 390 }, tip, { width: 390, height: 800 }), null);
});

test("a building's tooltip sets each effect against the same one of the next level, and adds what only that one gives (D-187)", () => {
  const text = buildingTipHtml(engine.rules, "port", 1).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /through it \+1\.5 gold\/h → \+3\.0 gold\/h Gold output \+5% → \+10% Sea trade loss → 25% less/);
});
