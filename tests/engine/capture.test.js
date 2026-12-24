// Province capture (M5, GDD §7, §14, D-098) on the tiny test map: taking a province with no fort,
// blockades (food, starvation, surrender), lifting a blockade, the old owner's queues, the
// captured-output penalty, the capture choice (Pillage, Raze, Occupy, refusals), capitals moving
// and coming back, a realm eliminated, a minor taken, determinism and catch-up.
// West owns Westmarch (capital, fort 3) and Greenwood (fort 1); east owns Ironhold (capital,
// fort 3) and Highcrag (no fort); Fenmoor is a minor (fort 2); west and east are at war.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, hours, minutes, days, productionByProvince, outputFactor, captureLoot,
  occupationStatus, levelCost, FORT_ID,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const H = hours(1);
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const PLAYER = { west: "p_west", east: "p_east" };
const C = rules.buildings.capture;
const STARVE = rules.buildings.fortifications.starvingLossPctPerHour;
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/** A fresh game. army_1: west field (Westmarch); army_2: east field (Ironhold); army_3: Fenmoor's
 *  garrison; army_4/5/6: the realms' free garrisons in Westmarch, Greenwood, Ironhold. */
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
function until(state, type, limit = days(10)) {
  let s = state;
  const n = eventsOf(s, type).length;
  while (eventsOf(s, type).length === n) {
    assert.ok(s.time < limit, `no ${type} before ${limit}`);
    s = engine.advanceTo(s, s.time + minutes(10));
  }
  return s;
}

/** West's army_1 standing in Highcrag (east, no fort, no garrison); east's army away. */
function westInHighcrag() {
  const s = setup();
  s.armies.army_1.location = HC;
  delete s.armies.army_2;
  return s;
}

test("no fort: an army that holds the city alone for holdHours takes the province", () => {
  let s = westInHighcrag();
  s = until(s, "OccupationStarted");
  const started = eventsOf(s, "OccupationStarted")[0];
  assert.equal(started.time, minutes(10), "seen at the first economy tick");
  assert.deepEqual(started.payload, { provinceId: HC, realm: "west", owner: "east", armyIds: ["army_1"] });
  assert.equal(occupationStatus(rules, world, s, HC).phase, "holding");
  assert.equal(occupationStatus(rules, world, s, HC).captureAt, minutes(10) + C.holdHours * H);
  s = until(s, "ProvinceCaptured");
  const cap = eventsOf(s, "ProvinceCaptured")[0];
  assert.equal(cap.time, minutes(10) + C.holdHours * H);
  assert.deepEqual(cap.payload, {
    provinceId: HC, from: "east", to: "west", armyIds: ["army_1"], lostConstruction: 0, lostRecruitment: 0,
    choiceUntil: cap.time + C.choiceHours * H,
  });
  const p = s.provinces[HC];
  assert.equal(p.owner, "west");
  assert.equal(p.occupation, null);
  assert.deepEqual(p.captureChoice, { realm: "west", until: cap.time + C.choiceHours * H });
  assert.deepEqual(p.penalties, [{ source: "captured", pct: 1 - C.capturedOutputPct, until: cap.time + C.capturedOutputHours * H }]);
});

test("captured output: capturedOutputPct for capturedOutputHours, then back to normal", () => {
  let s = until(westInHighcrag(), "ProvinceCaptured");
  const t = s.time;
  const full = { ...s, provinces: { ...s.provinces, [HC]: { ...s.provinces[HC], penalties: [] } } };
  const cut = productionByProvince(rules, world, s)[HC];
  const normal = productionByProvince(rules, world, full)[HC];
  for (const r of Object.keys(normal)) assert.ok(near(cut[r], normal[r] * C.capturedOutputPct), r);
  assert.ok(near(outputFactor(s.provinces[HC], t), C.capturedOutputPct));
  s = engine.advanceTo(s, t + C.capturedOutputHours * H + minutes(10));
  assert.deepEqual(s.provinces[HC].penalties, [], "the penalty expires");
  assert.equal(s.provinces[HC].captureChoice, null, "and the 24 h choice is gone too");
});

