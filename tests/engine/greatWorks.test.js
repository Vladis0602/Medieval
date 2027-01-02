// Great Works (D-310): price, stages, siege, loss of the city, the benefits, and what others see.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  armyRecovery, armyLinkHours, buildWorld, createEngine, greatWorkCost, greatWorkEffect, greatWorkState, hours, moraleTarget, provinceProductionNow,
  provinceSupply, realmCost, realmHours, realmUpkeep, siegeStatus, wallHp,
} from "../../engine/index.js";
import { changeHands } from "../../engine/capture.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { FIXTURE_MAPS, order, rules } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const G = rules.data.greatWorks;
/** The tiny world in which west builds this kind. */
const worldWith = (kind) => {
  const scenario = structuredClone(files.scenario);
  scenario.realms.find((r) => r.id === "west").greatWork = { kind, name: "The Work" };
  return buildWorld(rules, files.map, scenario);
};
const setup = (kind = "cathedral") => {
  const world = worldWith(kind), engine = createEngine(rules, { world });
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p1", realmId: "west" }, { id: "p2", realmId: "east" }] }));
  return { world, engine, s, home: world.realms.west.greatWork.provinceId };
};
const rich = (s, realm = "west") => Object.assign(s.realms[realm].resources, { gold: 5000, grain: 5000, timber: 5000, iron: 5000, manpower: 5000 });
const finished = (s, realm = "west", stage = G.stages) => { s.greatWorks[realm] = { stage, job: null }; return s; };
const give = (engine, s, player, type, payload = {}) => engine.applyOrder(s, order(player, type, payload), s.time);
const ok = (r) => { assert.ok(r.ok, r.reason); return r.state; };
const last = (s, type) => s.events.findLast((e) => e.type === type)?.payload;

test("every realm of the two maps of 1200 has its own work, in the city it starts with", async () => {
  for (const [map, n] of [["europe_full", 30], ["europe", 9]]) {
    const { world } = await loadWorld(map, "1200");
    const works = Object.values(world.realms).filter((r) => !r.minor).map((r) => r.greatWork);
    assert.equal(works.length, n);
    for (const w of works) assert.ok(world.provinces[w.provinceId].capital && G.kinds[w.kind] && w.name && w.text, w.name);
  }
});

test("a realm without its own work in the scenario builds the usual kind", () => {
  const { greatWork } = buildWorld(rules, files.map, files.scenario).realms.east;
  assert.deepEqual([greatWork.kind, greatWork.name], [G.defaultKind, G.kinds[G.defaultKind].name]);
});

test("the price goes by the realm's size, and the goods come from what there is most of", () => {
  const { world, s } = setup();
  Object.assign(s.realms.west.resources, { gold: 1000, grain: 1100, timber: 700, iron: 40 });
  const owned = Object.values(s.provinces).filter((p) => p.owner === "west").length;
  assert.ok(owned < G.minProvinces);
  const c = greatWorkCost(rules, world, s, "west");
  assert.deepEqual([c.gold, c.goods, c.short], [G.minProvinces * G.goldPerProvince, G.minProvinces * G.goodsPerProvince, []]);
  assert.deepEqual(c.cost, { gold: c.gold, grain: 800, timber: 400 }, "1200 goods leave 300 of both");
  for (const p of Object.values(s.provinces)) p.owner = "west";
  assert.equal(greatWorkCost(rules, world, s, "west").gold, Object.keys(s.provinces).length * G.goldPerProvince);
  Object.assign(s.realms.west.resources, { gold: 1, grain: 1, timber: 1, iron: 1 });
  assert.deepEqual(greatWorkCost(rules, world, s, "west").short, ["gold", "goods"]);
});

test("whatever the stores, the goods taken add up and never exceed them", () => {
  const { world, s } = setup();
  for (const [grain, timber, iron] of [[1201, 0, 0], [401, 401, 401], [1200.9, 0.9, 0.9], [750, 749, 748], [10000, 3, 3000], [450, 450, 300]]) {
    Object.assign(s.realms.west.resources, { gold: 1000, grain, timber, iron });
    const { cost: { gold, ...taken }, goods, short } = greatWorkCost(rules, world, s, "west");
    assert.deepEqual(short, []);
    assert.equal(Object.values(taken).reduce((a, b) => a + b, 0), goods);
    for (const [r, v] of Object.entries(taken)) assert.ok(Number.isInteger(v) && v <= s.realms.west.resources[r], `${r} ${v}`);
  }
});

