// Recruit menu (M5, D-092): what the province panel offers for the player's own provinces.
// Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { recruitInfo, recruitSectionHtml } from "../../ui/panels/recruit.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });

test("only the player's own provinces get a recruit menu", () => {
  assert.equal(recruitInfo("prov_ironhold", ctx(fresh())), null);
  assert.equal(recruitInfo("prov_nowhere", ctx(fresh())), null);
  assert.ok(recruitInfo(W, ctx(fresh())));
});

test("options: the realm's roster with cost, manpower, time, upkeep and the engine's reason", () => {
  const s = fresh();
  s.provinces[W].buildings.training_grounds = 2;
  s.realms.west.resources = { ...s.realms.west.resources, gold: 9000, iron: 9000, grain: 9000, manpower: 1000 };
  const r = recruitInfo(W, ctx(s));
  const ids = r.options.map((o) => o.unit);
  assert.ok(ids.includes("chevaliers") && !ids.includes("knights") && !ids.includes("levy_spearmen"));
  const maa = r.options.find((o) => o.unit === "men_at_arms");
  assert.equal(maa.blocked, null);
  assert.equal(maa.cost.manpower, rules.units.men_at_arms.manpower);
  assert.equal(maa.hours, rules.units.men_at_arms.buildHours);
  assert.ok(maa.upkeep.gold > 0 && maa.upkeep.grain > 0);
  assert.equal(r.options.find((o) => o.unit === "chevaliers").blocked, "Needs Stables 2");
  assert.equal(r.options[0].unit, "men_at_arms", "trainable units first");
  assert.equal(r.max, 4);
});

test("queue and HTML: training progress, cancel buttons, disabled options say why", () => {
  let s = fresh();
  s.provinces[W].buildings.training_grounds = 2;
  s.realms.west.resources = { ...s.realms.west.resources, gold: 9000, iron: 9000, grain: 9000, manpower: 1000 };
  s = engine.applyOrder(s, order("player_1", "Recruit", { provinceId: W, unit: "men_at_arms" }), s.time).state;
  s = engine.advanceTo(s, s.time + 3_600_000);
  const r = recruitInfo(W, ctx(s));
  assert.equal(r.queue.length, 1);
  assert.ok(r.queue[0].active && r.queue[0].progress > 0 && r.queue[0].refundPct === 0.75);
  const html = recruitSectionHtml(r, "Some problem");
  assert.match(html, /id="recruit-section"/);
  assert.match(html, /data-cancel-recruit="rec_1"/);
  assert.match(html, /data-recruit="men_at_arms"/);
  assert.match(html, /data-slot="chevaliers"[^>]*aria-label="[^"]*Needs Stables/, "a tile that says what is missing");
  assert.doesNotMatch(html, /data-recruit="chevaliers"/, "only the picked tile has its price");
  assert.match(recruitSectionHtml(r, "", { picked: "chevaliers" }), /data-recruit="chevaliers" disabled/);
  assert.match(html, /role="alert">Some problem/);
});

test("when no company can be recruited here, a levy is open and the tiles say what is missing", () => {
  const s = fresh();
  s.provinces[W].buildings = {};
  const html = recruitSectionHtml(recruitInfo(W, ctx(s)));
  assert.match(html, /data-raise="levy_spearmen"/);
  assert.match(html, /Needs Training Grounds/);
});