test("outputFactor multiplies the penalties still running", () => {
  const prov = { penalties: [{ source: "captured", pct: 0.7, until: 100 }, { source: "pillage", pct: 0.3, until: 200 }] };
  assert.ok(near(outputFactor(prov, 50), 0.3 * 0.7));
  assert.ok(near(outputFactor(prov, 150), 0.7));
  assert.equal(outputFactor(prov, 200), 1);
  assert.equal(outputFactor({}, 0), 1);
});

test("the old owner's construction and recruitment are lost with no refund", () => {
  let s = westInHighcrag();
  s.provinces[HC].construction = [{ id: "job_x", kind: "build", building: "farmland", level: 1, paid: { gold: 10 }, startedAt: 0, finishAt: days(9), scheduleId: null }];
  s.provinces[HC].recruitment = [{ id: "rec_x", unit: "levy_spearmen", paid: { gold: 5 }, startedAt: null, finishAt: null, scheduleId: null }];
  s = until(s, "ProvinceCaptured");
  const cap = eventsOf(s, "ProvinceCaptured")[0].payload;
  assert.equal(cap.lostConstruction, 1);
  assert.equal(cap.lostRecruitment, 1);
  assert.deepEqual(s.provinces[HC].construction, []);
  assert.deepEqual(s.provinces[HC].recruitment, []);
  assert.equal(eventsOf(s, "ConstructionCancelled").length + eventsOf(s, "RecruitmentCancelled").length, 0, "no refund");
});

test("a fort with a garrison is blockaded: food, then starvation, surrender and capture", () => {
  let s = setup();
  s.armies.army_2.location = GW; // east blockades Greenwood (west, fort 1, garrison army_5)
  delete s.armies.army_1;
  s.provinces[GW].fortHp -= 100; // damaged walls don't repair during a blockade
  const hp = s.provinces[GW].fortHp;
  const food = s.provinces[GW].food;
  assert.equal(food, rules.fortLevels[0].foodDays);
  const garrison = { ...s.armies.army_5.units };
  s = until(s, "SiegeStarted");
  const t0 = s.time;
  assert.deepEqual(eventsOf(s, "SiegeStarted")[0].payload, { provinceId: GW, realm: "east", owner: "west", armyIds: ["army_2"], food });
  assert.equal(occupationStatus(rules, world, s, GW).phase, "blockade");
  const eta = occupationStatus(rules, world, s, GW).captureAt;
  assert.equal(eta, t0 + food * days(1) + (100 / STARVE) * H + C.holdHours * H);
  s = engine.advanceTo(s, t0 + days(food) / 2);
  assert.ok(near(s.provinces[GW].food, food / 2, 1e-6), "one day of food per game day");
  assert.equal(s.provinces[GW].fortHp, hp, "no repair under blockade");
  s = until(s, "GarrisonStarving");
  assert.equal(s.time, t0 + days(food));
  s = engine.advanceTo(s, s.time + 10 * H);
  for (const [u, n] of Object.entries(garrison)) assert.ok(near(s.armies.army_5.units[u], n * (1 - (STARVE / 100) * 10), 1e-6), "linear loss");
  s = until(s, "GarrisonSurrendered");
  assert.equal(s.time, t0 + days(food) + (100 / STARVE) * H);
  assert.equal(s.armies.army_5, undefined);
  assert.equal(s.provinces[GW].fortHp, hp, "a starved fort keeps its walls, unrepaired");
  assert.equal(occupationStatus(rules, world, s, GW).phase, "holding");
  s = until(s, "ProvinceCaptured");
  assert.equal(s.time, eta, "the estimate was exact");
  assert.equal(s.provinces[GW].owner, "east");
  assert.equal(Object.values(s.armies).filter((a) => a.location === GW && a.role === "garrison").length, 0, "no free garrison for the new owner");
});