test("three stages, one at a time, paid as they begin; the benefit comes with the last", () => {
  const { world, engine, s } = setup();
  rich(s);
  let now = s;
  for (let stage = 1; stage <= G.stages; stage++) {
    const { gold } = now.realms.west.resources;
    now = ok(give(engine, now, "p1", "BuildGreatWork"));
    assert.equal(now.realms.west.resources.gold, gold - greatWorkCost(rules, world, s, "west").gold);
    assert.equal(give(engine, now, "p1", "BuildGreatWork").code, "BuildingQueued");
    assert.equal(greatWorkEffect(rules, world, now, "west", "moraleAdd"), 0);
    now = engine.advanceTo(now, greatWorkState(now, "west").job.finishAt);
    assert.deepEqual(greatWorkState(now, "west"), { stage, job: null });
    rich(now = structuredClone(now));
  }
  assert.equal(greatWorkEffect(rules, world, now, "west", "moraleAdd"), G.kinds.cathedral.effects.moraleAdd);
  assert.equal(give(engine, now, "p1", "BuildGreatWork").code, "MaxLevel");
  assert.ok(last(now, "GreatWorkCompleted"));
});

test("it needs no slot, but the city's builders: what is ordered meanwhile waits for the stage to end", () => {
  const { engine, s, home } = setup();
  rich(s);
  const fort = { provinceId: home, building: "fortifications" };
  const waiting = ok(give(engine, ok(give(engine, s, "p1", "BuildGreatWork")), "p1", "Build", fort));
  assert.equal(waiting.provinces[home].construction[0].startedAt, null);
  const { finishAt } = waiting.greatWorks.west.job;
  const after = engine.advanceTo(waiting, finishAt);
  assert.equal(after.provinces[home].construction[0].startedAt, finishAt);
  assert.equal(give(engine, after, "p1", "BuildGreatWork").code, "BuildersBusy", "the next stage waits for the fort");
  assert.deepEqual([3, 9, 20, finishAt / hours(1)].reduce((x, h) => engine.advanceTo(x, hours(h)), waiting).provinces, after.provinces);
  const given = ok(give(engine, waiting, "p1", "CancelGreatWork"));
  assert.equal(given.provinces[home].construction[0].startedAt, given.time, "given up: the fort begins at once");
  // Three may wait behind the stage, as behind any other work.
  let s4 = structuredClone(waiting);
  const max = rules.buildings.construction.queuePerProvince;
  for (const building of ["road", "training_grounds", "granary", "stables"]) {
    const r = give(engine, s4, "p1", "Build", { provinceId: home, building });
    if (s4.provinces[home].construction.length === max) assert.equal(r.code, "QueueFull");
    else if (r.ok) s4 = r.state;
  }
  assert.equal(s4.provinces[home].construction.length, max);
});

test("it can be given up for the share a building gives back", () => {
  const { engine, s } = setup();
  rich(s);
  assert.equal(give(engine, s, "p1", "CancelGreatWork").code, "UnknownJob");
  const begun = ok(give(engine, s, "p1", "BuildGreatWork"));
  const paid = begun.greatWorks.west.job.paid;
  const after = ok(give(engine, begun, "p1", "CancelGreatWork"));
  assert.equal(after.realms.west.resources.gold, begun.realms.west.resources.gold + paid.gold * rules.buildings.construction.cancelRefund);
  assert.deepEqual(after.greatWorks.west, { stage: 0, job: null });
  assert.ok(!after.scheduled.some((x) => x.type === "GreatWorkDone"));
});

