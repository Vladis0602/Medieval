// Damaged companies, new garrisons and repairs (M12.8, D-179 to D-181) on the tiny test map: West owns
// Westmarch and Greenwood, East Ironhold and Highcrag, Fenmoor is independent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyRecovery, buildWorld, createEngine, days, hours, levelCost, levelHours, workCost } from "../../engine/index.js";
import { applyCaptureOption } from "../../engine/capture.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", F = "prov_fenmoor", I = "prov_ironhold";
const A = "army_1";
const R = rules.data.economy.recovery;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/** Army 1 has lost half of `full`; peace unless `war`, so nothing else happens. */
function setup({ full = { men_at_arms: 2 }, at = W, war = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "player_1", realmId: "west" }] }));
  const half = Object.fromEntries(Object.entries(full).map(([u, n]) => [u, n / 2]));
  Object.assign(s.armies[A], { location: at, units: { ...half }, lost: { ...half } });
  delete s.armies.army_2;
  if (!war) s.relations = {};
  return s;
}
const give = (s, type, payload, time = s.time) => {
  const r = engine.applyOrder(s, order("player_1", type, payload), time);
  assert.ok(r.ok, `${type}: ${r.reason}`);
  return structuredClone(r.state);
};
const blocked = (s) => armyRecovery(rules, world, s, s.armies[A]).blocked;

test("professionals win back 10% of their full strength a day at home, and stop when full", () => {
  const s = setup();
  assert.equal(R.pctPerDay.pro, 10);
  const day = engine.advanceTo(s, days(1));
  near(day.armies[A].units.men_at_arms, 1.2);
  near(day.armies[A].lost.men_at_arms, 0.8);
  const healed = engine.advanceTo(s, days(6)).armies[A];
  near(healed.units.men_at_arms, 2);
  assert.deepEqual(healed.lost, {});
  assert.equal(armyRecovery(rules, world, s, healed), null);
});

test("half as fast at an ally's, never in enemy or independent land", () => {
  const enemy = setup({ at: I, war: true });
  assert.equal(blocked(enemy), "land");
  assert.ok(engine.advanceTo(enemy, hours(20)).armies[A]?.units.men_at_arms <= 1);
  for (const at of [I, F]) assert.equal(blocked(setup({ at })), "land", `${at}, at peace but not allied`);
  const guest = setup({ at: I });
  ally(guest, "west", "east");
  assert.equal(blocked(guest), "");
  near(engine.advanceTo(guest, days(1)).armies[A].units.men_at_arms, 1.1, 0.001);
});

test("not on the march, unpaid, hungry or beside an enemy", () => {
  assert.equal(blocked(give(setup(), "Move", { armyId: A, provinceId: G })), "marching");
  const poor = setup();
  poor.realms.west.upkeepUnpaid = true;
  assert.equal(blocked(poor), "unpaid");
  assert.equal(blocked(setup({ full: { men_at_arms: 80 } })), "hungry");
  const foe = setup({ war: true });
  foe.armies.army_9 = { ...structuredClone(foe.armies[A]), id: "army_9", owner: "east", lost: {} };
  assert.equal(blocked(foe), "enemy");
});

test("levies are replaced from their own province's pool, twice as fast", () => {
  const s = setup({ full: { levy_spearmen: 2 } });
  s.armies[A].homes = { [G]: { levy_spearmen: 1 } };
  s.provinces[G].levyPool = 0.3;
  s.provinces[G].morale = 0; // the pool doesn't grow
  const r = armyRecovery(rules, world, s, s.armies[A]);
  near(r.perDay.levy_spearmen, 0.4);
  const tick = rules.time.economyTickMs;
  const after = engine.advanceTo(s, tick);
  const came = after.armies[A].units.levy_spearmen - 1;
  near(came, 0.4 * tick / days(1));
  near(after.armies[A].homes[G].levy_spearmen, 1 + came);
  const empty = structuredClone(s);
  empty.provinces[G].levyPool = 0;
  near(engine.advanceTo(empty, tick).armies[A].units.levy_spearmen, 1);
});

