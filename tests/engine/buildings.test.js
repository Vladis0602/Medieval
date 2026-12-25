// Buildings and construction (M4, GDD §7, D-086): slots, placement, cost and time per level (with
// parity against tools/maplib.py), the winter-aware finish time, and the Build, Demolish and
// CancelConstruction orders with their queue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createEngine, buildWorld, provinceSlots, placementOk, levelCost, levelHours, winterTimeMultiplier, finishTime,
  usedSlots, paybackHours, days, hours,
} from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const B = rules.buildings;
const T = rules.terrain;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const W = "prov_westmarch"; // west capital: plains, river (7 slots); market_town 1 + training_grounds 1
const G = "prov_greenwood"; // west: forest, timber, no features (4 slots)

/** Apply an order that must be accepted; returns the new state. */
function ok(state, type, payload, time = state.time) {
  const r = engine.applyOrder(state, order("player_1", type, payload), time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}

/** Apply an order that must be rejected with `code`; checks nothing else changed. */
function no(state, type, payload, code) {
  const r = engine.applyOrder(state, order("player_1", type, payload), state.time);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  assert.equal(r.code, code, r.reason);
  assert.deepEqual(r.state, state);
}

const lastEvent = (s, type) => s.events.filter((e) => e.type === type).at(-1);

test("slots, placement, cost and time match tools/maplib.py on every Europe province and building level", async () => {
  const mf = await loadMapFiles("europe", "1200");
  const eu = buildWorld(rules, mf.map, mf.scenario);
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import load_json, slots, placement_ok, level_cost, level_hours, B",
    "m = load_json('map/europe/map.json')",
    "out = {}",
    "for p in m['provinces']:",
    "    r = {'slots': [slots(p, False), slots(p, True)], 'b': {}}",
    "    for bid, b in B['buildings'].items():",
    "        r['b'][bid] = {'ok': placement_ok(bid, p), 'lv': [[level_cost(bid, n, p), level_hours(bid, n, p), level_hours(bid, n, p, True)] for n in range(1, b['maxLevel'] + 1)]}",
    "    out[p['id']] = r",
    "print(json.dumps(out))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8", maxBuffer: 64 << 20 });
  assert.equal(py.status, 0, py.stderr);
  const want = JSON.parse(py.stdout);
  let n = 0;
  for (const pid of eu.provinceIds) {
    const p = eu.provinces[pid];
    assert.deepEqual([provinceSlots(B, p, false), provinceSlots(B, p, true)], want[pid].slots, `${pid} slots`);
    for (const [bid, def] of Object.entries(B.buildings)) {
      assert.equal(placementOk(B, T, bid, p), want[pid].b[bid].ok, `${pid} ${bid} placement`);
      for (let lv = 1; lv <= def.maxLevel; lv++) {
        const [cost, h, hw] = want[pid].b[bid].lv[lv - 1];
        assert.deepEqual(levelCost(B, T, bid, lv, p), cost, `${pid} ${bid} ${lv} cost`);
        const js = levelHours(B, T, bid, lv, p);
        assert.ok(Math.abs(js - h) <= 0.05 + 1e-9, `${pid} ${bid} ${lv} hours ${js} vs ${h}`);
        assert.ok(Math.abs(js * winterTimeMultiplier(B, T, p.climate) - hw) <= 0.05 + 1e-9, `${pid} ${bid} ${lv} winter hours`);
        n += 1;
      }
    }
  }
  assert.ok(n > 73 * 30);
});

test("finishTime: normal pace outside winter, slower inside it, exact across the season change", () => {
  const winterStart = days(3 * T.seasons.lengthDays); // spring start: winter is the 4th season
  assert.equal(winterTimeMultiplier(B, T, "continental"), 1.5);
  assert.equal(winterTimeMultiplier(B, T, "northern"), 1.75);
  assert.equal(winterTimeMultiplier(B, T, "mediterranean"), 1.25);
  assert.equal(finishTime(T, hours(5), 4, 1.5, "spring"), hours(9));
  assert.equal(finishTime(T, winterStart, 4, 1.5, "spring"), winterStart + hours(6));
  // 2 h before winter: 2 h of work done at the normal pace, the other 2 h take 3 h.
  assert.equal(finishTime(T, winterStart - hours(2), 4, 1.5, "spring"), winterStart + hours(3));
  // 2 h before spring: 2 h at winter pace (1.333 h of work), the rest (2.667 h) at the normal pace.
  const springStart = days(4 * T.seasons.lengthDays);
  const viaSpring = finishTime(T, springStart - hours(2), 4, 1.5, "spring");
  assert.ok(Math.abs(viaSpring - (springStart + (4 - 2 / 1.5) * MS_PER_HOUR)) <= 1, `${viaSpring}`);
  // A scenario that starts in winter is slow from the first hour.
  assert.equal(finishTime(T, 0, 4, 1.5, "winter"), hours(6));
});

