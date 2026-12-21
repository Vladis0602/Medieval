// Recruitment (M5, D-092): Recruit, CancelRecruitment and the scheduled RecruitDone, on the tiny
// test map. West is "western" (Chevaliers replace Knights), east is "central".
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, realmRoster, recruitHours, recruitCost, rosterProblem } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch"; // west capital: market_town 1, training_grounds 1
const G = "prov_greenwood";
const U = rules.units;
const R = rules.buildings.recruitment;

/** A west game with plenty of resources and the given buildings in the capital. */
function setup(buildings = { training_grounds: 2, stables: 2 }) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  Object.assign(s.provinces[W].buildings, buildings);
  s.realms.west.resources = { gold: 50_000, grain: 50_000, timber: 50_000, iron: 50_000, horses: 5_000, manpower: 5_000 };
  return s;
}
function ok(state, type, payload, time = state.time) {
  const r = engine.applyOrder(state, order("player_1", type, payload), time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function no(state, type, payload, code) {
  const r = engine.applyOrder(state, order("player_1", type, payload), state.time);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  assert.equal(r.code, code, r.reason);
  assert.deepEqual(r.state, state);
}
const fieldArmies = (s, pid, owner = "west") => Object.values(s.armies).filter((a) => a.owner === owner && a.location === pid && a.role === "field");

test("roster: core professionals, own uniques, and a replacing unique takes the base unit's place", () => {
  const west = realmRoster(U, "western");
  assert.ok(west.includes("chevaliers") && !west.includes("knights"), "Chevaliers replace Knights");
  assert.ok(west.includes("men_at_arms") && !west.includes("levy_spearmen"), "no levies");
  assert.ok(!west.includes("cataphracts"), "not another culture's unique");
  const central = realmRoster(U, "central");
  assert.ok(central.includes("knights") && central.includes("teutonic_knights"), "a unique with 'base' adds, doesn't replace");
  assert.deepEqual(["knights", "levy_bowmen", "cataphracts", "nope"].map((u) => rosterProblem(U, u, "western")),
    ["ReplacedByUnique", "LevyUnit", "WrongCulture", "UnknownUnit"]);
});

test("Recruit pays the full cost and manpower, trains for buildHours, then joins the army there", () => {
  const s0 = setup();
  const army = fieldArmies(s0, W)[0];
  const before = army.units.men_at_arms ?? 0;
  const s1 = ok(s0, "Recruit", { provinceId: W, unit: "men_at_arms" });
  const cost = recruitCost(U, "men_at_arms");
  assert.equal(cost.manpower, U.men_at_arms.manpower);
  for (const [r, v] of Object.entries(cost)) assert.equal(s1.realms.west.resources[r], s0.realms.west.resources[r] - v, r);
  const job = s1.provinces[W].recruitment[0];
  assert.equal(job.finishAt, s0.time + U.men_at_arms.buildHours * 3_600_000, "TG 2 = requirement: no reduction");
  const s2 = engine.advanceTo(s1, job.finishAt);
  assert.equal(s2.provinces[W].recruitment.length, 0);
  assert.equal(s2.armies[army.id].units.men_at_arms, before + 1);
  assert.equal(Object.keys(s2.armies).length, Object.keys(s0.armies).length, "joined, no new army");
  assert.ok(s2.events.some((e) => e.type === "UnitRecruited" && e.payload.armyId === army.id));
});

test("each building level above the requirement cuts training time by 10%", () => {
  assert.equal(recruitHours(U, rules.buildings, "men_at_arms", { training_grounds: 3 }), U.men_at_arms.buildHours * (1 - R.timeReductionPerExtraLevel));
  const s = ok(setup({ stables: 3 }), "Recruit", { provinceId: W, unit: "chevaliers" });
  const job = s.provinces[W].recruitment[0];
  assert.equal(job.finishAt - job.startedAt, U.chevaliers.buildHours * 0.9 * 3_600_000);
});

test("with no field army in the province, the company forms a new one", () => {
  let s = setup();
  for (const a of fieldArmies(s, W)) delete s.armies[a.id];
  s = ok(s, "Recruit", { provinceId: W, unit: "men_at_arms" });
  s = engine.advanceTo(s, s.provinces[W].recruitment[0].finishAt);
  const [army] = fieldArmies(s, W);
  assert.deepEqual([army.units, army.commanderId, army.role], [{ men_at_arms: 1 }, null, "field"]);
});

test("queue: 1 in training + 3 waiting, separate from construction, run one after another", () => {
  let s = setup();
  for (let i = 0; i < R.activePerProvince + R.queuePerProvince; i++) s = ok(s, "Recruit", { provinceId: W, unit: "men_at_arms" });
  no(s, "Recruit", { provinceId: W, unit: "men_at_arms" }, "QueueFull");
  s = ok(s, "Build", { provinceId: W, building: "farmland" }); // construction runs in parallel
  const [first, second] = s.provinces[W].recruitment;
  assert.equal(second.startedAt, null);
  s = engine.advanceTo(s, first.finishAt);
  assert.equal(s.provinces[W].recruitment[0].startedAt, first.finishAt, "the next starts when the first ends");
  s = engine.advanceTo(s, s.time + hours(4 * U.men_at_arms.buildHours));
  assert.equal(s.provinces[W].recruitment.length, 0);
});

test("cancel: a waiting company refunds everything, the one in training 75%", () => {
  let s = setup();
  s = ok(s, "Recruit", { provinceId: W, unit: "men_at_arms" });
  s = ok(s, "Recruit", { provinceId: W, unit: "men_at_arms" });
  const [active, waiting] = s.provinces[W].recruitment;
  const cost = recruitCost(U, "men_at_arms");
  const g0 = s.realms.west.resources.gold;
  let c = ok(s, "CancelRecruitment", { provinceId: W, jobId: waiting.id });
  assert.equal(c.realms.west.resources.gold, g0 + cost.gold);
  assert.equal(c.realms.west.resources.manpower, s.realms.west.resources.manpower + cost.manpower);
  c = ok(c, "CancelRecruitment", { provinceId: W, jobId: active.id });
  assert.equal(c.realms.west.resources.gold, g0 + cost.gold + cost.gold * R.cancelRefund);
  assert.equal(engine.advanceTo(c, active.finishAt + hours(1)).events.filter((e) => e.type === "UnitRecruited").length, 0);
  no(c, "CancelRecruitment", { provinceId: W, jobId: active.id }, "UnknownJob");
});

test("rejections: roster, buildings, capital, ownership, unpaid upkeep, resources", () => {
  const s = setup({});
  no(s, "Recruit", { provinceId: W, unit: "knights" }, "ReplacedByUnique");
  no(s, "Recruit", { provinceId: W, unit: "levy_spearmen" }, "LevyUnit");
  no(s, "Recruit", { provinceId: W, unit: "cataphracts" }, "WrongCulture");
  no(s, "Recruit", { provinceId: W, unit: "trebuchets" }, "UnknownUnit");
  no(s, "Recruit", { provinceId: W, unit: "men_at_arms" }, "BuildingRequired"); // TG 1 < 2
  no(s, "Recruit", { provinceId: G, unit: "chevaliers" }, "BuildingRequired");
  no(s, "Recruit", { provinceId: "prov_ironhold", unit: "men_at_arms" }, "NotOwner");
  no(s, "Recruit", { provinceId: "prov_nowhere", unit: "men_at_arms" }, "UnknownProvince");
  no(s, "Recruit", { provinceId: W, unit: "men_at_arms", extra: 1 }, "BadPayload");
  const rich = setup();
  const broke = structuredClone(rich);
  broke.realms.west.upkeepUnpaid = true;
  no(broke, "Recruit", { provinceId: W, unit: "men_at_arms" }, "RecruitingStopped");
  const poor = structuredClone(rich);
  poor.realms.west.resources.manpower = 10;
  no(poor, "Recruit", { provinceId: W, unit: "men_at_arms" }, "NotEnoughResources");
});

test("capital-only units: Varangian Guard only in a Byzantine capital", () => {
  const req = rules.buildings.unitRequirements.varangian_guard;
  assert.equal(req.capitalOnly, true);
  assert.equal(rosterProblem(U, "varangian_guard", "byzantine"), null);
});

test("recruitment is deterministic and catches up in one jump", () => {
  let s = setup();
  for (let i = 0; i < 3; i++) s = ok(s, "Recruit", { provinceId: W, unit: "men_at_arms" });
  const target = s.time + hours(30);
  let stepped = s;
  for (let t = s.time; t < target; t += hours(0.5)) stepped = engine.advanceTo(stepped, Math.min(target, t + hours(0.5)));
  assert.deepEqual(engine.advanceTo(s, target), stepped);
});