test("what is lost goes along when armies merge, split and disband", () => {
  const s = setup({ full: { men_at_arms: 8 } });
  const split = give(s, "Split", { armyId: A, units: { men_at_arms: 1 } });
  const other = Object.values(split.armies).find((a) => a.owner === "west" && a.role === "field" && a.id !== A);
  near(other.lost.men_at_arms, 1);
  near(split.armies[A].lost.men_at_arms, 3);
  const merged = give(split, "Merge", { armyId: other.id, intoArmyId: A }).armies[A];
  assert.deepEqual([merged.units, merged.lost], [{ men_at_arms: 4 }, { men_at_arms: 4 }]);
  const mixed = setup({ full: { men_at_arms: 2, levy_spearmen: 2 } });
  assert.deepEqual(give(mixed, "Disband", { armyId: A }).armies[A].lost, { men_at_arms: 1 });
});

test("a battle notes what each army lost; a garrison keeps no count", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "player_1", realmId: "west" }] }));
  Object.assign(s.armies[A], { units: { men_at_arms: 6 }, location: W });
  Object.assign(s.armies.army_2, { units: { men_at_arms: 2 }, location: G });
  const after = engine.advanceTo(give(s, "Move", { armyId: A, provinceId: G }), days(6));
  assert.ok(after.events.some((e) => e.type === "BattleResolved"));
  const a = after.armies[A];
  assert.ok(a.lost.men_at_arms > 0);
  near(a.units.men_at_arms + a.lost.men_at_arms, 6, 1e-6);
  for (const g of Object.values(after.armies)) if (g.role === "garrison") assert.deepEqual(g.lost, {});
});

test("a fort without a garrison gets one after 24 quiet hours; an enemy army starts the time again", () => {
  const s = setup();
  const old = Object.values(s.armies).find((a) => a.role === "garrison" && a.owner === "west");
  const pid = old.location;
  delete s.armies[old.id];
  const garrison = (x) => Object.values(x.armies).find((a) => a.role === "garrison" && a.location === pid);
  const tick = rules.time.economyTickMs;
  const soon = engine.advanceTo(s, days(1));
  assert.equal(garrison(soon), undefined);
  assert.equal(soon.provinces[pid].garrisonDue, tick + days(1));
  const back = engine.advanceTo(soon, days(1) + 2 * tick);
  assert.ok(garrison(back));
  assert.ok(back.events.some((e) => e.type === "GarrisonReturned"));
  assert.equal(back.provinces[pid].garrisonDue, null);
  assert.deepEqual(garrison(engine.advanceTo(back, days(4))).units, old.units);
  const poor = structuredClone(soon);
  poor.realms.west.resources = { ...poor.realms.west.resources, gold: 0, grain: 0 };
  poor.armies[A].units = { knights: 60 };
  assert.ok(engine.advanceTo(poor, days(1) + tick).provinces[pid].garrisonDue > soon.provinces[pid].garrisonDue, "unpaid is not quiet");
});

test("a pillaged building is repaired at half price and time; a razed one is built anew", () => {
  const s = setup();
  s.provinces[W].buildings = { farmland: 2 };
  s.provinces[W].captureChoice = null;
  s.realms.west.resources = Object.fromEntries(Object.keys(s.realms.west.resources).map((r) => [r, 1e5]));
  const ctx = { rules, world };
  const razed = structuredClone(s);
  applyCaptureOption(razed, ctx, W, "raze");
  assert.deepEqual([razed.provinces[W].buildings, razed.provinces[W].ruins], [{}, {}]);
  applyCaptureOption(s, ctx, W, "pillage");
  assert.deepEqual([s.provinces[W].buildings, s.provinces[W].ruins], [{ farmland: 1 }, { farmland: 2 }]);
  const geo = world.provinces[W];
  const full = levelCost(rules.buildings, rules.terrain, "farmland", 2, geo);
  const half = workCost(rules, geo, s.provinces[W], "farmland", 2);
  for (const r of Object.keys(full)) assert.ok(Math.abs(half[r] - full[r] / 2) <= 0.5);
  assert.deepEqual(workCost(rules, geo, s.provinces[W], "farmland", 3), levelCost(rules.buildings, rules.terrain, "farmland", 3, geo), "a level it never had costs the full price");
  const at = give(s, "Build", { provinceId: W, building: "farmland" });
  const [job] = at.provinces[W].construction;
  assert.deepEqual([job.repair, job.paid], [true, half]);
  near((job.finishAt - job.startedAt) / hours(1), levelHours(rules.buildings, rules.terrain, "farmland", 2, geo) / 2, 0.001);
  const done = engine.advanceTo(at, job.finishAt).provinces[W];
  assert.deepEqual([done.buildings, done.ruins], [{ farmland: 2 }, {}]);
});