test("Build pays the full cost, starts at once and completes at its finish time", () => {
  const s0 = fresh();
  const s1 = ok(s0, "Build", { provinceId: G, building: "lumber_camp" });
  const cost = levelCost(B, T, "lumber_camp", 1, world.provinces[G]);
  assert.deepEqual(cost, { gold: 105, grain: 30 });
  assert.equal(s1.realms.west.resources.gold, s0.realms.west.resources.gold - 105);
  assert.equal(s1.realms.west.resources.grain, s0.realms.west.resources.grain - 30);
  const [job] = s1.provinces[G].construction;
  assert.equal(job.kind, "build");
  assert.equal(job.level, 1);
  assert.equal(job.startedAt, 0);
  assert.equal(job.finishAt, hours(6)); // forest: ×1.0
  assert.deepEqual(lastEvent(s1, "ConstructionQueued").payload.cost, cost);
  assert.equal(lastEvent(s1, "ConstructionStarted").payload.finishAt, hours(6));
  const before = engine.advanceTo(s1, hours(6) - 1);
  assert.equal(before.provinces[G].buildings.lumber_camp, undefined);
  const done = engine.advanceTo(s1, hours(6));
  assert.equal(done.provinces[G].buildings.lumber_camp, 1);
  assert.deepEqual(done.provinces[G].construction, []);
  assert.equal(lastEvent(done, "BuildingCompleted").payload.level, 1);
});

test("level costs and times grow per level; hills and winter make them longer", () => {
  const hills = { terrain: "hills" };
  assert.deepEqual(levelCost(B, T, "mine", 1, hills), { gold: 138, timber: 63 });
  assert.deepEqual(levelCost(B, T, "mine", 2, hills), { gold: 221, timber: 101 });
  assert.ok(Math.abs(levelHours(B, T, "mine", 2, hills) - 9 * 1.4 * 1.15) < 1e-9);
  // Level 2 queued behind level 1 is the level-2 price.
  let s = ok(fresh(), "Build", { provinceId: W, building: "farmland" });
  s = ok(s, "Build", { provinceId: W, building: "farmland" });
  assert.deepEqual(s.provinces[W].construction.map((j) => [j.level, j.paid]), [
    [1, { gold: 100, timber: 55 }], [2, { gold: 160, timber: 88 }],
  ]);
  // A build that starts 1 h before winter finishes later than one that starts in summer.
  const winterStart = days(3 * T.seasons.lengthDays);
  const before = structuredClone(engine.advanceTo(fresh(), winterStart - hours(1)));
  before.realms.west.resources = { gold: 5000, grain: 5000, timber: 5000, iron: 5000, horses: 500 }; // upkeep emptied the treasury
  const late = ok(before, "Build", { provinceId: W, building: "market_town" });
  const job = late.provinces[W].construction[0];
  const pace = winterTimeMultiplier(B, T, world.provinces[W].climate);
  assert.equal(job.level, 2);
  const work = levelHours(B, T, "market_town", 2, world.provinces[W]);
  assert.equal(job.finishAt, Math.ceil(winterStart + (work - 1) * pace * MS_PER_HOUR));
});

