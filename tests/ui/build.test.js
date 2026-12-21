// Build menu and resource bar (M4, D-090): what the province panel offers for the player's own
// provinces, and the realm's stock and net rates. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, realmIncome, realmUpkeep, FORT_ID, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { buildInfo, buildSectionHtml, hoursText } from "../../ui/panels/build.js";
import { realmEconomy, resourceBarHtml } from "../../ui/panels/resourceBar.js";
import { seasonLine } from "../../ui/panels/topBar.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const G = "prov_greenwood";

test("only the player's own provinces get a build menu", () => {
  const s = fresh();
  assert.equal(buildInfo("prov_ironhold", ctx(s)), null);
  assert.equal(buildInfo("prov_fenmoor", ctx(s)), null);
  assert.equal(buildInfo("prov_nowhere", ctx(s)), null);
  assert.ok(buildInfo(G, ctx(s)));
});

test("options: only buildings allowed here, next level's cost, time, upkeep and payback, and the next fort", () => {
  const b = buildInfo(G, ctx(fresh()));
  const ids = b.options.map((o) => o.building);
  assert.ok(!ids.includes("farmland") && !ids.includes("mine") && !ids.includes("port"), "placement rules");
  assert.ok(ids.includes("lumber_camp"));
  const camp = b.options.find((o) => o.building === "lumber_camp");
  assert.deepEqual([camp.level, camp.cost, camp.hours, camp.winter, camp.upkeep, camp.blocked], [1, { gold: 70, grain: 20 }, 4, false, 0, null]);
  assert.ok(camp.payback > 0 && Number.isFinite(camp.payback));
  assert.equal(b.options.find((o) => o.building === "church").payback, null, "no production bonus");
  assert.ok(Math.abs(b.options.find((o) => o.building === "stables").upkeep - 0.5) < 1e-9);
  const fort = b.options.find((o) => o.building === FORT_ID);
  assert.deepEqual([fort.name, fort.level, fort.cost], [rules.fortLevels[1].name, 2, { gold: 100, timber: 100 }]);
  assert.ok(Math.abs(fort.upkeep - 0.3) < 1e-9, "Motte-and-Bailey 0.5 − Palisade 0.2");
  assert.deepEqual(b.slots, { used: 0, total: 4 });
  assert.equal(b.season, "spring");
});

test("a blocked option says why, in the engine's terms", () => {
  const s = structuredClone(fresh());
  s.realms.west.resources.timber = 10;
  const market = buildInfo(G, ctx(s)).options.find((o) => o.building === "market_town");
  assert.equal(market.blocked, "Need 20 more timber");
  assert.equal(engine.checkOrder(s, order("player_1", "Build", { provinceId: G, building: "market_town" })).code, "NotEnoughResources");
});

test("the queue shows progress and refunds; built buildings can be demolished unless queued", () => {
  let s = engine.applyOrder(fresh(), order("player_1", "Build", { provinceId: G, building: "lumber_camp" }), 0).state;
  s = engine.applyOrder(s, order("player_1", "Build", { provinceId: G, building: FORT_ID }), 0).state;
  s = engine.advanceTo(s, hours(1));
  const b = buildInfo(G, ctx(s));
  assert.deepEqual(b.queue.map((q) => [q.title, q.active, q.refundPct]), [
    ["Lumber Camp 1", true, rules.buildings.construction.cancelRefund], [rules.fortLevels[1].name, false, 1],
  ]);
  assert.ok(Math.abs(b.queue[0].progress - 0.25) < 1e-9);
  assert.ok(Math.abs(b.queue[0].hoursLeft - 3) < 1e-9);
  assert.equal(b.options.find((o) => o.building === "lumber_camp").level, 2, "next level after the queued one");
  assert.equal(b.slots.used, 1);
  const w = buildInfo("prov_westmarch", ctx(s));
  assert.deepEqual(w.built.map((x) => [x.building, x.level, x.blocked]), [["market_town", 1, null], ["training_grounds", 1, null]]);
  const html = buildSectionHtml(b, "Something went wrong");
  assert.match(html, /data-cancel="job_1"/);
  assert.match(html, /data-build="lumber_camp"/);
  assert.match(html, /role="alert">Something went wrong</);
  assert.match(buildSectionHtml(w), /data-demolish="training_grounds"/);
});

test("times read naturally", () => {
  assert.equal(hoursText(0.5), "30 min");
  assert.equal(hoursText(5.55), "5.6 h");
  assert.equal(hoursText(50), "2 d 2 h");
  assert.equal(hoursText(48), "2 d");
});

test("resource bar: stock and net per hour = production − upkeep", () => {
  const s = fresh();
  const econ = realmEconomy(world, rules, s, "west");
  const inc = realmIncome(rules, world, s).west;
  const up = realmUpkeep(rules, world, s).west.total;
  const gold = econ.find((e) => e.id === "gold");
  assert.equal(gold.stock, 1200);
  assert.ok(Math.abs(gold.net - (inc.gold - up.gold)) < 1e-9);
  const html = resourceBarHtml(econ, { unpaid: true });
  assert.match(html, /Gold<\/span> <span class="res-stock">1,200<\/span>/);
  assert.match(html, /Upkeep unpaid/);
  assert.doesNotMatch(resourceBarHtml(econ), /Upkeep unpaid/);
  const rich = resourceBarHtml([{ id: "gold", stock: 12399, income: 0, upkeep: 0, net: 0 }, { id: "iron", stock: 9999, income: 0, upkeep: 0, net: 0 }]);
  assert.match(rich, />12\.3k</);
  assert.match(rich, />9,999</);
});

test("top bar: season and the realm's share of the victory points", () => {
  const line = seasonLine({ world, rules, state: fresh(), realmId: "west" });
  assert.match(line, new RegExp(`^(Spring|Summer|Autumn|Winter) · [1-9]\\d* of ${world.vpTotal} VP$`));
});
