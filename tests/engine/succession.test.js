// Rulers' age, death, heirs, the succession crisis and revolts (M8, GDD §11, D-132).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, crisisOf, deathChance, moraleTarget, revoltRisk, REBELS } from "../../engine/index.js";
import { commanderFate } from "../../engine/captives.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const T = rules.data.traits.succession;
const W = "prov_westmarch", G = "prov_greenwood", I = "prov_ironhold";
const KING = "char_1", BERTRAM = "char_2";
const YEAR = days(rules.terrain.seasons.lengthDays * rules.terrain.seasons.order.length);
const fresh = (gameSeed = 7) => structuredClone(engine.createGame({ gameSeed, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
const send = (s, realm, type, payload) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
const events = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);
/** East executes the king of west; he has this age, and the state may be changed first. */
function beheaded({ age = 40, gameSeed = 7, change = () => {} } = {}) {
  const s = fresh(gameSeed);
  Object.assign(s.characters[KING], { age, status: "captured", captivity: { realm: "east", since: 0, ransom: null } });
  change(s);
  const r = send(s, "east", "Execute", { characterId: KING });
  assert.ok(r.ok, r.reason);
  return structuredClone(r.state);
}
/** Greenwood is restless and nobody guards it. */
const restless = (s) => { s.provinces[G].morale = 0; }; // it recovers by 1 an hour

test("everyone turns a year older at the new year, the dead don't", () => {
  const s = fresh();
  s.characters.char_3.status = "dead";
  const before = engine.advanceTo(s, YEAR - hours(1)), after = engine.advanceTo(s, YEAR);
  assert.equal(before.characters[BERTRAM].age, s.characters[BERTRAM].age);
  assert.equal(after.characters[BERTRAM].age, s.characters[BERTRAM].age + 1);
  assert.equal(after.characters.char_3.age, s.characters.char_3.age);
});

test("the chance to die of age: none when young, then more each year, up to a limit", () => {
  const { fromAge, chancePerYear, max } = T.oldAge;
  assert.equal(deathChance(rules, fromAge - 1), 0);
  assert.equal(deathChance(rules, fromAge), chancePerYear);
  assert.ok(Math.abs(deathChance(rules, 93) - 0.098) < 1e-9);
  assert.equal(deathChance(rules, 500), max);
});

test("over many games an old ruler dies as often as the chance says, a young one never", () => {
  const dead = (age) => {
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const s = fresh(i);
      s.characters[KING].age = age;
      s.time = days(7) - hours(1);
      s.tick = Math.round(s.time / rules.time.economyTickMs);
      n += events(engine.advanceTo(s, days(7)), "RulerDied").some((e) => e.realm === "west") ? 1 : 0;
    }
    return n / 300;
  };
  assert.ok(Math.abs(dead(110) - deathChance(rules, 110)) < 0.06);
  assert.equal(dead(30), 0);
});

test("a ruler with a grown child: a made-up heir takes over", () => {
  const s = beheaded({ age: 50 });
  const e = events(s, "RulerDied")[0];
  const heir = s.characters[s.realms.west.rulerId];
  assert.deepEqual([e.cause, e.heir.id, e.heir.was, e.age], ["executed", heir.id, "child", 50]);
  assert.ok(heir.age >= T.heir.grownAge && heir.age <= 50 - T.heir.parentAge);
  assert.deepEqual([heir.role, heir.status, heir.location, heir.realmId], ["ruler", "free", W, "west"]);
  assert.deepEqual([s.characters[KING].status, s.characters[KING].captivity], ["dead", null]);
});

test("a young ruler: the best free commander takes over and keeps his army; without one, a relative", () => {
  const s = beheaded({ age: 20, change: (x) => { x.characters[BERTRAM].armyId = "army_1"; x.armies.army_1.commanderId = BERTRAM; x.characters[BERTRAM].martial = 9; } });
  assert.deepEqual([s.realms.west.rulerId, s.characters[BERTRAM].role, s.armies.army_1.commanderId], [BERTRAM, "ruler", BERTRAM]);
  assert.equal(events(s, "RulerDied")[0].heir.was, "commander");
  const alone = beheaded({ age: 20, change: (x) => { for (const id of [BERTRAM, "char_3"]) x.characters[id].status = "dead"; } });
  assert.equal(events(alone, "RulerDied")[0].heir.was, "relative");
});

test("a ruler can fall in battle: his army loses its commander and the realm its ruler", () => {
  let s;
  for (let i = 0; i < 60 && s?.characters[KING].status !== "dead"; i++) {
    s = fresh(i);
    s.armies.army_1.commanderId = KING;
    s.characters[KING].armyId = "army_1";
    const ctx = { rules, world, emit() {}, schedule() {}, cancel() {} };
    commanderFate(s, ctx, s.armies.army_1, "destroyed", { id: "battle_1", realm: "east" });
  }
  assert.equal(s.characters[KING].status, "dead");
  assert.notEqual(s.realms.west.rulerId, KING);
  assert.equal(s.armies.army_1.commanderId, null);
});

test("the crisis: morale heads 15 lower for 3 days, also without the dead king's own traits", () => {
  const s = beheaded();
  const { parts } = moraleTarget(rules, world, s, G);
  assert.equal(parts.deeds, T.crisis.moraleAdd);
  assert.equal(crisisOf(s, "west").until, days(T.crisis.days));
  assert.equal(crisisOf(s, "east"), null);
  assert.equal(crisisOf(engine.advanceTo(s, days(T.crisis.days)), "west"), null);
});

test("revolt risk: low morale, not the capital, nobody guarding, no siege, only in a crisis", () => {
  const s = beheaded({ change: restless });
  s.provinces[W].morale = 5;
  assert.deepEqual(revoltRisk(rules, s, G), { chance: T.revolt.chancePerDay, nextAt: days(1), cause: "crisis", missing: 1 });
  assert.equal(revoltRisk(rules, { ...s, time: days(1) }, G).nextAt, days(2));
  assert.equal(revoltRisk(rules, { ...s, time: days(2.5) }, G).nextAt, days(3));
  assert.equal(revoltRisk(rules, s, W), null, "the capital");
  const but = (change) => { const x = structuredClone(s); change(x); return revoltRisk(rules, x, G); };
  assert.equal(but((x) => { x.provinces[G].morale = T.revolt.belowMorale; }), null);
  assert.equal(but((x) => { x.armies.army_1.location = G; }), null, "guarded");
  assert.equal(but((x) => { x.provinces[G].occupation = { realm: "east" }; }), null);
  assert.equal(but((x) => { x.realms.west.deeds = []; }), null);
});

/** Kingdoms in crisis until Greenwood revolts. */
function revolted() {
  for (let i = 0; i < 60; i++) {
    const start = beheaded({ gameSeed: i, change: (s) => { restless(s); s.characters[BERTRAM].location = G; } });
    const end = engine.advanceTo(start, days(4));
    if (events(end, "ProvinceRevolted").length) return { start, end };
  }
  throw new Error("no revolt in 60 games");
}

test("a revolt: the province is independent with its garrison, and can be taken back", () => {
  const { start, end } = revolted();
  assert.deepEqual(events(end, "ProvinceRevolted")[0], { provinceId: G, realm: "west", to: REBELS, lostConstruction: 0, lostRecruitment: 0 });
  assert.equal(end.provinces[G].owner, REBELS);
  const there = Object.values(end.armies).filter((a) => a.location === G);
  assert.deepEqual(there.map((a) => [a.owner, a.role, a.units]), [[REBELS, "garrison", { levy_spearmen: 1 }]]);
  assert.equal(end.characters[BERTRAM].location, W, "a lord there gets away to the capital");
  let s = start;
  for (let t = 1; t <= 32; t++) s = engine.advanceTo(s, hours(t * 3));
  assert.deepEqual(s, end, "the same in one jump or many steps");
  const strong = structuredClone(end);
  strong.armies.army_1.units = { men_at_arms: 12 };
  const r = send(strong, "west", "Move", { armyId: "army_1", provinceId: G });
  assert.ok(r.ok, r.reason);
  assert.equal(engine.advanceTo(r.state, strong.time + days(14)).provinces[G].owner, "west");
});

test("about one restless province in five revolts each day; a guarded one never does", () => {
  let first = 0, guarded = 0;
  for (let i = 0; i < 200; i++) {
    first += events(engine.advanceTo(beheaded({ gameSeed: i, change: restless }), days(1)), "ProvinceRevolted").length;
    if (i < 40) guarded += events(engine.advanceTo(beheaded({ gameSeed: i, change: (s) => { restless(s); s.armies.army_1.location = G; } }), days(3)), "ProvinceRevolted").length;
  }
  assert.ok(Math.abs(first / 200 - T.revolt.chancePerDay) < 0.1, `${first}`);
  assert.equal(guarded, 0);
});

test("a second death in a crisis starts its days anew, and the old checks no longer count", () => {
  const s = engine.advanceTo(beheaded({ age: 50 }), days(1) + hours(5));
  const again = structuredClone(s);
  const heir = again.realms.west.rulerId;
  Object.assign(again.characters[heir], { status: "captured", captivity: { realm: "east", since: 0, ransom: null } });
  const r = send(again, "east", "Execute", { characterId: heir });
  assert.equal(crisisOf(r.state, "west").until, again.time + days(T.crisis.days));
  assert.equal(r.state.realms.west.deeds.filter((d) => d.deed === "succession").length, 1);
  const none = structuredClone(r.state);
  restless(none);
  assert.equal(events(engine.advanceTo(none, days(2) + hours(4)), "ProvinceRevolted").length, 0, "no check at day 2 of the old crisis");
});
