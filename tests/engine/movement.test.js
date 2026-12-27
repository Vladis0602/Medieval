// Movement (M5, D-093): travel times (mirror of tools/maplib.py), route finding, the Move and
// Redirect orders and the scheduled ArmyArrived, on the tiny test map. West owns Westmarch and
// Greenwood, east owns Ironhold and Highcrag, Fenmoor is an independent minor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createEngine, buildWorld, climateZone, speedIn, linkHours, weatherAttrition, findRoute, armyStarts, previewMove,
  canEnter, armyLosses, armyLinkHours, legFraction, seasonAt, hours, days, pairKey,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const T = rules.terrain;
const H = hours(1);
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/** A west game, at peace with east unless `war` (the scenario starts them at war). Army army_1
 * (west) stands in Westmarch. At war, east's army in Ironhold is removed so marches meet no
 * battle (battles are tested in battles.test.js). */
function setup({ war = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "player_1", realmId: "west" }] }));
  if (!war) delete s.relations[pairKey("west", "east")];
  else delete s.armies.army_2;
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
}
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);
const westArmy = (s) => s.armies.army_1;

test("speed, link time and weather attrition match tools/maplib.py on the Europe map", async () => {
  const eu = await loadMapFiles("europe", "1200");
  const provs = eu.map.provinces;
  const classes = [...new Set(Object.values(rules.units).map((u) => u.terrainClass))].sort();
  const cases = [];
  provs.filter((p) => p.neighbors.length).forEach((p, i) => { // Crete has none by land
    const season = T.seasons.order[i % 4];
    const cls = classes[i % classes.length];
    const n = p.neighbors[i % p.neighbors.length];
    const b = provs.find((q) => q.id === n.id);
    cases.push({ p, b, link: n.link, km: n.km, cls, speed: 3 + (i % 5), season, roadA: i % 3, roadB: (i + 1) % 3, winter: i % 2 ? 0.5 : 1, landA: i % 2 ? 1 : T.movement.enemyLand, landB: i % 3 ? T.forcedMarch.speed : 1, own: i % 7 === 0 });
  });
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import speed_in, link_hours, attrition",
    "cases = json.load(sys.stdin)",
    "print(json.dumps([[speed_in(c['p'], c['cls'], c['speed'], c['season'], c['roadA'], c['winter'], c['landA']),",
    "  link_hours(c['p'], c['b'], c['link'], c['km'], c['cls'], c['speed'], c['season'], c['roadA'], c['roadB'], c['winter'], c['landA'], c['landB']),",
    "  attrition(c['p'], c['season'], c['cls'], c['own'])] for c in cases]))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify(cases), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const expected = JSON.parse(py.stdout);
  cases.forEach((c, i) => {
    const a = { ...c.p, climate: climateZone(T, c.p) };
    const b = { ...c.b, climate: climateZone(T, c.b) };
    const [speed, lh, attr] = expected[i];
    assert.ok(near(speedIn(T, a, c.cls, c.speed, c.season, c.roadA, c.winter, c.landA), speed), `case ${i} speed`);
    assert.ok(near(linkHours(T, a, b, c.link, c.km, c.cls, c.speed, c.season, c.roadA, c.roadB, c.winter, c.landA, c.landB), lh), `case ${i} link hours`);
    assert.equal(Math.round(weatherAttrition(T, a, c.season, c.cls, c.own) * 100) / 100, attr, `case ${i} attrition`);
  });
});

test("an army crosses a link at the pace of its slowest unit; roads help their owner only", () => {
  const s = setup();
  const knightsOnly = { owner: "west", units: { knights: 2 } };
  const mixed = { owner: "west", units: { knights: 2, levy_spearmen: 3 } };
  const fast = armyLinkHours(rules, world, s, knightsOnly, WM, GW, "spring");
  const slow = armyLinkHours(rules, world, s, mixed, WM, GW, "spring");
  assert.ok(slow > fast, `levies slow the knights down: ${slow} vs ${fast}`);
  // Greenwood is forest: a West road there shortens West's march, not East's.
  const roads = structuredClone(s);
  roads.provinces[GW].buildings.road = 2;
  assert.ok(armyLinkHours(rules, world, roads, mixed, WM, GW, "spring") < slow, "own road helps");
  const eastArmy = { owner: "east", units: mixed.units };
  assert.equal(armyLinkHours(rules, world, roads, eastArmy, WM, GW, "spring"), armyLinkHours(rules, world, s, eastArmy, WM, GW, "spring"), "a foreign road does not");
  // Winter is slower than spring through the forest.
  assert.ok(armyLinkHours(rules, world, s, mixed, WM, GW, "winter") > slow);
});

