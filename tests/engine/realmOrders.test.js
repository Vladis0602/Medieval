// Standing orders of a whole realm (M12, D-167), on the tiny test map (west at war with east).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, levyLimit, moraleTarget, nextStartOf, trainingHeld, upkeepPct, visibleState } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", I = "prov_ironhold";
const { limitPct, max } = rules.data.economy.realmOrders;

function setup() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  for (const [pid, p] of Object.entries(s.provinces)) {
    p.morale = moraleTarget(rules, world, s, pid).target;
    p.levyPool = levyLimit(rules, world.provinces[pid], p);
  }
  Object.assign(s.realms.west.resources, { manpower: 5000, gold: 50000, grain: 50000, iron: 5000, horses: 5000, timber: 5000 });
  return s;
}
const give = (state, type, payload) => engine.applyOrder(state, order("player_1", type, payload), state.time);
function ok(state, type, payload) {
  const r = give(state, type, payload);
  assert.equal(r.ok, true, `${type} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
const no = (state, payload, code) => { const r = give(state, "SetRealmOrder", payload); assert.equal(r.code, code, r.reason); };
const done = (s) => s.events.filter((e) => e.type === "RealmOrderCarriedOut").map((e) => e.payload);
const HOME = { kind: "SendLeviesHome", season: "summer" };
const RAISE = { kind: "RaiseLevies", season: "summer", unit: "levy_spearmen" };
const SUMMER = nextStartOf(rules, world, 0, "summer");

test("orders are checked: fields, seasons, contradictions, number, province", () => {
  const s = setup();
  no(s, { kind: "SendLeviesHome" }, "BadPayload");
  no(s, { ...HOME, maxPct: 50 }, "BadPayload");
  no(s, { ...HOME, season: "monsoon" }, "UnknownSeason");
  assert.equal(give(s, "SetRealmOrder", { ...RAISE, unit: "knights" }).ok, false);
  assert.equal(give(s, "SetRealmOrder", { ...RAISE, provinceId: I }).ok, false, "not his province");
  no(s, { kind: "LimitRecruiting", maxPct: limitPct.max + 1 }, "BadPayload");
  no(s, { ...HOME, id: "rule_9" }, "UnknownRealmOrder");
  const one = ok(s, "SetRealmOrder", HOME);
  no(one, HOME, "AlreadySet");
  no(one, RAISE, "Contradiction");
  const limit = ok(s, "SetRealmOrder", { kind: "LimitRecruiting", maxPct: 50 });
  no(limit, { kind: "LimitRecruiting", maxPct: 60 }, "OneLimit");
  const full = structuredClone(s);
  full.players.player_1.realmOrders = Array.from({ length: max }, (_, i) => ({ id: `r${i}`, kind: "LimitRecruiting", maxPct: 10 + i }));
  no(full, HOME, "TooManyOrders");
});

test("in a one-year match the first season doesn't come again", () => {
  const scenario = { ...files.scenario, victory: { ...files.scenario.victory, matchYears: 1 } };
  const year = createEngine(rules, { world: buildWorld(rules, files.map, scenario) });
  const r = (season) => year.applyOrder(setup(), order("player_1", "SetRealmOrder", { ...HOME, season }), 0);
  assert.equal(r("spring").code, "SeasonPast");
  assert.ok(r("winter").ok);
});

test("an order can be changed and deleted, and nobody else sees it", () => {
  let s = ok(setup(), "SetRealmOrder", HOME);
  const { id } = s.players.player_1.realmOrders[0];
  s = ok(s, "SetRealmOrder", { ...RAISE, id });
  assert.deepEqual(s.players.player_1.realmOrders, [{ id, kind: "RaiseLevies", season: "summer", unit: "levy_spearmen", provinceId: null }]);
  const east = Object.values(s.players).find((p) => p.realmId === "east").id;
  assert.deepEqual(visibleState(rules, world, s, east).players.player_1.realmOrders, []);
  assert.equal(visibleState(rules, world, s, "player_1").players.player_1.realmOrders.length, 1);
  assert.deepEqual(ok(s, "ClearRealmOrder", { id }).players.player_1.realmOrders, []);
  assert.equal(give(s, "ClearRealmOrder", { id: "rule_99" }).code, "UnknownRealmOrder");
});

test("raise levies: every ready company musters when the season begins, once", () => {
  const s = ok(setup(), "SetRealmOrder", RAISE);
  assert.deepEqual(done(engine.advanceTo(s, SUMMER - 1)), []);
  const t = engine.advanceTo(s, SUMMER + hours(5));
  const [p, ...more] = done(t);
  assert.equal(more.length, 0);
  assert.ok(p.companies > 0 && p.provinces > 1);
  assert.equal(t.events.filter((e) => e.type === "LeviesRaised").length, p.provinces);
  const one = engine.advanceTo(ok(setup(), "SetRealmOrder", { ...RAISE, provinceId: W }), SUMMER + hours(1));
  assert.deepEqual(one.events.filter((e) => e.type === "LeviesRaised").map((e) => e.payload.provinceId), [W]);
});

test("send levies home: the called-up go, those without a home stay; an army abroad follows on its return", () => {
  let s = ok(ok(setup(), "SetRealmOrder", HOME), "RaiseLevies", { provinceId: W, units: { levy_spearmen: 2 } });
  s = engine.advanceTo(s, hours(3));
  const before = s.armies.army_1.units.levy_spearmen;
  const t = engine.advanceTo(s, SUMMER + hours(1));
  assert.deepEqual(t.armies.army_1.homes, {});
  assert.ok(Math.abs(t.armies.army_1.units.levy_spearmen - (before - 2)) < 0.2);
  assert.equal(done(t).length, 1);
  // On a road when the season begins: later, once it stands in its own land.
  const away = structuredClone(engine.advanceTo(s, SUMMER - hours(1)));
  const gone = ok(away, "Move", { armyId: "army_1", provinceId: G });
  const marching = engine.advanceTo(gone, SUMMER + 1);
  if (marching.armies.army_1.move || marching.armies.army_1.road) {
    assert.equal(done(marching)[0].waiting, 1);
    assert.deepEqual(marching.players.player_1.realmOrders[0].waiting, ["army_1"]);
  }
  const back = engine.advanceTo(gone, SUMMER + days(5));
  if (back.provinces[G].owner === "west" && !back.armies.army_1.move) assert.deepEqual(back.armies.army_1.homes, {});
});

test("limit on upkeep: a company waits, and is trained once the limit is lifted", () => {
  const base = setup();
  base.provinces[W].buildings.training_grounds = 2;
  const now = upkeepPct(rules, world, base, "west");
  const maxPct = Math.min(limitPct.max, Math.floor(now));
  assert.ok(now > limitPct.min, `upkeep ${now}% is above the lowest limit`);
  let s = ok(base, "SetRealmOrder", { kind: "LimitRecruiting", maxPct });
  assert.ok(trainingHeld(rules, world, s, "west", "men_at_arms"));
  const unit = "men_at_arms";
  s = engine.advanceTo(ok(s, "Recruit", { provinceId: W, unit }), hours(3));
  assert.equal(s.provinces[W].recruitment[0].startedAt, null, "it waits");
  const { id } = s.players.player_1.realmOrders[0];
  assert.notEqual(ok(s, "ClearRealmOrder", { id }).provinces[W].recruitment[0].startedAt, null);
  s = structuredClone(s);
  s.players.player_1.realmOrders[0].maxPct = 100000;
  assert.notEqual(engine.advanceTo(s, s.time + hours(1)).provinces[W].recruitment[0].startedAt, null, "upkeep is below the limit: it starts by itself");
});

test("one jump gives the same as many small steps", () => {
  let s = ok(ok(setup(), "SetRealmOrder", RAISE), "SetRealmOrder", { ...HOME, season: "autumn" });
  s = ok(s, "SetRealmOrder", { kind: "LimitRecruiting", maxPct: 60 });
  const end = nextStartOf(rules, world, 0, "autumn") + hours(6);
  let steps = s;
  for (let t = 0; t < end; t += hours(5) + 777) steps = engine.advanceTo(steps, t);
  assert.deepEqual(engine.advanceTo(steps, end), engine.advanceTo(s, end));
  assert.deepEqual(done(engine.advanceTo(s, end)).map((p) => p.kind), ["RaiseLevies", "SendLeviesHome"]);
});

test("while a steward rules, the realm's orders rest", () => {
  const s = structuredClone(ok(setup(), "SetRealmOrder", RAISE));
  s.players.player_1.steward = { personality: "default", since: 0, before: {}, offers: [] };
  assert.deepEqual(done(engine.advanceTo(s, SUMMER + hours(2))), []);
});
