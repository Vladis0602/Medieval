// Recovery, new garrisons and repairs on the screen (M12.8, D-179 to D-181). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { buildInfo, buildSectionHtml } from "../../ui/panels/build.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const bar = (s) => armyBarHtml(armyInfo("army_1", null, ctx(s)));

test("the army bar: how much of the army is lost, and how it recovers or why it can't", () => {
  const s = fresh();
  Object.assign(s.armies.army_1, { units: { men_at_arms: 2 }, lost: { men_at_arms: 2 } });
  assert.match(bar(s), /is-good"[^>]*data-hint="Full strength in about 5 days\. 2 of 4 companies&#39; strength lost\.[\s\S]*5 days</);
  assert.match(bar(s), /<span class="muted">4 companies · 50% strength[\s\S]*(<li [^>]*is-single[\s\S]*?50%<\/strong>[\s\S]*?width:50%[\s\S]*?){4}/);
  Object.assign(s.armies.army_1, { units: { levy_spearmen: 3 }, lost: { levy_spearmen: 1 } });
  assert.match(bar(s), /about 1 day[\s\S]*Levies recover only while their provinces have men enough/);
  s.armies.army_1.location = "prov_fenmoor";
  assert.match(bar(s), /No recovery outside your own and your allies&#39; land/);
  s.armies.army_1.lost = {};
  assert.doesNotMatch(bar(s), /recover|strength lost/i);
});

test("the Troops tab: when a new garrison comes", () => {
  const s = fresh();
  s.provinces[W].garrisonDue = hours(20);
  const info = provinceInfo(W, { world, rules, view: s, realmId: "west" });
  assert.match(provincePanelHtml(info, { tab: "troops" }), /No garrison\.[\s\S]*about 20 h/);
});

test("the Build tab: destroyed levels have a Repair button at half price", () => {
  const s = fresh();
  s.provinces[W].buildings = { market_town: 1, training_grounds: 1 };
  s.provinces[W].ruins = { farmland: 1, market_town: 2 };
  const b = buildInfo(W, ctx(s));
  assert.deepEqual(b.damaged.map((o) => [o.building, o.level]).sort(), [["farmland", 1], ["market_town", 2]]);
  assert.ok(!b.fresh.some((o) => o.building === "farmland"));
  assert.match(buildSectionHtml(b), /Damaged <span class="muted">repairs cost 50% of the price and time[\s\S]*data-build="farmland"[^>]*>Repair</);
  s.provinces[W].ruins = {};
  assert.doesNotMatch(buildSectionHtml(buildInfo(W, ctx(s))), /Damaged/);
});

test("a green cross on the cards of companies that win strength back, and only on those (D-265)", () => {
  const s = fresh(), crosses = () => (bar(s).match(/class="recovering"/g) ?? []).length;
  Object.assign(s.armies.army_1, { units: { men_at_arms: 1.5, levy_spearmen: 2 }, lost: { men_at_arms: 0.5 } });
  assert.equal(crosses(), 2, "both companies of men-at-arms, not the levies at full strength");
  s.armies.army_1.lost = { levy_spearmen: 1 };
  s.provinces[W].levyPool = 2;
  assert.equal(crosses(), 3);
  for (const p of Object.values(s.provinces)) p.levyPool = 0;
  assert.equal(crosses(), 0, "no men left to replace the levies");
  s.armies.army_1.lost = { men_at_arms: 0.5 };
  s.armies.army_1.location = "prov_fenmoor";
  assert.equal(crosses(), 0, "not in foreign land");
});