test("an army in the city stops the work, and it goes on where it stopped", () => {
  const { engine, s, home } = setup();
  rich(s);
  const begun = structuredClone(ok(give(engine, s, "p1", "BuildGreatWork")));
  const end = begun.greatWorks.west.job.finishAt;
  const enemy = Object.values(begun.armies).find((a) => a.owner === "east" && a.role === "field");
  Object.assign(enemy, { location: home, road: null, move: null, units: { men_at_arms: 1 } });
  for (const a of Object.values(begun.armies)) if (a.owner === "west" && a.role === "field") delete begun.armies[a.id];
  begun.relations["east|west"] = { status: "war", since: 0, attacker: null };
  const held = engine.advanceTo(begun, hours(10));
  assert.ok(held.provinces[home].occupation, "the city is held");
  assert.ok(held.greatWorks.west.job.finishAt >= end + hours(9.5));
  assert.equal(give(engine, structuredClone({ ...held, greatWorks: {} }), "p1", "BuildGreatWork").code, "ConstructionBlocked");
  const inSteps = [2, 5, 7.3, 10].reduce((x, h) => engine.advanceTo(x, hours(h)), begun);
  assert.deepEqual(inSteps.greatWorks, held.greatWorks, "the same in one go or in steps");
});

test("the benefit is lost with the city and comes back with it; a stage under way is gone", () => {
  const { world, engine, s, home } = setup();
  const pct = () => greatWorkEffect(rules, world, s, "west", "moraleAdd");
  finished(s);
  assert.ok(pct() > 0);
  s.provinces[home].owner = "east";
  assert.equal(pct(), 0);
  assert.equal(greatWorkEffect(rules, world, s, "east", "moraleAdd"), 0, "the taker gets nothing");
  s.provinces[home].owner = "west";
  assert.ok(pct() > 0);
  s.greatWorks = {};
  rich(s);
  const begun = structuredClone(ok(give(engine, s, "p1", "BuildGreatWork")));
  const cancelled = [];
  changeHands(begun, { rules, world, cancel: (id) => cancelled.push(id), schedule: () => "x", emit() {}, time: 0 }, begun.provinces[home], "east");
  assert.equal(begun.greatWorks.west.job, null);
  assert.equal(cancelled.length, 1);
  assert.equal(give(engine, begun, "p1", "BuildGreatWork").code, "NotOwner");
});

test("cathedral and court: morale everywhere, and conquered land calms sooner", () => {
  for (const kind of ["cathedral", "court"]) {
    const { world, s, home } = setup(kind);
    const before = moraleTarget(rules, world, s, home).parts;
    const { parts } = moraleTarget(rules, world, finished(s), home);
    assert.deepEqual(parts, { ...before, works: G.kinds[kind].effects.moraleAdd });
  }
  assert.equal(G.kinds.court.effects.conquestDaysPct, -0.75);
});

test("palace and bridge: gold from every province, supply and speed at home", () => {
  for (const kind of ["palace", "bridge"]) {
    const { world, s, home } = setup(kind);
    const gold = () => provinceProductionNow(rules, world, s, home, { dues: false }).gold;
    const supply = () => provinceSupply(rules, world, s, home, "west").parts.buildings;
    const guest = Object.values(s.armies).find((a) => a.owner === "west" && a.role === "field");
    const mine = Object.values(s.provinces).filter((p) => p.owner === "west").map((p) => p.id);
    const next = world.provinces[home].neighbors.find((n) => mine.includes(n.id))?.id;
    const march = () => (next ? armyLinkHours(rules, world, s, guest, home, next, "spring") : 1);
    const [g, c, m] = [gold(), supply(), march()];
    finished(s);
    const { goldPct, supplyAdd = 0, marchHomePct = 0 } = G.kinds[kind].effects;
    assert.ok(Math.abs(gold() - g * (1 + goldPct)) < 1e-9);
    assert.equal(supply(), c + supplyAdd);
    if (next) assert.ok(Math.abs(march() - m / (1 + marchHomePct)) < 1e-6);
  }
});