test("enemy land slows the half of a road that lies in it, an ally's or a minor's doesn't (D-174)", () => {
  const slow = rules.terrain.movement.enemyLand;
  const army = { owner: "west", units: { men_at_arms: 1 } };
  const h = (s, a, b) => armyLinkHours(rules, world, s, army, a, b, "summer");
  const [peace, war] = [setup(), setup({ war: true })];
  assert.ok(near(h(war, IH, HC), h(peace, IH, HC) / slow), "a road between two enemy cities");
  const n = world.provinces[WM].neighbors.find((x) => x.id === GW);
  const taken = structuredClone(war);
  taken.provinces[GW].owner = "east";
  const half = (n.km / 2) / speedIn(T, world.provinces[GW], "heavy_infantry", rules.units.men_at_arms.speed, "summer");
  assert.ok(near(h(taken, WM, GW) - h(war, WM, GW), half * (1 / slow - 1)), "only the enemy's half");
  assert.equal(h(war, WM, FM), h(peace, WM, FM), "independent land is no enemy land");
});

test("the pace of a match speeds up every march and slows down building (D-173)", () => {
  const start = (pace) => engine.createGame({ gameSeed: 3, pace, players: [{ id: "player_1", realmId: "west" }] });
  const { swift } = rules.data.time.paces;
  assert.equal(start().pace, rules.data.time.defaultPace);
  const [a, b] = [start("classic"), start("swift")];
  assert.ok(near(armyLinkHours(rules, world, a, westArmy(a), WM, GW, "spring"), swift.marchSpeed * armyLinkHours(rules, world, b, westArmy(b), WM, GW, "spring")));
  const finish = (s) => ok(s, "Build", { provinceId: WM, building: "farmland" }).provinces[WM].construction[0].finishAt;
  assert.equal(finish(b), swift.buildTime * finish(a));
  assert.throws(() => start("toString"), /unknown pace/);
  assert.equal(engine.visibleState(b, "player_1").pace, "swift");
});

test("armies may enter their own land, minors and enemies at war, never a realm at peace", () => {
  const peace = setup();
  assert.equal(canEnter(peace, "west", GW), true);
  assert.equal(canEnter(peace, "west", FM), true, "minors can be attacked any time");
  assert.equal(canEnter(peace, "west", IH), false, "at peace with east");
  const war = setup({ war: true });
  assert.equal(canEnter(war, "west", IH), true);
  assert.equal(canEnter(war, "west", "prov_nowhere"), false);
});

test("routes take the fastest total time, avoid realms at peace and are deterministic", () => {
  const peace = setup();
  const army = westArmy(peace);
  const start = [{ province: WM, at: 0 }];
  // Highcrag (east) is unreachable at peace; Fenmoor is reachable directly.
  assert.equal(findRoute(rules, world, peace, army, start, HC), null);
  assert.deepEqual(findRoute(rules, world, peace, army, start, FM).path, [WM, FM]);
  const war = setup({ war: true });
  const r = findRoute(rules, world, war, army, start, HC);
  assert.ok(r, "a route exists at war");
  assert.equal(r.path[0], WM);
  assert.equal(r.path.at(-1), HC);
  // The returned time is the sum of the links, each timed at the season it starts.
  let t = 0;
  for (let i = 1; i < r.path.length; i++) {
    t += armyLinkHours(rules, world, war, army, r.path[i - 1], r.path[i], seasonAt(T, t, world.scenario.startSeason)) * H;
  }
  assert.ok(near(r.arriveAt, t), `${r.arriveAt} vs ${t}`);
  // Every alternative route is at least as slow.
  for (const alt of [[WM, GW, IH, HC], [WM, FM, IH, HC], [WM, FM, HC], [WM, GW, FM, HC]]) {
    let u = 0;
    for (let i = 1; i < alt.length; i++) u += armyLinkHours(rules, world, war, army, alt[i - 1], alt[i], seasonAt(T, u, world.scenario.startSeason)) * H;
    assert.ok(r.arriveAt <= u + 1e-6, `${alt.join(">")} is faster: ${u} < ${r.arriveAt}`);
  }
  assert.deepEqual(findRoute(rules, world, war, army, start, HC), r);
});

