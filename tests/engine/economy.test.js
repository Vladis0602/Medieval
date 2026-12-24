// Province production (M4, GDD §5a, §6): base output from terrain.json, buildings, morale, season and
// climate, the economy tick, and parity with tools/maplib.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { levyLimit,
  createEngine, buildWorld, climateZone, baseProduction, seasonAt, seasonFactors, buildingBonus, provinceProduction,
  realmIncome, realmUpkeep, moraleTarget, RESOURCES, days, hours,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const T = rules.terrain;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

test("baseProduction matches tools/maplib.py on every Europe province (docs/maps/europe/1200.md)", async () => {
  const md = await readFile(new URL("../../docs/maps/europe/1200.md", import.meta.url), "utf8");
  const map = JSON.parse(await readFile(new URL("../../map/europe/map.json", import.meta.url), "utf8"));
  const byName = Object.fromEntries(map.provinces.map((p) => [p.name, p]));
  let checked = 0;
  for (const line of md.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    // | Province | Seat | Terrain | Main | Features | Climate | Culture | Fort | Output/h (G·Gr·T·I·H) | …
    const p = byName[(cells[1] ?? "").replace(/^[★🏰\s]+/u, "")];
    if (!p || cells[3] !== p.terrain) continue;
    const docs = cells[9].split("·").map(Number);
    const js = baseProduction(T, p);
    ["gold", "grain", "timber", "iron", "horses"].forEach((r, i) => {
      assert.ok(Math.abs(js[r] - docs[i]) <= 0.005 + 1e-9, `${p.name} ${r}: ${js[r]} vs ${docs[i]}`);
    });
    checked += 1;
  }
  assert.equal(checked, map.provinces.length);
});

test("the full formula matches maplib.production_now: every province × season × buildings × morale", async () => {
  const map = JSON.parse(await readFile(new URL("../../map/europe/map.json", import.meta.url), "utf8"));
  const builds = [{}, { farmland: 2, granary: 2, market_town: 1 }, { mine: 3, lumber_camp: 1, horse_pastures: 2, trading_post: 1, port: 2 }];
  const cases = [];
  for (const p of map.provinces) for (const season of T.seasons.order) for (const buildings of builds) for (const morale of [70, 35]) {
    const outputFactor = morale === 35 ? 0.21 : 1; // capture × pillage penalties (D-098)
    cases.push({ p: { terrain: p.terrain, resource: p.resource, features: p.features ?? [], lat: p.lat, ...(p.climate ? { climate: p.climate } : {}) }, season, buildings, morale, outputFactor, levied: morale === 35, taxes: morale === 35 ? 1.3 : 1 });
  }
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import production_now",
    "cases = json.load(sys.stdin)",
    "print(json.dumps([production_now(c['p'], c['season'], c['buildings'], c['morale'], c['levied'], c['outputFactor'], c['taxes']) for c in cases]))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify(cases), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const expected = JSON.parse(py.stdout);
  cases.forEach((c, i) => {
    const js = provinceProduction(rules, { ...c.p, climate: climateZone(T, c.p) }, c);
    for (const r of RESOURCES) assert.ok(near(js[r], expected[i][r]), `case ${i} ${c.season} ${r}: ${js[r]} vs ${expected[i][r]}`);
  });
  assert.equal(cases.length, map.provinces.length * 4 * builds.length * 2);
});

test("seasonAt: seasons of lengthDays, in order, from the scenario's start season", () => {
  const { order, lengthDays } = T.seasons;
  assert.equal(seasonAt(T, 0), order[0]);
  assert.equal(seasonAt(T, days(lengthDays) - 1), order[0]);
  assert.equal(seasonAt(T, days(lengthDays)), order[1]);
  assert.equal(seasonAt(T, days(lengthDays * order.length)), order[0], "a year later");
  assert.equal(seasonAt(T, 0, order[2]), order[2]);
  assert.equal(seasonAt(T, days(lengthDays * 2), order[3]), order[1], "wraps around");
});

test("season factors: harvest bonus, winter penalty scaled by climate, Granary, growing season", () => {
  const eff = T.climate.effects;
  const winter = T.seasons.production.winter.grain;
  const at = (climate, season, buildings) => seasonFactors(T, rules.buildings, { climate }, season, buildings);
  assert.equal(at("continental", "autumn").grain, T.seasons.production.autumn.grain * eff.continental.growingSeason, "a bonus is not scaled");
  assert.equal(at("continental", "summer").gold, 1);
  const north = 1 - (1 - winter) * eff.northern.winterSeverity;
  assert.ok(near(at("northern", "winter").grain, north * eff.northern.growingSeason));
  assert.ok(at("northern", "winter").grain < at("continental", "winter").grain, "northern winters bite harder");
  assert.ok(at("mediterranean", "winter").grain > at("continental", "winter").grain, "mediterranean winters are milder");
  const cut = rules.buildings.buildings.granary.effects.winterGrainPenaltyReductionPct;
  assert.ok(near(at("continental", "winter", { granary: 2 }).grain, 1 - (1 - winter) * (1 - 2 * cut)));
  assert.equal(at("continental", "summer", { granary: 2 }).grain, at("continental", "summer").grain, "the Granary only helps in winter");
});