test("walls: castles cost less and stand longer; lost, the stone is only stone again", () => {
  const { world, engine, s, home } = setup("walls");
  const cost = () => realmUpkeep(rules, world, s).west.forts;
  s.provinces[home].fortLevel = 3;
  s.provinces[home].borderForts = { [world.provinces[home].neighbors[0].id]: { level: 2, f: 0.4 } };
  const [before, stone] = [cost(), wallHp(rules, world, s, home)];
  finished(s);
  for (const r of Object.keys(before)) assert.ok(Math.abs(cost()[r] - before[r] * 0.25) < 1e-9);
  assert.ok(Math.abs(wallHp(rules, world, s, home) - stone * 1.22) < 1e-9);
  s.provinces[home].fortHp = stone * 1.22;
  s.provinces[home].owner = "east";
  s.armies = {};
  assert.ok(Math.abs(engine.advanceTo(s, hours(1)).provinces[home].fortHp - stone) < 1e-6);
  assert.equal(siegeStatus(rules, world, s, home), null);
});

test("arsenal: troops cost less gold, and only gold, and are ready sooner", () => {
  const { world, engine, s, home } = setup("arsenal");
  rich(s);
  s.provinces[home].buildings = { ...s.provinces[home].buildings, training_grounds: 2 };
  const train = (state) => { const x = ok(give(engine, state, "p1", "Recruit", { provinceId: home, unit: "men_at_arms" })); const j = x.provinces[home].recruitment[0]; return { paid: j.paid, h: (j.finishAt - j.startedAt) / hours(1) }; };
  const plain = train(s), cheap = train(finished(structuredClone(s)));
  assert.deepEqual(cheap.paid, { ...plain.paid, gold: Math.round(plain.paid.gold * 0.7) });
  assert.ok(Math.abs(cheap.h - plain.h * 0.65) < 1e-3);
  assert.equal(realmCost(rules, world, s, "west", "force", { gold: 100 }).gold, 100, "not before it is finished");
});

test("lodge: buildings and forts cost less of everything and go up sooner", () => {
  const { engine, s, home } = setup("lodge");
  rich(s);
  const build = (state) => { const x = ok(give(engine, state, "p1", "Build", { provinceId: home, building: "fortifications" })); return x.provinces[home].construction[0]; };
  const plain = build(s), cheap = build(finished(structuredClone(s)));
  for (const [r, v] of Object.entries(plain.paid)) assert.equal(cheap.paid[r], Math.round(v * 0.55));
  assert.ok(Math.abs(cheap.finishAt / plain.finishAt - 0.55) < 1e-6);
});

test("hospital: wounds heal faster and armies cost less gold", () => {
  const { world, s, home } = setup("hospital");
  const a = Object.values(s.armies).find((x) => x.owner === "west" && x.role === "field");
  Object.assign(a, { location: home, units: { men_at_arms: 3 }, lost: { men_at_arms: 1 } });
  const [upkeep, heal] = [realmUpkeep(rules, world, s).west.armies, armyRecovery(rules, world, s, a)];
  finished(s);
  const after = realmUpkeep(rules, world, s).west.armies;
  assert.ok(Math.abs(after.gold - upkeep.gold * 0.85) < 1e-9);
  assert.equal(after.grain, upkeep.grain);
  assert.ok(Math.abs(armyRecovery(rules, world, s, a).perDay.men_at_arms - heal.perDay.men_at_arms * 1.75) < 1e-9);
  assert.equal(realmHours(rules, world, s, "west", "force", 10), 10);
});

test("others see how far it stands, not the work under way; the finished work is news to all", () => {
  const { engine, s } = setup();
  rich(s);
  const begun = ok(give(engine, finished(s, "west", 2), "p1", "BuildGreatWork"));
  assert.deepEqual(engine.visibleState(begun, "p2").greatWorks, { west: { stage: 2, job: null } });
  assert.ok(engine.visibleState(begun, "p1").greatWorks.west.job);
  assert.ok(!engine.visibleState(begun, "p2").events.some((e) => e.type.startsWith("GreatWork")));
  const done = engine.advanceTo(begun, begun.greatWorks.west.job.finishAt);
  assert.deepEqual(last(engine.visibleState(done, "p2"), "GreatWorkCompleted"), { realm: "west", provinceId: done.realms.west.capital, kind: "cathedral" });
});