test("the blockade ends when the besiegers leave; food then refills and walls repair", () => {
  let s = setup();
  s.armies.army_2.location = GW;
  delete s.armies.army_1;
  s.provinces[GW].fortHp -= 100;
  s = until(s, "SiegeStarted");
  s = engine.advanceTo(s, s.time + 12 * H);
  const food = s.provinces[GW].food;
  const hp = s.provinces[GW].fortHp;
  s = ok(s, "east", "Move", { armyId: "army_2", provinceId: IH });
  s = until(s, "OccupationEnded");
  assert.deepEqual(eventsOf(s, "OccupationEnded")[0].payload, { provinceId: GW, realm: "east", owner: "west", reason: "lifted", blockade: true });
  assert.equal(s.provinces[GW].occupation, null);
  s = engine.advanceTo(s, s.time + 2 * H);
  assert.ok(s.provinces[GW].food > food, "refills again");
  assert.ok(s.provinces[GW].fortHp > hp, "repairs again");
});

test("an army of the owner's side in the city stops the occupation", () => {
  let s = westInHighcrag();
  s.armies.army_e = { id: "army_e", owner: "east", location: HC, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null, road: null };
  s = engine.advanceTo(s, 3 * H);
  assert.equal(s.provinces[HC].occupation, null);
  assert.equal(s.provinces[HC].owner, "east");
  assert.equal(eventsOf(s, "OccupationStarted").length, 0);
});

test("Pillage: loot, one level off every building, morale and a 48 h penalty", () => {
  let s = westInHighcrag();
  s.provinces[HC].buildings = { farmland: 2, market_town: 1 };
  s = until(s, "ProvinceCaptured");
  const geo = world.provinces[HC];
  const o = C.options.pillage;
  const expectLoot = {};
  for (const [bid, lvl] of Object.entries({ farmland: 2, market_town: 1 })) {
    for (let l = 1; l <= lvl; l++) for (const [r, v] of Object.entries(levelCost(rules.buildings, rules.terrain, bid, l, geo))) expectLoot[r] = (expectLoot[r] ?? 0) + v * o.lootPct;
  }
  assert.deepEqual(captureLoot(rules, geo, s.provinces[HC].buildings, "pillage"), expectLoot);
  const before = { ...s.realms.west.resources };
  const morale = s.provinces[HC].morale;
  no(s, "east", "CaptureChoice", { provinceId: HC, option: "pillage" }, "NotOwner");
  no(s, "west", "CaptureChoice", { provinceId: HC, option: "plunder" }, "UnknownOption");
  s = ok(s, "west", "CaptureChoice", { provinceId: HC, option: "pillage" });
  for (const [r, v] of Object.entries(expectLoot)) assert.ok(near(s.realms.west.resources[r], (before[r] ?? 0) + v), r);
  const p = s.provinces[HC];
  assert.deepEqual(p.buildings, { farmland: 1 });
  assert.equal(p.morale, Math.max(0, morale + o.moraleChange));
  assert.deepEqual(p.penalties.at(-1), { source: "pillage", pct: o.productionPenaltyPct, until: s.time + o.penaltyHours * H });
  assert.equal(p.captureChoice, null);
  const made = eventsOf(s, "CaptureChoiceMade")[0].payload;
  assert.equal(made.option, "pillage");
  assert.equal(made.realm, "west");
  no(s, "west", "CaptureChoice", { provinceId: HC, option: "raze" }, "NoCaptureChoice");
});

