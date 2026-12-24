// Debug realm overview (M4, D-091): per-realm rows, per-tick scaling, the breakdown and the
// one-tick engine dry run. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, realmIncome, realmUpkeep, RESOURCES } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { realmOverview, realmOverviewHtml, signed } from "../../ui/panels/realmOverview.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test("one row per major realm with provinces, VP, morale and the engine's income and upkeep", () => {
  const s = fresh();
  const o = realmOverview(world, engine, s);
  const majors = world.realmIds.filter((id) => !world.realms[id].minor);
  assert.deepEqual(o.realms.map((r) => r.id), majors);
  assert.equal(o.tickHours, rules.time.economyTickMs / 3_600_000);
  const income = realmIncome(rules, world, s);
  const upkeep = realmUpkeep(rules, world, s);
  for (const r of o.realms) {
    const provs = world.provinceIds.filter((pid) => s.provinces[pid].owner === r.id);
    assert.equal(r.provinces, provs.length);
    assert.equal(r.vp, provs.reduce((n, pid) => n + world.provinces[pid].vp, 0));
    for (const x of r.resources) {
      near(x.income, income[r.id]?.[x.id] ?? 0, `${r.id} ${x.id} income`);
      near(x.upkeep, upkeep[r.id].total[x.id] ?? 0, `${r.id} ${x.id} upkeep`);
      near(x.buildings + x.forts + x.armies + x.fleets, x.upkeep, `${r.id} ${x.id} parts`);
      near(x.net, x.income - x.upkeep, `${r.id} ${x.id} net`);
    }
    assert.equal(r.provinceList.length, provs.length);
  }
  assert.equal(o.nextTick, null, "no dry run without a realm to break down");
});

test("the dry run is exactly one real engine tick, and leaves the state alone", () => {
  const s = fresh();
  const before = JSON.stringify(s);
  const o = realmOverview(world, engine, s, { detailRealm: "west" });
  assert.equal(JSON.stringify(s), before);
  const after = engine.advanceTo(s, s.nextTickAt);
  for (const r of RESOURCES) near(o.nextTick[r], (after.realms.west.resources[r] ?? 0) - (s.realms.west.resources[r] ?? 0), r);
  // With stocks well above zero, one tick of the engine equals the formula's net × tick length.
  const west = o.realms.find((r) => r.id === "west");
  for (const x of west.resources) if (x.stock > 10) near(o.nextTick[x.id], x.net * o.tickHours, `${x.id} formula vs engine`);
});

test("HTML: per tick by default, per hour on request; player and open realm marked", () => {
  const s = fresh();
  const o = realmOverview(world, engine, s, { detailRealm: "west" });
  const west = o.realms.find((r) => r.id === "west");
  const gold = west.resources.find((x) => x.id === "gold");
  const tickHtml = realmOverviewHtml(o, { detailRealm: "west", playerRealm: "west" });
  assert.match(tickHtml, /per tick \(10 game min\)/);
  assert.ok(tickHtml.includes(signed(gold.net * o.tickHours)));
  assert.match(tickHtml, /<tr class="you open">/);
  assert.match(tickHtml, /data-realm="west" aria-expanded="true"/);
  assert.match(tickHtml, /Next tick \(engine\)/);
  assert.match(tickHtml, /data-unit="hour"/);
  const hourHtml = realmOverviewHtml(o, { unit: "hour", playerRealm: "west" });
  assert.match(hourHtml, /per game hour/);
  assert.ok(hourHtml.includes(signed(gold.net)));
  assert.doesNotMatch(hourHtml, /overview-detail/, "no breakdown when no realm is open");
});

test("an unpaid realm and names are escaped and flagged", () => {
  const s = fresh();
  const broke = { ...s, realms: { ...s.realms, west: { ...s.realms.west, upkeepUnpaid: true } } };
  const html = realmOverviewHtml(realmOverview(world, engine, broke), { playerRealm: "west" });
  assert.match(html, /<span class="unpaid">unpaid<\/span>/);
  assert.equal(signed(0.001), "0");
  assert.equal(signed(-2.5), "−2.50");
  assert.equal(signed(12.34), "+12.3");
  assert.equal(signed(150), "+150");
});
