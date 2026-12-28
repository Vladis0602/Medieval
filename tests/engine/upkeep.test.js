// Upkeep (M4, GDD §7, §9, D-087): buildings, forts and professional companies cost resources every
// economy tick; a realm that can't pay is "unpaid" and its forts decay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createEngine, buildWorld, buildingUpkeep, fortUpkeep, armyUpkeep, realmUpkeep, hours, days,
} from "../../engine/index.js";
import { fortHp } from "../../engine/combat.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const B = rules.buildings;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const UP = rules.data.units.economy.upkeep;

test("building and fort upkeep per hour come from buildings.json", () => {
  assert.deepEqual(buildingUpkeep(B, "stables", 1), { gold: 0.2, timber: 0.3 });
  const three = buildingUpkeep(B, "stables", 3);
  assert.ok(near(three.gold, 0.6) && near(three.timber, 0.9)); // upkeepGrowth 1.0: the same per level
  assert.deepEqual(buildingUpkeep(B, "farmland", 3), {});
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => fortUpkeep(B, l).gold ?? 0), [0, 0.1, 0.2, 0.5, 1.2]);
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => fortUpkeep(B, l).grain ?? 0), [0, 0.1, 0.3, 0.7, 1.8]);
});

test("army upkeep: professionals pay 0.3% of their value per hour, 45% gold / 55% grain; levies 1 grain each", () => {
  const knights = rules.units.knights.value;
  const u = armyUpkeep(rules, { units: { knights: 2, levy_spearmen: 5 } });
  assert.ok(near(u.gold, 2 * knights * UP.professionalPctOfValuePerHour * UP.goldShare));
  assert.ok(near(u.grain, 2 * knights * UP.professionalPctOfValuePerHour * UP.grainShare + 5 * UP.levyGrainPerHour));
  assert.deepEqual(armyUpkeep(rules, { units: { levy_spearmen: 3, levy_bowmen: 1 } }), { grain: 4 * UP.levyGrainPerHour });
  assert.deepEqual(armyUpkeep(rules, { units: { levy_spearmen: 3 }, role: "garrison" }), {}, "a fort's free garrison costs nothing");
});

test("realm upkeep adds buildings, forts and armies; minors pay none", () => {
  const s = fresh();
  const up = realmUpkeep(rules, world, s);
  assert.deepEqual(Object.keys(up).sort(), ["east", "west"]);
  // west: capital Market Town 1 + Training Grounds 1 (0.1 gold, 0.2 timber), forts 3 + 1 (0.5 + 0.1 gold, 0.7 + 0.1 grain), army with knights.
  assert.ok(near(up.west.buildings.gold, 0.1) && near(up.west.buildings.timber, 0.2));
  assert.ok(near(up.west.forts.gold, 0.6) && near(up.west.forts.grain, 0.8));
  const army = Object.values(s.armies).find((a) => a.owner === "west");
  assert.deepEqual(up.west.armies, armyUpkeep(rules, army));
  assert.ok(near(up.west.total.gold, 0.1 + 0.6 + up.west.armies.gold));
  assert.ok(near(up.west.total.grain, 0.8 + up.west.armies.grain));
});

/** West with an army it can't afford and an empty treasury. */
function broke() {
  const s = structuredClone(fresh());
  const army = Object.values(s.armies).find((a) => a.owner === "west");
  army.units.knights = 10;
  s.realms.west.resources.gold = 0;
  return s;
}

test("a realm that can't pay pays what it can, never goes below 0, and its forts decay 1% per hour", () => {
  const s0 = broke();
  const s1 = engine.advanceTo(s0, hours(1));
  assert.equal(s1.realms.west.upkeepUnpaid, true);
  assert.equal(s1.realms.west.resources.gold, 0);
  assert.ok(s1.realms.west.resources.grain > 0, "grain still covered");
  const ev = s1.events.filter((e) => e.type === "UpkeepUnpaid");
  assert.equal(ev.length, 1, "one event when it starts, not every tick");
  assert.equal(ev[0].payload.realm, "west");
  assert.ok(ev[0].payload.short.gold > 0);
  const full = fortHp(rules, 3, "plains");
  // The first tick pays (production comes first); decay runs from the first unpaid tick on.
  const unpaidTicks = s1.tick - (ev[0].time / rules.time.economyTickMs) + 1;
  assert.ok(near(s1.provinces.prov_westmarch.fortHp, full - full * 0.01 * unpaidTicks / 6));
  assert.equal(s1.provinces.prov_ironhold.fortHp, fortHp(rules, 3, "hills"), "east is paid: no decay");
  assert.equal(s1.realms.east.upkeepUnpaid, false);
  // Decay stops at 0.
  const long = engine.advanceTo(s0, days(5));
  assert.equal(long.provinces.prov_greenwood.fortHp, 0);
  assert.ok(long.provinces.prov_westmarch.fortHp >= 0);
});

test("paying in full again clears the unpaid state: decay stops and repair (2% per hour) resumes", () => {
  const s1 = structuredClone(engine.advanceTo(broke(), hours(1)));
  s1.realms.west.resources.gold = 10_000;
  const hp = s1.provinces.prov_westmarch.fortHp;
  const s2 = engine.advanceTo(s1, hours(2));
  assert.equal(s2.realms.west.upkeepUnpaid, false);
  assert.equal(s2.events.filter((e) => e.type === "UpkeepPaid").length, 1);
  const full = fortHp(rules, 3, "plains");
  assert.ok(near(s2.provinces.prov_westmarch.fortHp, Math.min(full, hp + full * 0.02)), "6 ticks of repair");
});

test("upkeep is the same in one jump as in many small steps", () => {
  const s0 = broke();
  const jumped = engine.advanceTo(s0, days(3));
  let stepped = s0;
  for (let t = hours(1); t <= days(3); t += hours(1)) stepped = engine.advanceTo(stepped, t);
  assert.deepEqual(stepped, jumped);
});

test("starting building and fort gold upkeep matches tools/maplib.py realm_upkeep on Europe 1200", async () => {
  const mf = await loadMapFiles("europe", "1200");
  const eu = buildWorld(rules, mf.map, mf.scenario);
  const s = createEngine(rules, { world: eu }).createGame({ gameSeed: 1 });
  const up = realmUpkeep(rules, eu, s);
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import load_json, realm_upkeep",
    "m = load_json('map/europe/map.json'); s = load_json('map/europe/scenario-1200.json')",
    "print(json.dumps({r['id']: realm_upkeep(m, s, r['id'])[0] for r in s['realms']}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const want = JSON.parse(py.stdout);
  for (const [id, gold] of Object.entries(want)) {
    const js = (up[id].buildings.gold ?? 0) + (up[id].forts.gold ?? 0);
    assert.ok(Math.abs(js - gold) <= 0.005 + 1e-9, `${id}: ${js} vs ${gold}`);
  }
});
