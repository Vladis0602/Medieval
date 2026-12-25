// The fortification ladder (M4, GDD §7, §14, D-089): forts built level by level through the
// construction queue, fort HP (upgrade, repair, unpaid decay) and the garrison food stock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createEngine, buildWorld, FORT_ID, fortLevelCost, fortLevelHours, foodMaxDays, winterTimeMultiplier, usedSlots,
  provinceSlots, hours, days,
} from "../../engine/index.js";
import { fortHp } from "../../engine/combat.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const B = rules.buildings;
const T = rules.terrain;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const W = "prov_westmarch"; // west capital, plains, Stone Keep (3)
const G = "prov_greenwood"; // west, forest, Palisade (1), 4 slots
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const fort = (provinceId) => ({ provinceId, building: FORT_ID });

function ok(state, type, payload, time = state.time) {
  const r = engine.applyOrder(state, order("player_1", type, payload), time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}

function no(state, type, payload, code) {
  const r = engine.applyOrder(state, order("player_1", type, payload), state.time);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  assert.equal(r.code, code, r.reason);
}

/** West with plenty of everything. */
function rich() {
  const s = structuredClone(fresh());
  s.realms.west.resources = { gold: 10_000, grain: 10_000, timber: 10_000, iron: 10_000, horses: 1000 };
  return s;
}

test("fort cost, time and food match tools/maplib.py on every Europe province and level", async () => {
  const mf = await loadMapFiles("europe", "1200");
  const eu = buildWorld(rules, mf.map, mf.scenario);
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import load_json, fort_level_cost, fort_level_hours, food_max_days, B",
    "m = load_json('map/europe/map.json')",
    "n = len(B['fortifications']['levels'])",
    "out = {p['id']: [[fort_level_cost(l, p), fort_level_hours(l, p), fort_level_hours(l, p, True)] for l in range(1, n + 1)] for p in m['provinces']}",
    "food = [[food_max_days(l, {'granary': g}) for g in range(3)] for l in range(n + 1)]",
    "print(json.dumps({'p': out, 'food': food}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const want = JSON.parse(py.stdout);
  for (const pid of eu.provinceIds) {
    const p = eu.provinces[pid];
    want.p[pid].forEach(([cost, h, hw], i) => {
      const lvl = i + 1;
      assert.deepEqual(fortLevelCost(B, T, lvl, p), cost, `${pid} ${lvl} cost`);
      const js = fortLevelHours(B, T, lvl, p);
      assert.ok(Math.abs(js - h) <= 0.05 + 1e-9, `${pid} ${lvl} hours`);
      assert.ok(Math.abs(js * winterTimeMultiplier(B, T, p.climate) - hw) <= 0.05 + 1e-9, `${pid} ${lvl} winter hours`);
    });
  }
  want.food.forEach((row, lvl) => row.forEach((d, g) => assert.ok(near(foodMaxDays(B, lvl, { granary: g }), d), `food ${lvl} ${g}`)));
  assert.deepEqual(fortLevelCost(B, T, 3, { terrain: "mountains" }), { gold: 525, timber: 126, iron: 84 });
  assert.ok(near(fortLevelHours(B, T, 3, { terrain: "mountains" }), 24 * 1.4));
});

test("the next fort level is built through the queue, uses no slot and adds the new walls and food", () => {
  let s = fresh();
  s = ok(s, "Build", fort(G));
  const [job] = s.provinces[G].construction;
  assert.equal(job.level, 2);
  assert.deepEqual(job.paid, { gold: 150, timber: 150 }); // forest ×1.0
  assert.equal(job.finishAt, hours(12));
  assert.equal(usedSlots(B, s.provinces[G]), 0);
  s = structuredClone(s);
  s.realms.west.resources.timber += 200; // enough for all three
  // Three buildings queued behind it take three slots; the fort takes none.
  for (const b of ["lumber_camp", "market_town", "church"]) s = ok(s, "Build", { provinceId: G, building: b });
  assert.equal(usedSlots(B, s.provinces[G]), 3);
  assert.equal(provinceSlots(B, world.provinces[G], false), 4);
  const done = engine.advanceTo(s, hours(12));
  assert.equal(done.provinces[G].fortLevel, 2);
  assert.equal(done.provinces[G].fortHp, fortHp(rules, 2, "forest"));
  assert.equal(done.provinces[G].food, 2);
  const ev = done.events.filter((e) => e.type === "BuildingCompleted").at(-1);
  assert.deepEqual([ev.payload.building, ev.payload.level], [FORT_ID, 2]);
});

test("upgrading a damaged fort adds the new stone but keeps the damage", () => {
  const s = structuredClone(ok(fresh(), "Build", fort(G)));
  s.provinces[G].fortHp = 1000; // Palisade full is 4000
  const done = engine.advanceTo(s, hours(12));
  // 71 ticks of Palisade repair while building, the new stone at 12 h, then that tick's repair
  // at the Motte-and-Bailey rate (scheduled events come before the tick at equal times).
  const [f1, f2] = [fortHp(rules, 1, "forest"), fortHp(rules, 2, "forest")];
  const expected = 1000 + f1 * 0.02 * (71 / 6) + (f2 - f1) + f2 * 0.02 / 6;
  assert.ok(near(done.provinces[G].fortHp, expected), `${done.provinces[G].fortHp} vs ${expected}`);
});

test("the ladder: one level at a time up to Concentric Castle; forts can't be demolished", () => {
  let s = rich();
  for (let i = 0; i < 3; i++) s = ok(s, "Build", fort(G));
  assert.deepEqual(s.provinces[G].construction.map((j) => j.level), [2, 3, 4]);
  no(s, "Build", fort(G), "MaxLevel");
  let w = ok(rich(), "Build", fort(W));
  assert.equal(w.provinces[W].construction[0].level, 4);
  no(w, "Build", fort(W), "MaxLevel");
  no(w, "Demolish", fort(W), "CannotDemolishFort");
  const lvl3 = s.provinces[G].construction[1];
  no(s, "CancelConstruction", { provinceId: G, jobId: lvl3.id }, "LaterLevelQueued");
  const end = engine.advanceTo(s, days(6));
  assert.equal(end.provinces[G].fortLevel, 4);
  assert.equal(end.provinces[G].fortHp, fortHp(rules, 4, "forest"));
  assert.equal(end.provinces[G].food, 6);
  w = engine.advanceTo(w, days(3));
  assert.equal(w.provinces[W].fortLevel, 4);
});

test("fort orders follow the usual checks: resources, owner, enemy army, cancel refund", () => {
  const poor = structuredClone(fresh());
  poor.realms.west.resources.timber = 99;
  no(poor, "Build", fort(G), "NotEnoughResources");
  no(fresh(), "Build", fort("prov_ironhold"), "NotOwner");
  const war = structuredClone(fresh());
  const east = Object.values(war.armies).find((a) => a.owner === "east" && a.role === "field");
  war.armies[east.id].location = G;
  no(war, "Build", fort(G), "ConstructionBlocked");
  const s = ok(fresh(), "Build", fort(G));
  const c = ok(s, "CancelConstruction", { provinceId: G, jobId: s.provinces[G].construction[0].id });
  assert.equal(c.realms.west.resources.timber, s.realms.west.resources.timber + 150 * 0.75);
  assert.equal(c.provinces[G].fortLevel, 1);
});

test("damaged walls repair 2% of full HP per hour up to full, minors' forts too", () => {
  const s = structuredClone(fresh());
  const full = fortHp(rules, 3, "plains");
  s.provinces[W].fortHp = full * 0.5;
  s.provinces.prov_fenmoor.fortHp = 0;
  const s1 = engine.advanceTo(s, hours(10));
  assert.ok(near(s1.provinces[W].fortHp, full * 0.7));
  assert.ok(near(s1.provinces.prov_fenmoor.fortHp, fortHp(rules, 2, "marsh") * 0.2));
  assert.equal(engine.advanceTo(s, days(2)).provinces[W].fortHp, full);
});

test("food refills one day every 6 hours up to the fort's stock; a Granary raises the stock", () => {
  const s = structuredClone(fresh());
  s.provinces[W].food = 0;
  assert.ok(near(engine.advanceTo(s, hours(9)).provinces[W].food, 1.5));
  assert.ok(near(engine.advanceTo(s, days(1)).provinces[W].food, 4)); // Stone Keep: 4 days
  let g = ok(fresh(), "Build", { provinceId: W, building: "granary" });
  g = engine.advanceTo(g, days(1));
  assert.equal(g.provinces[W].buildings.granary, 1);
  assert.equal(g.provinces[W].food, 6); // ×1.5
  assert.equal(g.provinces.prov_highcrag.food, 0, "no fort, no food");
});

test("forts are the same in one jump as in many small steps", () => {
  const s0 = structuredClone(ok(ok(rich(), "Build", fort(G)), "Build", fort(G)));
  s0.provinces[W].fortHp = 100;
  s0.provinces[W].food = 0;
  const jumped = engine.advanceTo(s0, days(3));
  let stepped = s0;
  for (let t = hours(1); t <= days(3); t += hours(1)) stepped = engine.advanceTo(stepped, t);
  assert.deepEqual(stepped, jumped);
  assert.equal(jumped.provinces[G].fortLevel, 3);
});