test("the route preview gives each step's arrival, season and losses to hunger and weather", () => {
  const war = setup({ war: true });
  const p = previewMove(rules, world, war, westArmy(war), 0, { province: HC });
  assert.equal(p.steps.length, p.path.length - 1);
  assert.ok(near(p.steps.at(-1).arriveAt, p.arriveAt));
  for (const step of p.steps) {
    assert.deepEqual(step.losses, armyLosses(rules, world, war, westArmy(war), step.province, step.season));
    assert.equal(step.season, seasonAt(T, step.arriveAt, world.scenario.startSeason));
  }
});

test("Move: the army steps province by province and arrives at the planned time", () => {
  let s = setup({ war: true });
  const plan = findRoute(rules, world, s, westArmy(s), [{ province: WM, at: 0 }], HC);
  s = ok(s, "Move", { armyId: "army_1", provinceId: HC });
  const a = westArmy(s);
  assert.equal(a.location, WM, "it stays in Westmarch until the first link ends");
  assert.equal(a.move.dest, HC);
  assert.equal(a.move.leg.a, WM);
  assert.equal(a.move.leg.b, plan.path[1]);
  assert.deepEqual(eventsOf(s, "ArmyMoveOrdered").at(-1).payload.route, plan.path);
  s = engine.advanceTo(s, a.move.leg.endAt);
  assert.equal(westArmy(s).location, plan.path[1]);
  assert.equal(eventsOf(s, "ArmyArrived").at(-1).payload.final, plan.path.length === 2);
  s = engine.advanceTo(s, Math.ceil(plan.arriveAt) + plan.path.length);
  assert.equal(westArmy(s).location, HC);
  assert.equal(westArmy(s).move, null);
  const arrived = eventsOf(s, "ArmyArrived");
  assert.equal(arrived.length, plan.path.length - 1);
  assert.equal(arrived.at(-1).payload.final, true);
});

test("Move and Redirect are validated", () => {
  const s = setup();
  no(s, "Move", { armyId: "army_9", provinceId: GW }, "UnknownArmy");
  no(s, "Move", { armyId: "army_2", provinceId: GW }, "NotOwner");
  no(s, "Move", { armyId: "army_1", provinceId: WM }, "AlreadyThere");
  no(s, "Move", { armyId: "army_1", provinceId: "prov_nowhere" }, "UnknownProvince");
  no(s, "Move", { armyId: "army_1", provinceId: IH }, "CannotEnter");
  no(s, "Redirect", { armyId: "army_1", provinceId: GW }, "NotMoving");
  const two = structuredClone(s);
  two.armies.army_x = { id: "army_x", owner: "west", location: WM, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null };
  const moving = ok(two, "Move", { armyId: "army_1", provinceId: GW });
  no(moving, "Move", { armyId: "army_1", provinceId: FM }, "AlreadyMoving");
  no(moving, "Merge", { armyId: "army_x", intoArmyId: "army_1" }, "ArmyMoving");
  no(moving, "Split", { armyId: "army_1", units: { levy_spearmen: 1 } }, "ArmyMoving");
  // A garrison cannot march.
  const g = structuredClone(s);
  g.armies.army_1.role = "garrison";
  no(g, "Move", { armyId: "army_1", provinceId: GW }, "NotFieldArmy");
  // No route: Highcrag would be enterable, but every way in crosses east's closed Ironhold or the
  // Fenmoor strait, so close Fenmoor too by giving it to east.
  const shut = setup({ war: true });
  shut.provinces[HC].owner = "minor_fenmoor";
  delete shut.relations[pairKey("west", "east")];
  shut.provinces[FM].owner = "east";
  no(shut, "Move", { armyId: "army_1", provinceId: HC }, "NoRoute");
});

test("Redirect mid-link: turning back takes the time already spent", () => {
  let s = setup();
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  const leg = westArmy(s).move.leg;
  const span = leg.endAt - leg.startAt;
  const t = leg.startAt + Math.round(span * 0.25);
  s = engine.advanceTo(s, t);
  assert.ok(near(legFraction(westArmy(s).move.leg, t), 0.25, 1e-3));
  s = ok(s, "Redirect", { armyId: "army_1", provinceId: WM }, t);
  const back = westArmy(s).move.leg;
  assert.equal(eventsOf(s, "ArmyRedirected").at(-1).payload.turnedBack, true);
  assert.equal(back.toFrac, 0);
  assert.ok(Math.abs((back.endAt - t) - (t - leg.startAt)) <= 1, "back in as long as it marched");
  s = engine.advanceTo(s, back.endAt);
  assert.equal(westArmy(s).location, WM);
  assert.equal(westArmy(s).move, null);
  // The cancelled arrival in Greenwood never fires.
  s = engine.advanceTo(s, leg.endAt + H);
  assert.equal(westArmy(s).location, WM);
  assert.equal(eventsOf(s, "ArmyArrived").length, 1);
});

