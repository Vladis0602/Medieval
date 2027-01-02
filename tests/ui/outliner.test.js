// The outliner and the alerts (M5.5, D-109): facts, wording and what counts as needing the player.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { LISTS, outlinerHtml, outlinerInfo, switchHtml } from "../../ui/panels/outliner.js";
import { alertsHtml, alertsInfo, alertTipHtml } from "../../ui/panels/alerts.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const run = (s, type, payload) => { const r = engine.applyOrder(s, order("player_1", type, payload), s.time); assert.equal(r.ok, true, r.reason); return r.state; };
const alert = (s, id) => alertsInfo(ctx(s)).find((a) => a.id === id);

test("wars: who, and where their army stands in your land", () => {
  const s = fresh();
  let o = outlinerInfo(ctx(s));
  assert.deepEqual(o.wars.map((w) => [w.realm, w.danger]), [["east", false]]);
  s.armies.army_2.location = GW;
  o = outlinerInfo(ctx(s));
  assert.equal(o.wars[0].danger, true);
  assert.match(o.wars[0].note, /Their army is in Greenwood/);
  assert.equal(o.wars[0].province, GW);
  s.relations = {};
  assert.match(outlinerHtml(outlinerInfo(ctx(s))), /At peace with every realm/);
});

test("armies: idle at home, on the march with its time, and never someone else's", () => {
  const s = fresh();
  let o = outlinerInfo(ctx(s));
  assert.deepEqual(o.armies.map((a) => [a.id, a.idle]), [["army_1", true]]);
  const html = outlinerHtml(o, { army: "army_1" });
  assert.match(html, /data-go="army:army_1" aria-pressed="true"/);
  assert.match(html, /Idle in Westmarch/);
  o = outlinerInfo(ctx(run(s, "Move", { armyId: "army_1", provinceId: GW })));
  assert.equal(o.armies[0].idle, false);
  assert.match(o.armies[0].note, /^To Greenwood · (\d+ d )?\d+ h$/);
});

test("what is built and who is recruited: two lists, soonest first, what waits last; provinces count what is built (D-292)", () => {
  let s = fresh();
  s.realms.west.resources = { gold: 9999, grain: 9999, timber: 9999, iron: 9999, horses: 9999, manpower: 9999 };
  s.provinces[WM].buildings = { ...s.provinces[WM].buildings, training_grounds: 2 };
  s = run(s, "Build", { provinceId: WM, building: "farmland" });
  s = run(s, "Recruit", { provinceId: WM, unit: "men_at_arms" });
  s = run(s, "Recruit", { provinceId: WM, unit: "men_at_arms" });
  const o = outlinerInfo(ctx(s));
  assert.deepEqual([o.work.length, o.recruits.length], [1, 2]);
  assert.ok(o.recruits[0].hours <= o.recruits[1].hours);
  assert.equal(o.recruits.at(-1).active, false);
  assert.match(outlinerHtml(outlinerInfo(ctx(fresh())), { sections: LISTS.armies.sections }), /Recruiting[\s\S]*Nobody is being recruited/, "shown with nothing in it too");
  assert.doesNotMatch(outlinerHtml(o, { sections: LISTS.provinces.sections }), /data-go="recruit:/);
  const html = outlinerHtml(o, { folds: { provinces: true } });
  assert.match(html, /data-go="build:prov_westmarch"/);
  assert.match(html, /data-go="recruit:prov_westmarch"/);
  assert.match(html, /· waiting/);
  assert.match(html, /1 in progress/);
  assert.equal(o.provinces[0].capital, true);
});

test("sections: folded ones keep their heading, a phone tab shows only its own", () => {
  const o = outlinerInfo(ctx(fresh()));
  assert.doesNotMatch(outlinerHtml(o), /data-go="province:prov_westmarch"/, "provinces start folded");
  const tab = outlinerHtml(o, { sections: ["armies"], foldable: false });
  assert.match(tab, /<h3>Armies/);
  assert.doesNotMatch(tab, /data-section|Provinces/);
});

test("alerts: only what can be acted on, urgent first, gone when dealt with", () => {
  const s = fresh();
  assert.deepEqual(alert(s, "idle").cases.map((c) => c.id), ["army_1"]);
  assert.equal(alert(s, "attacked"), undefined);
  s.provinces[GW].raid = { realm: "east", since: 0, loot: {}, moraleSteps: 0, strikes: 0 };
  s.realms.west.upkeepUnpaid = true;
  s.realms.west.resources.grain = 0;
  s.provinces[WM].captureChoice = { realm: "west", until: 1e9 };
  const list = alertsInfo(ctx(s));
  assert.deepEqual(list.slice(0, 3).map((a) => a.id), ["attacked", "unpaid", "choice"]);
  assert.deepEqual(list[1].cases, [{ kind: "resources", id: "grain", name: "Grain" }], "names what is missing");
  assert.match(alertsHtml(list), /class="alert urgent" data-alert="attacked"[^>]*aria-label="Your land is under attack: Greenwood"/);
  assert.match(alertTipHtml(list[0]), /Greenwood/);
  const moved = run(fresh(), "Move", { armyId: "army_1", provinceId: GW });
  assert.equal(alert(moved, "idle"), undefined);
  const waiting = run(fresh(), "Move", { armyId: "army_1", provinceId: GW, arriveAt: 1e10 });
  assert.ok(waiting.armies.army_1.wait);
  assert.equal(alert(waiting, "idle"), undefined, "it has its orders");
});

test("alerts: 'could build' needs an empty queue and something affordable that pays back", () => {
  let s = fresh();
  s.realms.west.resources = { gold: 9999, grain: 9999, timber: 9999, iron: 9999, horses: 9999, manpower: 9999 };
  assert.ok(alert(s, "build").cases.some((c) => c.id === WM));
  s = run(s, "Build", { provinceId: WM, building: "farmland" });
  assert.ok(!alert(s, "build")?.cases.some((c) => c.id === WM));
  s.realms.west.resources = { gold: 0, grain: 0, timber: 0, iron: 0, horses: 0, manpower: 0 };
  assert.equal(alert(s, "build"), undefined);
});

test("the switch between armies and provinces: counts, one pressed; the two halves miss nothing (D-288)", () => {
  const o = outlinerInfo(ctx(fresh()));
  const html = switchHtml(o, "provinces");
  assert.match(html, /data-list="armies" aria-pressed="false"[\s\S]*Armies <span class="muted">1</);
  assert.match(html, /data-list="provinces" aria-pressed="true"/);
  assert.deepEqual([...new Set([...LISTS.armies.sections, ...LISTS.provinces.sections])].sort(), ["armies", "crisis", "fleets", "provinces", "recruits", "unrest", "wars", "work"]);
  const view = outlinerHtml(o, { sections: LISTS.provinces.sections, folds: { provinces: true } });
  assert.match(view, /data-go="province:prov_westmarch"/);
  assert.doesNotMatch(view, /data-go="army:/);
});