test("Raze: all buildings and one fort level go; Occupy only closes the choice; the window expires", () => {
  let s = westInHighcrag();
  s.provinces[HC].buildings = { farmland: 1 };
  s.provinces[HC].fortLevel = 1; // no garrison: taken after holdHours like an open province
  s.provinces[HC].fortHp = 500;
  s = until(s, "ProvinceCaptured");
  const r = ok(s, "west", "CaptureChoice", { provinceId: HC, option: "raze" });
  assert.deepEqual(r.provinces[HC].buildings, {});
  assert.equal(r.provinces[HC].fortLevel, 0);
  assert.equal(r.provinces[HC].fortHp, 0);
  assert.equal(r.provinces[HC].food, 0);
  assert.equal(eventsOf(r, "CaptureChoiceMade")[0].payload.trustChange, C.options.raze.trustChange);
  const occ = ok(s, "west", "CaptureChoice", { provinceId: HC, option: "occupy" });
  assert.deepEqual(occ.provinces[HC].buildings, { farmland: 1 });
  assert.equal(occ.provinces[HC].captureChoice, null);
  assert.equal(occ.provinces[HC].penalties.length, 1, "only the capture penalty");
  const late = engine.advanceTo(s, s.provinces[HC].captureChoice.until);
  no(late, "west", "CaptureChoice", { provinceId: HC, option: "pillage" }, "NoCaptureChoice");
});

test("a lost capital moves to the best province left, and back when it is retaken", () => {
  let s = setup();
  s.armies.army_1.location = IH; // west in Ironhold, east's capital; its garrison is gone
  delete s.armies.army_6;
  s.armies.army_2.location = HC;
  s = until(s, "ProvinceCaptured");
  assert.equal(s.provinces[IH].owner, "west");
  assert.deepEqual(eventsOf(s, "CapitalMoved")[0].payload, { realm: "east", from: IH, to: HC, reason: "lost" });
  assert.equal(s.realms.east.capital, HC);
  // East takes it back: west leaves, east marches in.
  s.armies.army_1.location = WM;
  s.armies.army_2.location = IH;
  s = until(s, "ProvinceCaptured", s.time + days(1));
  assert.equal(s.provinces[IH].owner, "east");
  assert.deepEqual(eventsOf(s, "CapitalMoved")[1].payload, { realm: "east", from: HC, to: IH, reason: "retaken" });
  assert.equal(s.realms.east.capital, IH);
});

test("a realm with no province left is eliminated", () => {
  let s = setup();
  for (const pid of [IH, HC]) s.provinces[pid].owner = "east";
  s.provinces[IH].owner = "west"; // east keeps only Highcrag
  s.realms.east.capital = HC;
  delete s.armies.army_2;
  delete s.armies.army_6;
  s.armies.army_1.location = HC;
  ally(s, "east", "north");
  s = until(s, "RealmEliminated");
  assert.deepEqual(eventsOf(s, "RealmEliminated")[0].payload, { realm: "east", lastProvince: HC });
  assert.equal(s.realms.east.status, "eliminated");
  assert.equal(s.realms.east.capital, null);
  assert.deepEqual(s.alliances, {}, "a fallen realm leaves its alliance (D-138)");
});

test("a minor's province is taken like any other once its garrison is gone", () => {
  let s = setup();
  delete s.armies.army_3; // Fenmoor's garrison
  s.armies.army_1.location = FM;
  s = until(s, "ProvinceCaptured");
  assert.equal(s.provinces[FM].owner, "west");
  assert.equal(eventsOf(s, "ProvinceCaptured")[0].payload.from, "minor_fenmoor");
  assert.equal(eventsOf(s, "CapitalMoved").length, 0);
  assert.equal(s.provinces[FM].captureChoice.realm, "west");
});

test("no construction in a province while a hostile army holds its city", () => {
  let s = westInHighcrag();
  s = until(s, "OccupationStarted");
  s.realms.east.resources = { ...s.realms.east.resources, gold: 9999, timber: 9999, stone: 9999, iron: 9999 };
  no(s, "east", "Build", { provinceId: HC, building: FORT_ID }, "ConstructionBlocked");
});

test("determinism and catch-up: a blockade and capture in one jump or in hour steps", () => {
  const start = setup();
  start.armies.army_2.location = GW;
  delete start.armies.army_1;
  const end = days(3);
  const jump = engine.advanceTo(start, end);
  let step = start;
  while (step.time < end) step = engine.advanceTo(step, Math.min(end, step.time + H));
  assert.deepEqual(step, jump);
  assert.equal(jump.provinces[GW].owner, "east");
  assert.deepEqual(engine.advanceTo(structuredClone(start), end), jump);
});