test("the queue holds 1 active + 3 waiting; jobs run one after another", () => {
  let s = fresh();
  for (const b of ["lumber_camp", "market_town", "church", "granary"]) s = ok(s, "Build", { provinceId: G, building: b });
  const q = s.provinces[G].construction;
  assert.equal(q.length, 4);
  assert.deepEqual(q.map((j) => j.startedAt !== null), [true, false, false, false]);
  no(s, "Build", { provinceId: G, building: "road" }, "QueueFull");
  // The second job starts when the first finishes, and so on.
  const s2 = engine.advanceTo(s, hours(6));
  const next = s2.provinces[G].construction[0];
  assert.equal(next.building, "market_town");
  assert.equal(next.startedAt, hours(6));
  assert.equal(next.finishAt, hours(6 + 12));
  const end = engine.advanceTo(s, days(2));
  assert.deepEqual(end.provinces[G].buildings, { lumber_camp: 1, market_town: 1, church: 1, granary: 1 });
  assert.deepEqual(end.provinces[G].construction, []);
  // Another province has its own queue.
  ok(s, "Build", { provinceId: W, building: "road" });
});

test("slots: each building type takes one, queued types reserve theirs, roads take none", () => {
  let s = fresh();
  assert.equal(provinceSlots(B, world.provinces[G], false), 4);
  assert.equal(provinceSlots(B, world.provinces[W], true), 7); // plains 5 + river + capital
  for (const b of ["lumber_camp", "market_town", "church", "granary"]) s = ok(s, "Build", { provinceId: G, building: b });
  s = engine.advanceTo(s, days(2));
  assert.equal(usedSlots(B, s.provinces[G]), 4);
  no(s, "Build", { provinceId: G, building: "trading_post" }, "NoFreeSlot");
  s = ok(s, "Build", { provinceId: G, building: "road" }); // exempt
  s = ok(s, "Build", { provinceId: G, building: "market_town" }); // a higher level needs no new slot
  assert.equal(s.provinces[G].construction.at(-1).level, 2);
  assert.equal(usedSlots(B, s.provinces[G]), 4);
});

test("max level counts queued levels; placement follows terrain and features", () => {
  let s = fresh();
  s = ok(s, "Build", { provinceId: G, building: "church" });
  s = ok(s, "Build", { provinceId: G, building: "church" });
  no(s, "Build", { provinceId: G, building: "church" }, "MaxLevel");
  const f = fresh();
  no(f, "Build", { provinceId: G, building: "farmland" }, "PlacementNotAllowed"); // forest grain ×0.6, timber province
  no(f, "Build", { provinceId: G, building: "mine" }, "PlacementNotAllowed");
  no(f, "Build", { provinceId: G, building: "port" }, "PlacementNotAllowed"); // not coastal
  ok(f, "Build", { provinceId: W, building: "farmland" }); // plains grain ×1.5
});

test("Build is refused without resources, outside your realm, or for unknown things", () => {
  const s = structuredClone(fresh());
  s.realms.west.resources.timber = 34;
  no(s, "Build", { provinceId: W, building: "farmland" }, "NotEnoughResources"); // needs 35 timber
  const f = fresh();
  no(f, "Build", { provinceId: "prov_ironhold", building: "church" }, "NotOwner");
  no(f, "Build", { provinceId: "prov_fenmoor", building: "church" }, "NotOwner"); // a minor's
  no(f, "Build", { provinceId: "prov_nowhere", building: "church" }, "UnknownProvince");
  no(f, "Build", { provinceId: "__proto__", building: "church" }, "UnknownProvince");
  no(f, "Build", { provinceId: W, building: "castle" }, "UnknownBuilding");
  no(f, "Build", { provinceId: W, building: "constructor" }, "UnknownBuilding");
  no(f, "Build", { provinceId: W }, "BadPayload");
  no(f, "Build", { provinceId: W, building: "church", level: 2 }, "BadPayload");
});

test("an enemy army in the province blocks new construction; an army at peace does not", () => {
  const s = structuredClone(fresh());
  const eastArmy = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
  s.armies[eastArmy.id].location = G;
  no(s, "Build", { provinceId: G, building: "church" }, "ConstructionBlocked");
  ok(s, "Build", { provinceId: W, building: "church" });
  const peace = structuredClone(s);
  peace.relations = {};
  ok(peace, "Build", { provinceId: G, building: "church" });
});

