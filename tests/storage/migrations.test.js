// Save migrations (CLAUDE.md rule 11): an older state is brought up to SCHEMA_VERSION.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migrate, MIGRATIONS } from "../../storage/migrations/index.js";
import { createEngine, SCHEMA_VERSION, hours } from "../../engine/index.js";
import { rules, testSetup } from "../helpers.js";

const engine = createEngine(rules);

/** A migration doesn't read the rules: levy pools (v9) start empty and regrow in play. */
function emptyPools(state) {
  const s = structuredClone(state);
  for (const p of Object.values(s.provinces)) p.levyPool = 0;
  return s;
}

/** A v1 state as M1/M2 created it (no relations). */
function v1State() {
  const { relations, ...rest } = engine.createState(testSetup);
  return { ...rest, schemaVersion: 1 };
}

test("there is a migration step for every older version", () => {
  for (let v = 1; v < SCHEMA_VERSION; v++) assert.equal(typeof MIGRATIONS[v], "function", `missing v${v} → v${v + 1}`);
});

test("v1 → v2 adds relations (everyone at peace) and the engine accepts the result", () => {
  const old = v1State();
  const s = migrate(old);
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(s.relations, {});
  assert.equal(old.schemaVersion, 1, "input unchanged");
  const now = engine.createState(testSetup);
  for (const r of Object.values(now.realms)) Object.assign(r, { deeds: [], leftAlliance: null, trust: 50, taxes: { level: "normal", since: null } }); // v13, v15, v21 (createGame gives them)
  assert.deepEqual(s, now, "same as a fresh state");
  assert.equal(engine.advanceTo(s, hours(1)).tick, 6);
  assert.throws(() => engine.advanceTo(old, hours(1)), /migrate it first/);
});

test("current states pass through; unknown versions are refused", () => {
  const s = engine.createState(testSetup);
  assert.deepEqual(migrate(s), s);
  assert.throws(() => migrate({ ...s, schemaVersion: SCHEMA_VERSION + 1 }), /newer than this game/);
  assert.throws(() => migrate({ ...s, schemaVersion: 0 }), /no valid schemaVersion/);
  assert.throws(() => migrate({}), /no valid schemaVersion/);
});

test("v2 → v3 gives every province an empty construction list and food stock, and realms upkeepUnpaid", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const world = buildWorld(rules, files.map, files.scenario);
  const eng = createEngine(rules, { world });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v2 = structuredClone(fresh);
  v2.schemaVersion = 2;
  for (const p of Object.values(v2.provinces)) { delete p.construction; delete p.food; delete p.recruitment; }
  for (const r of Object.values(v2.realms)) delete r.upkeepUnpaid;
  const s = migrate(v2);
  const expected = structuredClone(fresh);
  for (const p of Object.values(expected.provinces)) p.food = 0; // refills in play (engine/forts.js)
  assert.deepEqual(s, expected);
  assert.ok(!("construction" in v2.provinces.prov_westmarch), "input unchanged");
});

test("v3 → v4 gives every province an empty recruitment list and every army move: null", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v3 = structuredClone(fresh);
  v3.schemaVersion = 3;
  for (const p of Object.values(v3.provinces)) delete p.recruitment;
  for (const a of Object.values(v3.armies)) delete a.move;
  assert.deepEqual(migrate(v3), fresh);
  assert.ok(!("recruitment" in v3.provinces.prov_westmarch), "input unchanged");
});

test("v4 → v5 adds an empty battle list and road: null on every army", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v4 = structuredClone(fresh);
  v4.schemaVersion = 4;
  delete v4.battles;
  for (const a of Object.values(v4.armies)) delete a.road;
  assert.deepEqual(migrate(v4), fresh, "battles: {}, and every army gets road: null (D-097)");
  assert.ok(!("battles" in v4), "input unchanged");
});

test("v5 → v6 gives every province occupation: null, no penalties and no capture choice", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v5 = structuredClone(fresh);
  v5.schemaVersion = 5;
  for (const p of Object.values(v5.provinces)) { delete p.occupation; delete p.penalties; delete p.captureChoice; }
  assert.deepEqual(migrate(v5), fresh, "D-098");
  assert.ok(!("occupation" in v5.provinces.prov_westmarch), "input unchanged");
});

