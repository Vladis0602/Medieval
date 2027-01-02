// Build menu and resource bar (M4, D-090): what the province panel offers for the player's own
// provinces, and the realm's stock and net rates. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, realmIncome, realmUpkeep, FORT_ID, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { buildInfo, roadText, buildSectionHtml, hoursText, paybackText } from "../../ui/panels/build.js";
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
  assert.deepEqual([camp.level, camp.cost, camp.hours, camp.winter, camp.upkeep, camp.blocked], [1, { gold: 105, grain: 30 }, 6, false, {}, null]);
  assert.ok(camp.payback > 0 && Number.isFinite(camp.payback));
  assert.ok(Number.isFinite(b.options.find((o) => o.building === "church").payback), "a Church earns by the morale it adds (D-317)");
  assert.equal(b.options.find((o) => o.building === "granary").payback, null, "earns nothing by itself");
  assert.equal(hoursText(95.7), "4 d", "never 3 d 24 h");
  const post = b.options.find((o) => o.building === "trading_post");
  assert.ok(Number.isFinite(post.payback), "a Trading Post earns gold now (D-329)");
  assert.equal(paybackText({ ...post, payback: Infinity, upkeep: { gold: 1 } }), "earns less than its upkeep");
  assert.deepEqual(b.options.find((o) => o.building === "stables").upkeep, { gold: 0.2, timber: 0.3 });
  const fort = b.options.find((o) => o.building === FORT_ID);
  assert.deepEqual([fort.name, fort.level, fort.cost], [rules.fortLevels[1].name, 2, { gold: 150, timber: 150 }]);
  assert.ok(Math.abs(fort.upkeep.gold - 0.1) < 1e-9 && Math.abs(fort.upkeep.grain - 0.2) < 1e-9, "Motte-and-Bailey − Palisade");
  assert.deepEqual(b.slots, { used: 0, total: 4 });
  assert.equal(b.season, "spring");
});

test("a blocked option says why, in the engine's terms", () => {
  const s = structuredClone(fresh());
  s.realms.west.resources.timber = 10;
  const market = buildInfo(G, ctx(s)).options.find((o) => o.building === "market_town");
  assert.equal(market.blocked, "Need 35 more timber");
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
  assert.ok(Math.abs(b.queue[0].progress - 1 / 6) < 1e-9);
  assert.ok(Math.abs(b.queue[0].hoursLeft - 5) < 1e-9);
  assert.equal(b.options.find((o) => o.building === "lumber_camp").level, 2, "next level after the queued one");
  assert.equal(b.slots.used, 1);
  const w = buildInfo("prov_westmarch", ctx(s));
  assert.deepEqual(w.tiles.map((x) => [x.building, x.level, x.demolish.blocked]), [["market_town", 1, null], ["training_grounds", 1, null]]);
  assert.deepEqual(b.tiles.map((x) => [x.building, x.level, x.work.active, x.demolish]), [["lumber_camp", 0, true, null]], "a tile from the moment it is ordered");
  assert.ok(!b.fresh.some((o) => o.building === "lumber_camp"), "no longer offered as new");
  const html = buildSectionHtml(b, "Something went wrong");
  assert.match(html, /data-cancel="job_1"/);
  assert.match(html, /role="alert">Something went wrong</);
  assert.match(html, /data-slot="new"[^>]*aria-label="3 free slots/, "one tile for the free slots, with their number");
  assert.doesNotMatch(html, /data-build="lumber_camp"/);
  assert.match(buildSectionHtml(b, "", { picked: "lumber_camp" }), /data-build="lumber_camp"[^>]*aria-label="Upgrade Lumber Camp level 2"/);
  assert.doesNotMatch(buildSectionHtml(w), /data-demolish/);
  assert.match(buildSectionHtml(w, "", { picked: "training_grounds" }), /data-demolish="training_grounds"/);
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

test("fort and road are tiles that use no slot; the fort can't be demolished", () => {
  const b = buildInfo(G, ctx(fresh()));
  assert.deepEqual(b.extras.map((x) => [x.building, x.level, x.demolish]), [[FORT_ID, 1, null], ["road", 0, null]]);
  assert.match(buildSectionHtml(b, "", { picked: FORT_ID }), /data-build="fortifications"/);
  assert.match(buildSectionHtml(b, "", { picked: "road" }), /data-build="road"/);
  assert.match(buildSectionHtml(b, "", { picked: "nothing_here" }), /New buildings/, "a tile that is gone: back to the list");
});

test("new buildings: tiles, the ones that pay back first, poor investments last and marked; the picked one has its price", () => {
  const b = buildInfo(G, ctx(fresh()));
  const poor = (o) => o.payback !== null && !(o.payback <= b.poorInvestmentHours);
  const firstPoor = b.fresh.findIndex(poor);
  assert.ok(firstPoor > 0 && b.fresh.slice(firstPoor).every(poor));
  assert.equal(b.fresh[0].building, "lumber_camp");
  const id = b.fresh[firstPoor].building;
  const html = buildSectionHtml(b);
  for (const o of b.fresh) assert.match(html, new RegExp(`data-slot="${o.building}"`));
  assert.match(html, new RegExp(`data-slot="${id}"[^>]*poor investment here`));
  assert.match(html, /data-build="lumber_camp"/, "the best one is open");
  assert.equal((html.match(/data-build=/g) ?? []).length, 1);
  assert.match(buildSectionHtml(b, "", { picked: id }), new RegExp(`poor investment[\\s\\S]*data-build="${id}"`));
});

test("a reason that holds for the whole province is said once; full slots hide the list", () => {
  const s = structuredClone(fresh());
  const job = (i, building) => ({ id: `job_${i}`, kind: "build", building, level: 1, startedAt: null, finishAt: null, paid: {} });
  s.provinces[G].construction = [job(1, "road"), job(2, "road"), job(3, FORT_ID), job(4, FORT_ID)];
  const html = buildSectionHtml(buildInfo(G, ctx(s)), "", { folds: { poor: true } });
  assert.equal((html.match(/Queue full/g) ?? []).length, 1);
  assert.match(html, /data-build="lumber_camp" disabled/);
  const full = structuredClone(fresh());
  full.provinces[G].buildings = { lumber_camp: 1, church: 1, granary: 1, stables: 1 };
  const f = buildSectionHtml(buildInfo(G, ctx(full)));
  assert.match(f, /Every slot is taken/);
  assert.doesNotMatch(f, /data-slot="new"|data-build=/);
});

test("building texts are one short sentence or two: the numbers are in the tooltip's rows", () => {
  for (const [id, b] of Object.entries(rules.data.buildings.buildings)) assert.ok(b.description.length <= 60, `${id}: ${b.description.length}`);
});

test("a road says what it does here: on plains only bad weather makes it worth it (D-319)", () => {
  const T = rules.terrain;
  assert.equal(roadText(T, { terrain: "plains", climate: "continental" }, 1), "Level 1 here: heavy infantry marches no faster in summer, 13% faster in winter.");
  assert.match(roadText(T, { terrain: "hills", climate: "continental" }, 1), /17% faster in summer, 42% faster in winter/);
  assert.match(roadText(T, { terrain: "mountains", climate: "northern" }, 1), /40% faster in summer, 8\.6 times as fast in winter/);
});