test("an enemy army on the road blocks construction only on its side of the border (D-149)", () => {
  const s = structuredClone(fresh());
  const army = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
  const leaving = (fromFrac) => {
    const x = structuredClone(s);
    const leg = { a: G, b: "prov_fenmoor", fromFrac, toFrac: 1, startAt: x.time, endAt: x.time + hours(10) };
    Object.assign(x.armies[army.id], { location: G, move: { dest: "prov_fenmoor", path: [], point: null, leg, scheduleId: null } });
    return x;
  };
  no(leaving(0.2), "Build", { provinceId: G, building: "church" }, "ConstructionBlocked");
  ok(leaving(0.7), "Build", { provinceId: G, building: "church" });
});

test("cancel: a waiting job refunds everything, the active one 75% and the next one starts", () => {
  let s = fresh();
  s = ok(s, "Build", { provinceId: G, building: "lumber_camp" }); // 105 gold, 30 grain
  s = ok(s, "Build", { provinceId: G, building: "church" }); // 105 gold, 45 timber
  const [active, waiting] = s.provinces[G].construction;
  const later = engine.advanceTo(s, hours(1));
  const c1 = ok(later, "CancelConstruction", { provinceId: G, jobId: waiting.id });
  assert.equal(c1.realms.west.resources.gold, later.realms.west.resources.gold + 105);
  assert.equal(c1.realms.west.resources.timber, later.realms.west.resources.timber + 45);
  assert.deepEqual(lastEvent(c1, "ConstructionCancelled").payload.refund, { gold: 105, timber: 45 });
  const c2 = ok(later, "CancelConstruction", { provinceId: G, jobId: active.id });
  assert.equal(c2.realms.west.resources.gold, later.realms.west.resources.gold + 105 * 0.75);
  assert.equal(c2.realms.west.resources.grain, later.realms.west.resources.grain + 30 * 0.75);
  const [next] = c2.provinces[G].construction;
  assert.equal(next.id, waiting.id);
  assert.equal(next.startedAt, hours(1));
  assert.equal(next.finishAt, hours(1 + 12));
  assert.ok(!c2.scheduled.some((x) => x.payload.jobId === active.id), "the cancelled job's end is unscheduled");
  const end = engine.advanceTo(c2, days(1));
  assert.deepEqual(end.provinces[G].buildings, { church: 1 });
  no(later, "CancelConstruction", { provinceId: G, jobId: "job_99" }, "UnknownJob");
  no(later, "CancelConstruction", { provinceId: "prov_ironhold", jobId: active.id }, "NotOwner");
});

test("cancel refuses a level while a higher level of the same building waits behind it", () => {
  let s = ok(fresh(), "Build", { provinceId: W, building: "farmland" });
  s = ok(s, "Build", { provinceId: W, building: "farmland" });
  const [l1, l2] = s.provinces[W].construction;
  no(s, "CancelConstruction", { provinceId: W, jobId: l1.id }, "LaterLevelQueued");
  s = ok(s, "CancelConstruction", { provinceId: W, jobId: l2.id });
  ok(s, "CancelConstruction", { provinceId: W, jobId: l1.id });
});

test("demolish takes 1 h, refunds nothing and frees the slot", () => {
  let s = fresh();
  for (const b of ["lumber_camp", "market_town", "church", "granary"]) s = ok(s, "Build", { provinceId: G, building: b });
  s = engine.advanceTo(s, days(2));
  const res = structuredClone(s.realms.west.resources);
  no(s, "Demolish", { provinceId: G, building: "trading_post" }, "NotBuilt");
  s = ok(s, "Demolish", { provinceId: G, building: "church" });
  assert.deepEqual(s.realms.west.resources, res);
  no(s, "Build", { provinceId: G, building: "church" }, "DemolishPending");
  no(s, "Build", { provinceId: G, building: "trading_post" }, "NoFreeSlot"); // freed only when done
  const job = s.provinces[G].construction[0];
  assert.equal(job.finishAt, s.time + hours(B.construction.demolishHours));
  s = engine.advanceTo(s, job.finishAt);
  assert.equal(s.provinces[G].buildings.church, undefined);
  assert.equal(lastEvent(s, "BuildingDemolished").payload.building, "church");
  ok(s, "Build", { provinceId: G, building: "trading_post" });
});