test("v6 → v7 gives every army raiding: false and every province raid: null", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v6 = structuredClone(fresh);
  v6.schemaVersion = 6;
  for (const p of Object.values(v6.provinces)) delete p.raid;
  for (const a of Object.values(v6.armies)) delete a.raiding;
  assert.deepEqual(migrate(v6), fresh, "D-099");
  assert.ok(!("raid" in v6.provinces.prov_westmarch), "input unchanged");
});

test("v7 → v8 gives every army standing: null (no standing order)", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v7 = structuredClone(fresh);
  v7.schemaVersion = 7;
  for (const a of Object.values(v7.armies)) delete a.standing;
  assert.deepEqual(migrate(v7), fresh, "D-102");
  assert.ok(!("standing" in v7.armies.army_1), "input unchanged");
});

test("v8 → v9 gives every province an empty levy pool and muster list, and every army homes: {}", async () => {
  const { loadMapFiles } = await import("../../host/loadGame.js");
  const { buildWorld } = await import("../../engine/index.js");
  const { FIXTURE_MAPS } = await import("../helpers.js");
  const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  const eng = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
  const fresh = emptyPools(eng.createGame({ gameSeed: 3, years: 1 }));
  const v8 = structuredClone(fresh);
  v8.schemaVersion = 8;
  for (const p of Object.values(v8.provinces)) { delete p.levyPool; delete p.muster; delete p.foraged; }
  for (const a of Object.values(v8.armies)) delete a.homes;
  const s = migrate(v8);
  assert.deepEqual(s, fresh);
  assert.ok(!("levyPool" in v8.provinces.prov_westmarch), "input unchanged");
  assert.ok(eng.advanceTo(s, hours(24)).provinces.prov_greenwood.levyPool > 0, "pools regrow in play");
});

test("v9 → v10 gives every province foraged: {}", () => {
  const v9 = { ...engine.createState(testSetup), schemaVersion: 9, provinces: { prov_a: { id: "prov_a", morale: 50 } } };
  assert.deepEqual(migrate(v9).provinces.prov_a, { id: "prov_a", morale: 50, foraged: {}, ruins: {}, garrisonDue: null, borderForts: {}, construction: [], slipway: [], conquest: null });
  assert.ok(!("foraged" in v9.provinces.prov_a), "input unchanged");
});
test("v29 → v30: land taken before is at rest (D-289)", () => {
  const v29 = { schemaVersion: 29, provinces: { a: { id: "a", morale: 50 } }, fleets: { f: { id: "f", at: "a" } } };
  assert.deepEqual(MIGRATIONS[29](v29), { schemaVersion: 30, provinces: { a: { id: "a", morale: 50, conquest: null } }, fleets: { f: { id: "f", at: "a", port: null } } });
  assert.ok(!("conquest" in v29.provinces.a));
});

test("v10 → v11: sieges go on as blockades, battles are not assaults", () => {
  const occupation = { realm: "east", since: 0, holdSince: null, starving: { units: { levy_spearmen: 3 }, lost: 0.2 } };
  const v10 = { ...engine.createState(testSetup), schemaVersion: 10, provinces: { prov_a: { id: "prov_a", occupation }, prov_b: { id: "prov_b", occupation: null } }, battles: { battle_1: { id: "battle_1" } } };
  const s = migrate(v10);
  assert.deepEqual(s.provinces.prov_a.occupation, { ...occupation, starving: { lost: 0.2 }, stance: "blockade", works: [], salliedAt: null });
  assert.equal(s.provinces.prov_b.occupation, null);
  assert.equal(s.battles.battle_1.assault, null);
  assert.ok(!("stance" in occupation), "input unchanged");
});

test("v11 → v12: a siege under way has no engines being built and no sally yet; armies blockade", () => {
  const v11 = { ...engine.createState(testSetup), schemaVersion: 11, armies: { army_1: { id: "army_1" } }, provinces: { prov_a: { id: "prov_a", occupation: { realm: "east" } }, prov_b: { id: "prov_b", occupation: null } } };
  const s = migrate(v11);
  assert.deepEqual(s.provinces.prov_a.occupation, { realm: "east", works: [], salliedAt: null });
  assert.deepEqual(s.armies.army_1, { id: "army_1", siegeOrder: "blockade", wait: null, forced: false, lost: {}, pack: false });
  assert.equal(s.provinces.prov_b.occupation, null);
  assert.ok(!("works" in v11.provinces.prov_a.occupation), "input unchanged");
});