test("Redirect mid-link: going on when that end is faster for the new destination", () => {
  let s = setup();
  s = ok(s, "Move", { armyId: "army_1", provinceId: GW });
  const leg = westArmy(s).move.leg;
  const t = leg.startAt + Math.round((leg.endAt - leg.startAt) * 0.9);
  s = engine.advanceTo(s, t);
  const starts = armyStarts(rules, world, s, westArmy(s), t);
  assert.equal(starts.length, 2);
  // Fenmoor borders both ends; at 90% of the way to Greenwood the Westmarch side is 90% back.
  const plan = findRoute(rules, world, s, westArmy(s), starts, FM);
  s = ok(s, "Redirect", { armyId: "army_1", provinceId: FM }, t);
  const ev = eventsOf(s, "ArmyRedirected").at(-1).payload;
  assert.deepEqual(ev.route, plan.path);
  assert.equal(ev.turnedBack, plan.path[0] === WM);
  s = engine.advanceTo(s, Math.ceil(plan.arriveAt) + 2);
  assert.equal(westArmy(s).location, FM);
  assert.equal(westArmy(s).move, null);
});

test("an army stops when the next province can no longer be entered", () => {
  let s = setup({ war: true });
  const plan = findRoute(rules, world, s, westArmy(s), [{ province: WM, at: 0 }], HC);
  assert.ok(plan.path.length >= 3, "route goes through at least one province");
  s = ok(s, "Move", { armyId: "army_1", provinceId: HC });
  // Peace before the first step ends: east's land is closed.
  delete s.relations[pairKey("west", "east")];
  const first = westArmy(s).move.leg;
  s = engine.advanceTo(s, first.endAt);
  const next = plan.path[2];
  if (s.provinces[next].owner === "east") {
    assert.equal(westArmy(s).move, null);
    assert.equal(eventsOf(s, "ArmyMoveBlocked").at(-1).payload.blockedAt, next);
  }
  assert.equal(westArmy(s).location, plan.path[1]);
});

test("movement is deterministic and catch-up equals small steps", () => {
  const move = { orderId: "o_move", playerId: "player_1", issuedAt: 0, type: "Move", payload: { armyId: "army_1", provinceId: HC } };
  const start = () => engine.applyOrder(setup({ war: true }), move, 0).state;
  const end = days(16); // levies through forest and a pass in enemy land: about 13 game days
  const once = engine.advanceTo(start(), end);
  assert.deepEqual(engine.advanceTo(start(), end), once, "same seed and orders, same state");
  let stepped = start();
  for (let t = hours(1) + 17; t < end; t += hours(1) + 17) stepped = engine.advanceTo(stepped, t);
  assert.deepEqual(engine.advanceTo(stepped, end), once, "one call equals many small steps");
  assert.equal(once.armies.army_1.location, HC);
});

test("a unit with maxCount can't be recruited past it, counting armies and the queue", () => {
  const capped = { ...rules, units: { ...rules.units, men_at_arms: { ...rules.units.men_at_arms, maxCount: 2 } } };
  const eng = createEngine(capped, { world });
  let s = structuredClone(eng.createGame({ gameSeed: 3, players: [{ id: "player_1", realmId: "west" }] }));
  s.provinces[WM].buildings.training_grounds = 2;
  s.realms.west.resources = { gold: 50_000, grain: 50_000, timber: 50_000, iron: 50_000, horses: 5_000, manpower: 5_000 };
  s.armies.army_1.units.men_at_arms = 1;
  const rec = (st) => eng.applyOrder(st, order("player_1", "Recruit", { provinceId: WM, unit: "men_at_arms" }), st.time);
  const r1 = rec(s);
  assert.equal(r1.ok, true, r1.reason);
  const r2 = rec(r1.state);
  assert.equal(r2.ok, false);
  assert.equal(r2.code, "MaxCount");
});