test("demolish is refused while that building has construction queued", () => {
  let s = ok(fresh(), "Build", { provinceId: W, building: "market_town" }); // capital already has level 1
  no(s, "Demolish", { provinceId: W, building: "market_town" }, "BuildingQueued");
  ok(s, "Demolish", { provinceId: W, building: "training_grounds" });
});

test("construction is deterministic and one jump equals many small steps", () => {
  const play = () => {
    let n = 0;
    const ok = (state, type, payload, time = state.time) => {
      const r = engine.applyOrder(state, { orderId: `d_${(n += 1)}`, playerId: "player_1", issuedAt: 0, type, payload }, time);
      assert.equal(r.ok, true, r.reason);
      return r.state;
    };
    let s = fresh();
    s = ok(s, "Build", { provinceId: G, building: "lumber_camp" });
    s = ok(s, "Build", { provinceId: G, building: "lumber_camp" });
    s = ok(s, "Build", { provinceId: W, building: "farmland" }, hours(3));
    s = ok(s, "Demolish", { provinceId: W, building: "training_grounds" }, hours(5));
    return s;
  };
  const a = play();
  const b = play();
  assert.deepEqual(a, b);
  const jumped = engine.advanceTo(a, days(25)); // across the start of winter
  let stepped = a;
  for (let t = a.time + hours(2); t <= days(25); t += hours(2)) stepped = engine.advanceTo(stepped, t);
  stepped = engine.advanceTo(stepped, days(25));
  assert.deepEqual(stepped, jumped);
  assert.deepEqual(jumped.provinces[G].buildings, { lumber_camp: 2 });
  assert.deepEqual(jumped.provinces[W].buildings, { market_town: 1, farmland: 1 });
});

test("checkOrder answers like applyOrder without changing anything", () => {
  const s = fresh();
  const frozen = structuredClone(s);
  const probe = (type, payload) => engine.checkOrder(s, { orderId: "probe", playerId: "player_1", issuedAt: 0, type, payload });
  assert.equal(probe("Build", { provinceId: G, building: "lumber_camp" }), null);
  assert.equal(probe("Build", { provinceId: G, building: "farmland" }).code, "PlacementNotAllowed");
  assert.equal(probe("Build", { provinceId: "prov_ironhold", building: "church" }).code, "NotOwner");
  assert.equal(probe("Teleport", {}).code, "UnknownOrderType");
  assert.deepEqual(s, frozen);
  // The probe id is not used up: the same order id can still be applied.
  const r = engine.applyOrder(s, { orderId: "probe", playerId: "player_1", issuedAt: 0, type: "Build", payload: { provinceId: G, building: "lumber_camp" } }, 0);
  assert.equal(r.ok, true);
});

test("payback hours match maplib.payback_hours on every Europe province and economy building", async () => {
  const mf = await loadMapFiles("europe", "1200");
  const eu = buildWorld(rules, mf.map, mf.scenario);
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import load_json, payback_hours, B",
    "m = load_json('map/europe/map.json')",
    "out = {p['id']: {bid: [payback_hours(bid, n, p) for n in range(1, b['maxLevel'] + 1)] for bid, b in B['buildings'].items() if b['effects'].get('productionPct')} for p in m['provinces']}",
    "print(json.dumps(out).replace('Infinity', '-1'))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const want = JSON.parse(py.stdout);
  let n = 0;
  for (const pid of eu.provinceIds) {
    for (const [bid, levels] of Object.entries(want[pid])) {
      levels.forEach((h, i) => {
        const js = paybackHours(rules, eu.provinces[pid], bid, i + 1);
        if (h === -1) assert.equal(js, Infinity, `${pid} ${bid}`);
        else assert.ok(Math.abs(js - h) <= 0.01 * h + 1e-9, `${pid} ${bid} ${i + 1}: ${js} vs ${h}`); // maplib rounds output to 0.01
        n += 1;
      });
    }
  }
  assert.ok(n > 73 * 5);
  assert.equal(paybackHours(rules, eu.provinces.prov_paris, "church", 1), null);
  const p = eu.provinces.prov_paris;
  assert.ok(Math.abs(paybackHours(rules, p, "farmland", 1, 50) - 2 * paybackHours(rules, p, "farmland", 1)) < 1e-9, "half morale, twice as long");
});