test("v12 → v13: nobody is riding to an army yet, no wins count, battles carry on (D-129, D-130)", () => {
  const v12 = { ...engine.createState(testSetup), schemaVersion: 12, characters: { char_1: { id: "char_1", name: "A", armyId: null } }, battles: { b: { id: "b", combat: { round: 1, sides: { a: { martial: 5 }, b: { martial: null } } } } } };
  assert.deepEqual(migrate(v12).battles.b.combat.sides, { a: { martial: 5, effects: {} }, b: { martial: null, effects: {} } });
  assert.deepEqual(migrate(v12).characters, { char_1: { id: "char_1", name: "A", armyId: null, travel: null, captivity: null, wins: 0 } });
  for (const r of Object.values(migrate(v12).realms)) assert.deepEqual(r.deeds, []);
});

test("v13 → v14: no alliances yet, wars go on (D-138)", () => {
  const v13 = { ...engine.createState(testSetup), schemaVersion: 13, relations: { "a|b": { status: "war", since: 5 } } };
  delete v13.alliances;
  const s = migrate(v13);
  assert.deepEqual([s.alliances, s.relations], [{}, { "a|b": { status: "war", since: 5, attacker: null } }]);
  assert.ok(!("alliances" in v13), "input unchanged");
});

test("v14 → v15: no offers or calls, nobody is leaving an alliance (D-139)", () => {
  const v14 = { ...engine.createState(testSetup), schemaVersion: 14, alliances: { alliance_1: { id: "alliance_1", foundedAt: 1, members: { a: { since: 1 } } } }, relations: { "a|b": { status: "truce", since: 5, until: 9 } } };
  const s = migrate(v14);
  assert.deepEqual([s.proposals, s.calls, s.trades, s.shipments, s.relations], [{}, {}, {}, {}, v14.relations]);
  assert.deepEqual(s.alliances.alliance_1.members.a, { since: 1, leavesAt: null, scheduleId: null, expelVotes: {} });
  for (const r of Object.values(s.realms)) assert.deepEqual([r.leftAlliance, r.trust], [null, 50]);
  assert.deepEqual(v14.alliances.alliance_1.members.a, { since: 1 }, "input unchanged");
});

test("v15 → v16: every player rules his realm himself (D-158)", () => {
  const v15 = { ...engine.createState(testSetup), schemaVersion: 15, players: { p: { id: "p", realmId: "a", kind: "human", status: "active" } } };
  assert.deepEqual(migrate(v15).players.p, { id: "p", realmId: "a", kind: "human", status: "active", steward: null, difficulty: "normal", realmOrders: [] });
  assert.ok(!("steward" in v15.players.p), "input unchanged");
});

test("v16 → v17: older games were played on normal; bots have no difficulty (D-163)", () => {
  const v16 = { ...engine.createState(testSetup), schemaVersion: 16, players: { p: { id: "p", kind: "human" }, b: { id: "b", kind: "bot" } } };
  assert.deepEqual(migrate(v16).players, { p: { id: "p", kind: "human", difficulty: "normal", realmOrders: [] }, b: { id: "b", kind: "bot", difficulty: null, realmOrders: [] } });
  assert.ok(!("difficulty" in v16.players.p), "input unchanged");
});

test("v17 → v18: nobody has standing orders for his realm yet (D-167)", () => {
  const v17 = { schemaVersion: 17, players: { p: { id: "p", realmId: "a", steward: null }, b: { id: "b", realmId: "b", steward: null } } };
  const s = MIGRATIONS[17](v17);
  assert.equal(s.schemaVersion, 18);
  assert.deepEqual(Object.values(s.players).map((p) => p.realmOrders), [[], []]);
  assert.equal(v17.players.p.realmOrders, undefined, "the old state is untouched");
});

test("v19 → v20: older games are played at the classic pace (D-173)", () => {
  const v19 = { schemaVersion: 19, armies: {} };
  assert.deepEqual(MIGRATIONS[19](v19), { schemaVersion: 20, armies: {}, pace: "classic" });
  assert.ok(!("pace" in v19), "the old state is untouched");
});

test("v20 → v21: normal taxes for realms, none for independents; nobody on a forced march (D-176, D-177)", () => {
  const v20 = { schemaVersion: 20, realms: { a: { id: "a", trust: 50 }, minor_b: { id: "minor_b", trust: null } }, armies: { x: { id: "x" } }, players: { p: { id: "p", steward: { personality: "default" } }, q: { id: "q", steward: null } } };
  const s = MIGRATIONS[20](v20);
  assert.equal(s.schemaVersion, 21);
  assert.deepEqual([s.realms.a.taxes, s.realms.minor_b.taxes, s.armies.x.forced], [{ level: "normal", since: null }, null, false]);
  assert.deepEqual([s.players.p.steward.taxes, s.players.q.steward], ["normal", null]);
  assert.ok(!("taxes" in v20.realms.a), "the old state is untouched");
});

