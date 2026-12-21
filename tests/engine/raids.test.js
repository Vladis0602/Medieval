// Raiding the countryside (M5, GDD §7, D-099) on the tiny test map: the Pillage / StopPillage
// stance and its refusals, loot equal to the share the province loses, the production penalty
// lasting after the raid, morale steps with no recovery, seeded building losses (queued work
// spared), raiders not blockading, raids in own land doing nothing, slower raiders, construction
// blocked after a raid, determinism and catch-up.
// West owns Westmarch (capital, fort 3) and Greenwood (fort 1); east owns Ironhold (capital,
// fort 3) and Highcrag (no fort, morale 50); Fenmoor is a minor; west and east are at war.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, hours, minutes, days, provinceProduction, outputFactor, seasonAt,
  armyLinkHours, raidStatus,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const H = hours(1);
const TICK = rules.time.economyTickMs;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", IH = "prov_ironhold", HC = "prov_highcrag";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const PLAYER = { west: "p_west", east: "p_east" };
const R = rules.buildings.raiding;
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

function setup() {
  return structuredClone(engine.createGame({ gameSeed: 11, players: PLAYERS }));
}
function apply(state, realm, type, payload, time = state.time) {
  return engine.applyOrder(state, order(PLAYER[realm], type, payload), time);
}
function ok(state, realm, type, payload) {
  const r = apply(state, realm, type, payload);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function no(state, realm, type, payload, code) {
  const r = apply(state, realm, type, payload);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  assert.equal(r.code, code, r.reason);
}

/** West's army_1 raiding in Highcrag (east, no fort, no garrison), with buildings to lose; east's
 *  field army gone. */
function raidHighcrag(buildings = { farmland: 2, mine: 1, church: 1 }) {
  let s = setup();
  s.armies.army_1.location = HC;
  delete s.armies.army_2;
  s.provinces[HC].buildings = { ...buildings };
  s = ok(s, "west", "Pillage", { armyId: "army_1" });
  return s;
}

test("Pillage and StopPillage switch the stance; refusals", () => {
  let s = setup();
  no(s, "west", "Pillage", { armyId: "army_2" }, "NotOwner");
  no(s, "west", "Pillage", { armyId: "army_4" }, "NotFieldArmy");
  no(s, "west", "Pillage", { armyId: "army_99" }, "UnknownArmy");
  no(s, "west", "StopPillage", { armyId: "army_1" }, "NotRaiding");
  s = ok(s, "west", "Pillage", { armyId: "army_1" });
  assert.equal(s.armies.army_1.raiding, true);
  assert.deepEqual(eventsOf(s, "ArmyRaidStance")[0].payload, { realm: "west", armyId: "army_1", raiding: true, provinceId: WM, inBattle: false });
  no(s, "west", "Pillage", { armyId: "army_1" }, "AlreadyRaiding");
  s = ok(s, "west", "StopPillage", { armyId: "army_1" });
  assert.equal(s.armies.army_1.raiding, false);
});

test("raiding in its own land does nothing", () => {
  let s = ok(setup(), "west", "Pillage", { armyId: "army_1" });
  s = engine.advanceTo(s, hours(13));
  assert.equal(eventsOf(s, "RaidStarted").length, 0);
  assert.equal(s.provinces[WM].raid, null);
});

test("a raid: loot is the share the province loses, the penalty runs, no occupation", () => {
  let s = raidHighcrag();
  const calm = engine.advanceTo(ok(s, "west", "StopPillage", { armyId: "army_1" }), TICK);
  s = engine.advanceTo(s, TICK);
  assert.deepEqual(eventsOf(s, "RaidStarted")[0].payload, { provinceId: HC, realm: "west", owner: "east", armyIds: ["army_1"] });
  assert.equal(eventsOf(s, "OccupationStarted").length, 0, "raiders don't occupy");
  const p = s.provinces[HC];
  assert.deepEqual(p.penalties, [{ source: "raid", pct: R.provinceProductionPenaltyPct, until: TICK + R.penaltyLastsHoursAfter * H }]);
  // What the province would make without the raid, at this tick's morale, times the raiders' share.
  const season = seasonAt(rules.terrain, s.time, world.scenario.startSeason);
  const full = provinceProduction(rules, world.provinces[HC], { season, buildings: p.buildings, morale: p.morale, outputFactor: outputFactor(p, s.time, "raid") });
  const tickHours = TICK / H;
  for (const r of Object.keys(full)) {
    const loot = full[r] * R.lootPctOfProductionPerHour * tickHours;
    assert.ok(near(p.raid.loot[r] ?? 0, loot), `loot ${r}`);
  }
  assert.ok(near(outputFactor(p, s.time), 1 - R.provinceProductionPenaltyPct), "the owner gets the other half");
  for (const r of Object.keys(p.raid.loot)) {
    assert.ok(near(s.realms.west.resources[r] - calm.realms.west.resources[r], p.raid.loot[r]), `the raiders bank the ${r}`);
  }
  s = engine.advanceTo(s, hours(3));
  assert.equal(s.provinces[HC].owner, "east", "a raid never captures");
  assert.equal(s.provinces[HC].occupation, null);
  const st = raidStatus(rules, s, HC);
  assert.equal(st.realm, "west");
  assert.equal(st.nextBuildingAt, R.buildingLevelLostEveryHours * H);
  assert.equal(st.nextMoraleAt, R.moraleStepHours * H);
});

test("every moraleStepHours morale drops, and it doesn't recover while the penalty lasts", () => {
  let s = raidHighcrag();
  s.provinces[HC].morale = 30; // below its target, so it would normally drift up
  s = engine.advanceTo(s, TICK);
  const m0 = s.provinces[HC].morale; // the first tick drifts up once, before the raid penalty exists
  s = engine.advanceTo(s, R.moraleStepHours * H - TICK);
  assert.equal(s.provinces[HC].morale, m0, "no recovery during the raid");
  s = engine.advanceTo(s, R.moraleStepHours * H);
  assert.ok(near(s.provinces[HC].morale, m0 + R.moraleChangePerStep));
  assert.deepEqual(eventsOf(s, "RaidMoraleLost").map((e) => e.time), [R.moraleStepHours * H]);
  // The raiders leave: still no recovery until the penalty runs out, then it drifts up again.
  s = ok(s, "west", "StopPillage", { armyId: "army_1" });
  s = ok(s, "west", "Move", { armyId: "army_1", provinceId: IH });
  const left = s.provinces[HC].morale;
  const stopTick = R.moraleStepHours * H + TICK;
  s = engine.advanceTo(s, stopTick);
  assert.equal(eventsOf(s, "RaidEnded").length, 1);
  const end = eventsOf(s, "RaidEnded")[0].payload;
  assert.equal(end.hours, R.moraleStepHours);
  // The last raided tick was at moraleStepHours, so the penalty runs until 24 h after it.
  s = engine.advanceTo(s, R.moraleStepHours * H + R.penaltyLastsHoursAfter * H - TICK);
  assert.equal(s.provinces[HC].morale, left);
  s = engine.advanceTo(s, R.moraleStepHours * H + R.penaltyLastsHoursAfter * H + TICK);
  assert.ok(s.provinces[HC].morale > left, "recovers once the penalty is over");
});

test("every buildingLevelLostEveryHours one economy building level goes (seeded, weighted)", () => {
  let s = raidHighcrag();
  s = engine.advanceTo(s, 2 * R.buildingLevelLostEveryHours * H);
  const lost = eventsOf(s, "RaidBuildingLost");
  assert.deepEqual(lost.map((e) => e.time), [1, 2].map((k) => k * R.buildingLevelLostEveryHours * H));
  for (const e of lost) assert.ok(["farmland", "mine"].includes(e.payload.building), "only economy buildings");
  const b = s.provinces[HC].buildings;
  assert.equal((b.farmland ?? 0) + (b.mine ?? 0), 1, "two of the three economy levels are gone");
  assert.equal(b.church, 1, "the church is spared");
  // Same seed, same losses.
  const again = engine.advanceTo(raidHighcrag(), 2 * R.buildingLevelLostEveryHours * H);
  assert.deepEqual(eventsOf(again, "RaidBuildingLost").map((e) => e.payload), lost.map((e) => e.payload));
  // Nothing left to burn: the event says so.
  s = engine.advanceTo(s, 4 * R.buildingLevelLostEveryHours * H);
  assert.deepEqual(s.provinces[HC].buildings, { church: 1 });
  assert.equal(eventsOf(s, "RaidBuildingLost").at(-1).payload.building, null);
});

test("a building with work queued is spared", () => {
  let s = raidHighcrag({ farmland: 2, mine: 1 });
  s.provinces[HC].construction = [{ id: "job_x", kind: "build", building: "farmland", level: 3, paid: {}, startedAt: 0, finishAt: days(20), scheduleId: null }];
  s = engine.advanceTo(s, 2 * R.buildingLevelLostEveryHours * H);
  assert.deepEqual(s.provinces[HC].buildings, { farmland: 2 });
});

test("a raiding army doesn't blockade; stopping the raid starts the blockade", () => {
  let s = setup();
  s.armies.army_1.location = IH;
  delete s.armies.army_2;
  s = ok(s, "west", "Pillage", { armyId: "army_1" });
  const food = s.provinces[IH].food;
  s = engine.advanceTo(s, hours(6));
  assert.equal(eventsOf(s, "SiegeStarted").length, 0);
  assert.equal(eventsOf(s, "RaidStarted").length, 1);
  assert.equal(s.provinces[IH].food, food, "the garrison eats normally");
  s = ok(s, "west", "StopPillage", { armyId: "army_1" });
  s = engine.advanceTo(s, hours(6) + TICK);
  assert.equal(eventsOf(s, "SiegeStarted").length, 1);
  assert.equal(eventsOf(s, "RaidEnded").length, 1);
});

test("a raiding army marches 1 / (1 − raiderSlowedPct) slower", () => {
  const s = setup();
  const season = seasonAt(rules.terrain, 0, world.scenario.startSeason);
  const army = s.armies.army_1;
  const normal = armyLinkHours(rules, world, s, army, WM, "prov_greenwood", season);
  const raiding = armyLinkHours(rules, world, s, { ...army, raiding: true }, WM, "prov_greenwood", season);
  assert.ok(near(raiding, normal / (1 - R.raiderSlowedPct)));
});

test("after a raid the owner can't start building until the penalty is over", () => {
  let s = raidHighcrag({});
  s = structuredClone(engine.advanceTo(s, hours(2)));
  delete s.armies.army_1; // the raiders are gone (an enemy army in the province blocks building anyway)
  s = engine.advanceTo(s, hours(2) + TICK);
  assert.equal(s.provinces[HC].raid, null, "the raid is over");
  no(s, "east", "Build", { provinceId: HC, building: "church" }, "ConstructionBlocked");
  assert.match(apply(s, "east", "Build", { provinceId: HC, building: "church" }).reason, /raided/);
  const until = s.provinces[HC].penalties.find((x) => x.source === "raid").until;
  s = engine.advanceTo(s, until);
  assert.equal(apply(s, "east", "Build", { provinceId: HC, building: "church" }).code !== "ConstructionBlocked", true);
});

test("raids are deterministic and catch-up safe", () => {
  const start = raidHighcrag();
  const t = days(1) + hours(1);
  const jump = engine.advanceTo(start, t);
  let step = start;
  while (step.time < t) step = engine.advanceTo(step, Math.min(t, step.time + minutes(37)));
  assert.deepEqual(step, jump);
  assert.deepEqual(engine.advanceTo(structuredClone(start), t), jump);
});