test("buildings add productionPct × level; morale scales everything, levies cost gold and grain", () => {
  const farm = rules.buildings.buildings.farmland.effects.productionPct.grain;
  const market = rules.buildings.buildings.market_town.effects.productionPct.gold;
  const bonus = buildingBonus(rules.buildings, { farmland: 3, market_town: 1, training_grounds: 2 });
  assert.ok(near(bonus.grain, 3 * farm));
  assert.ok(near(bonus.gold, market));
  assert.equal(bonus.iron, 0);
  const west = world.provinces.prov_westmarch;
  const full = provinceProduction(rules, west, { season: "summer", morale: 100 });
  const base = baseProduction(T, west);
  for (const r of RESOURCES) assert.ok(near(full[r], base[r] * (r === "grain" ? T.climate.effects.continental.growingSeason : 1)), r);
  const half = provinceProduction(rules, west, { season: "summer", morale: 50 });
  for (const r of RESOURCES) assert.ok(near(half[r], full[r] / 2));
  const { productionPct, seasonMultiplier } = rules.data.economy.levies.whileRaised;
  for (const season of T.seasons.order) {
    const free = provinceProduction(rules, west, { season, morale: 100 });
    const levied = provinceProduction(rules, west, { season, morale: 100, levied: true });
    for (const r of RESOURCES) assert.ok(near(levied[r], free[r] * (1 - (productionPct[r] ?? 0) * (seasonMultiplier[season] ?? 1))), `${season} ${r}`);
  }
  const farmed = provinceProduction(rules, west, { season: "summer", morale: 100, buildings: { farmland: 2 } });
  assert.ok(near(farmed.grain, full.grain * (1 + 2 * farm)));
  assert.equal(farmed.gold, full.gold);
});

/** A new game with every province already at its morale target, so production stays steady. */
function settled() {
  const s = structuredClone(fresh());
  for (const pid of world.provinceIds) s.provinces[pid].morale = moraleTarget(rules, world, s, pid).target;
  for (const p of Object.values(s.provinces)) p.levyPool = levyLimit(rules, world.provinces[p.id], p); // full: takes no manpower
  return s;
}

test("the economy tick pays each major realm its provinces' production; minors bank nothing", () => {
  const s0 = settled();
  const income = realmIncome(rules, world, s0);
  const upkeep = realmUpkeep(rules, world, s0); // paid in the same tick (engine/upkeep.js)
  assert.deepEqual(Object.keys(income).sort(), ["east", "west"]);
  const s1 = engine.advanceTo(s0, hours(1));
  for (const id of ["east", "west"]) {
    for (const r of RESOURCES) {
      const net = income[id][r] - (upkeep[id].total[r] ?? 0);
      assert.ok(near(s1.realms[id].resources[r] - (s0.realms[id].resources[r] ?? 0), net, 1e-12), `${id} ${r}`);
    }
  }
  assert.deepEqual(s1.realms.minor_fenmoor.resources, s0.realms.minor_fenmoor.resources);
  // Exact sum of this realm's two provinces, by hand from the formula.
  const p = s0.provinces;
  const sum = ["prov_westmarch", "prov_greenwood"].map((pid) =>
    provinceProduction(rules, world.provinces[pid], { season: "spring", buildings: p[pid].buildings, morale: p[pid].morale }));
  for (const r of RESOURCES) assert.ok(near(income.west[r], sum[0][r] + sum[1][r]), r);
});

test("production follows the season at each tick: harvest grain in autumn, less in winter", () => {
  const s0 = fresh();
  const { order, lengthDays } = T.seasons;
  const grainDuring = (season) => {
    const start = days(lengthDays * order.indexOf(season));
    const a = engine.advanceTo(s0, start);
    const b = engine.advanceTo(a, start + hours(1));
    return b.realms.west.resources.grain - a.realms.west.resources.grain;
  };
  const [spring, summer, autumn, winter] = order.map(grainDuring);
  assert.ok(autumn > summer && summer > spring && spring > winter, `${spring} ${summer} ${autumn} ${winter}`);
});

test("catch-up: one jump across a season equals many small steps", () => {
  const s0 = fresh();
  const end = days(T.seasons.lengthDays + 1) + hours(5) + 1234;
  const jump = engine.advanceTo(s0, end);
  let step = s0;
  for (let t = 0; t < end;) {
    t = Math.min(end, t + hours(7) + 59_999);
    step = engine.advanceTo(step, t);
  }
  assert.deepEqual(step, jump);
});