test("v21 → v22: armies count as full, nothing lies in ruins, no garrison is on its way (D-179 to D-181)", () => {
  const v21 = { schemaVersion: 21, armies: { x: { id: "x", units: { knights: 0.4 } } }, provinces: { a: { id: "a", construction: [{ id: "job_1", building: "farmland" }] } } };
  assert.deepEqual(MIGRATIONS[21](v21), {
    schemaVersion: 22, armies: { x: { id: "x", units: { knights: 0.4 }, lost: {} } },
    provinces: { a: { id: "a", ruins: {}, garrisonDue: null, construction: [{ id: "job_1", building: "farmland", repair: false }] } },
  });
  assert.ok(!("lost" in v21.armies.x), "the old state is untouched");
});

test("v18 → v19: no army waits to leave (D-171)", () => {
  const v18 = { schemaVersion: 18, armies: { army_1: { id: "army_1", move: null } } };
  const s = MIGRATIONS[18](v18);
  assert.deepEqual([s.schemaVersion, s.armies], [19, { army_1: { id: "army_1", move: null, wait: null } }]);
  assert.ok(!("wait" in v18.armies.army_1), "the old state is untouched");
});

test("v22 → v23: an old sea route was a straight line and must be found anew; land routes stay (D-185)", () => {
  const land = { path: ["a", "b"], sea: [], km: 5, hours: 1, loss: 0 };
  const sea = { ...land, sea: [["a", "b"]] };
  const v22 = { schemaVersion: 22, trades: { x: { id: "x", route: land }, y: { id: "y", route: sea }, z: { id: "z", route: null } } };
  const more = { harbours: [], toll: 0 };
  assert.deepEqual(MIGRATIONS[22](v22), { schemaVersion: 23, trades: { x: { id: "x", route: { ...land, ...more, lanes: [] } }, y: { id: "y", route: { ...sea, ...more, lanes: null } }, z: { id: "z", route: null } } });
  assert.ok(!("lanes" in v22.trades.x.route), "the old state is untouched");
});

test("v23 → v24: no ships yet, and goods under way can't be raided (D-189, D-192)", () => {
  const v23 = { schemaVersion: 23, provinces: { a: { id: "a" } }, shipments: { s: { id: "s" } }, trades: { t: { route: { km: 1 } }, u: { route: null } } };
  assert.deepEqual(MIGRATIONS[23](v23), { schemaVersion: 24, fleets: {}, seaBattles: {}, provinces: { a: { id: "a", slipway: [] } }, shipments: { s: { id: "s", sail: [], raided: [] } }, trades: { t: { route: { km: 1, sail: [] } }, u: { route: null } } });
  assert.deepEqual(v23.provinces, { a: { id: "a" } }, "the old state is untouched");
});

test("v24 → v25: no blockade stands yet (D-195)", () => {
  assert.deepEqual(MIGRATIONS[24]({ schemaVersion: 24, provinces: {} }), { schemaVersion: 25, provinces: {}, blockades: {} });
});

test("v27 → v28: whoever is on a road that is gone from the 1200 map stands in his last town (D-237)", () => {
  const army = (x) => ({ location: "prov_jutland", move: null, wait: null, road: null, forced: false, ...x });
  const leg = { a: "prov_zealand", b: "prov_scania" };
  const v27 = {
    schemaVersion: 27, mapId: "europe",
    armies: {
      onRoad: army({ id: "onRoad", road: { a: "prov_jutland", b: "prov_zealand", f: 0.4 } }),
      later: army({ id: "later", move: { leg, path: ["prov_zealand", "prov_rugen"], point: null, scheduleId: "sch_1" } }),
      waits: army({ id: "waits", wait: { target: { province: "prov_zealand" }, route: ["prov_jutland", "prov_zealand"], scheduleId: "sch_2" } }),
      turnsBack: army({ id: "turnsBack", move: { leg: { a: "prov_jutland", b: "prov_schleswig", fromFrac: 0.2, toFrac: 0 }, path: ["prov_zealand"], point: null, scheduleId: "sch_1" } }),
      fine: army({ id: "fine", move: { leg, path: [], point: null, scheduleId: "sch_3" } }),
    },
    battles: { b1: { id: "b1", road: { a: "prov_rugen", b: "prov_zealand", f: 0.5 } }, b2: { id: "b2", road: null } },
    provinces: {
      prov_croatia: { borderForts: { sea_upper_adriatic: { level: 1, f: 0.4 }, prov_zara: { level: 2, f: 0.4 } }, construction: [] },
      prov_zara: { borderForts: {}, construction: [{ id: "job_1", toward: "sea_lower_adriatic" }, { id: "job_2", toward: null }] },
    },
    scheduled: [{ id: "sch_1" }, { id: "sch_2" }, { id: "sch_3" }, { id: "sch_4", payload: { battleId: "b1" } }, { id: "sch_5", payload: { battleId: "b2" } }],
  };
  const kept = structuredClone(v27);
  const s = MIGRATIONS[27](v27);
  for (const id of ["onRoad", "later", "waits", "turnsBack"]) assert.deepEqual(s.armies[id], army({ id }), id);
  assert.deepEqual(s.armies.fine, v27.armies.fine);
  assert.deepEqual(Object.keys(s.battles), ["b2"]);
  assert.deepEqual(s.scheduled.map((x) => x.id), ["sch_3", "sch_5"]);
  assert.deepEqual(Object.keys(s.provinces.prov_croatia.borderForts).sort(), ["prov_zara", "sea_lower_adriatic"]);
  assert.deepEqual(s.provinces.prov_zara.construction.map((j) => j.toward), ["sea_upper_adriatic", null]);
  assert.deepEqual(v27, kept, "the old state is untouched");
  assert.deepEqual(MIGRATIONS[27]({ schemaVersion: 27, mapId: "tiny" }), { schemaVersion: 28, mapId: "tiny" }, "other maps only change their number");
});

test("v28 → v29: Croatia's shore on the 1200 map lies on the Lower Adriatic (D-241)", () => {
  const army = (x) => ({ move: null, wait: null, road: null, forced: false, ...x });
  const v = (x) => ({ dest: "prov_croatia", at: "sea_upper_adriatic", path: [], leg: null, ...x });
  const v28 = {
    schemaVersion: 28, mapId: "europe", battles: {}, scheduled: [],
    armies: { shore: army({ id: "shore", road: { a: "prov_croatia", b: "sea_upper_adriatic", f: 0.3 } }), other: army({ id: "other", road: { a: "prov_zara", b: "sea_upper_adriatic", f: 0.3 } }) },
    provinces: { prov_croatia: { borderForts: { sea_upper_adriatic: { level: 1, f: 0.4 } }, construction: [{ id: "j", toward: "sea_upper_adriatic" }] } },
    voyages: { a: v({ path: ["sea_upper_adriatic"], at: "prov_venice" }), b: v({ leg: { to: "prov_croatia" } }), c: v({ dest: "prov_zara" }), d: v({}) },
    blockades: { prov_croatia: { zones: ["sea_upper_adriatic"] }, prov_zara: { zones: ["sea_upper_adriatic"] } },
  };
  const kept = structuredClone(v28);
  const s = MIGRATIONS[28](v28);
  assert.equal(s.schemaVersion, 29);
  assert.equal(s.armies.shore.road, null);
  assert.deepEqual(s.armies.other, v28.armies.other);
  assert.deepEqual(s.provinces.prov_croatia, { borderForts: { sea_lower_adriatic: { level: 1, f: 0.4 } }, construction: [{ id: "j", toward: "sea_lower_adriatic" }] });
  assert.deepEqual(Object.values(s.voyages).map((x) => x.path), [["sea_upper_adriatic", "sea_lower_adriatic"], [], [], ["sea_lower_adriatic"]]);
  assert.deepEqual(Object.keys(s.blockades), ["prov_zara"]);
  assert.deepEqual(v28, kept, "the old state is untouched");
  assert.deepEqual(MIGRATIONS[28]({ schemaVersion: 28, mapId: "tiny" }), { schemaVersion: 29, mapId: "tiny" }, "other maps only change their number");
});

test("v35 → v36: older matches had one year (D-308)", () => {
  assert.deepEqual(MIGRATIONS[35]({ schemaVersion: 35, pace: "swift" }), { schemaVersion: 36, pace: "swift", years: 1 });
});

test("v36 → v37: nobody had begun a Great Work (D-310)", () => {
  assert.deepEqual(MIGRATIONS[36]({ schemaVersion: 36, years: 2 }), { schemaVersion: 37, years: 2, greatWorks: {} });
});
