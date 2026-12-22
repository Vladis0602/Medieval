// Capture, ransom, release and execution (M8, GDD §11, D-131).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, fateChances, defaultRansom, deedEffect, moraleTarget, lordProvince } from "../../engine/index.js";
import { commanderFate } from "../../engine/captives.js";
import { sideOf } from "../../engine/battles.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const K = rules.data.traits.captivity;
const W = "prov_westmarch", G = "prov_greenwood", I = "prov_ironhold";
const BERTRAM = "char_2";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const fresh = (gameSeed = 7) => structuredClone(engine.createGame({ gameSeed, players: PLAYERS }));
const send = (s, realm, type, payload) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, r.reason); return structuredClone(r.state); };
const no = (s, code, ...a) => assert.equal(send(s, ...a).code, code);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
/** East holds this lord of west (Bertram by default). */
function held(id = BERTRAM, by = "east", ransom = null) {
  const s = fresh();
  Object.assign(s.characters[id], { status: "captured", captivity: { realm: by, since: 0, ransom } });
  return s;
}
/** Roll the fate of Bertram's army n times: how often each thing happens. */
function fates(how, traits, { n = 2000, foe = "east", role = "commander" } = {}) {
  const count = { captured: 0, dead: 0, free: 0, stays: 0 };
  const base = fresh();
  for (let i = 0; i < n; i++) {
    const s = { gameSeed: i, time: 0, realms: base.realms, characters: { c: { ...base.characters[BERTRAM], id: "c", traits, role, armyId: "a" } } };
    const army = { id: "a", owner: "west", location: G, commanderId: "c" };
    commanderFate(s, { rules, world, emit() {} }, army, how, foe && { id: "battle_1", realm: foe });
    if (army.commanderId) count.stays++; else count[s.characters.c.status]++;
  }
  return Object.fromEntries(Object.entries(count).map(([k, v]) => [k, v / n]));
}
const about = (a, b) => assert.ok(Math.abs(a - b) < 0.035, `${a} vs ${b}`);

test("chances: 50% captured and 20% killed when the army is destroyed, far fewer when it is beaten; traits change them", () => {
  assert.deepEqual(fateChances(rules, [], "destroyed"), { captured: 0.5, killed: 0.2 });
  assert.deepEqual(fateChances(rules, [], "beaten"), { captured: K.beaten.captured, killed: K.beaten.killed });
  const careful = fateChances(rules, ["cautious"], "destroyed");
  near(careful.captured, 0.35); near(careful.killed, 0.2);
  const brave = fateChances(rules, ["brave"], "destroyed"); // 75% + 30%: never more than certain
  near(brave.captured, 0.75 / 1.05); near(brave.captured + brave.killed, 1);
});

test("the dice follow the chances; hunger takes no prisoners; a ruler is captured, not killed", () => {
  const f = fates("destroyed", []);
  about(f.captured, 0.5); about(f.dead, 0.2); about(f.free, 0.3);
  const b = fates("beaten", []);
  about(b.captured, K.beaten.captured); about(b.dead, K.beaten.killed); about(b.stays, 1 - K.beaten.captured - K.beaten.killed);
  assert.equal(fates("destroyed", ["brave"], { foe: null, n: 50 }).free, 1);
  const r = fates("destroyed", [], { role: "ruler" });
  about(r.captured, 0.7); assert.equal(r.dead, 0);
});

/** Bertram with one company attacks the whole eastern army in Ironhold's approach, in game after game. */
function lostBattle(gameSeed) {
  const s = fresh(gameSeed);
  Object.assign(s.armies.army_1, { units: { levy_spearmen: 1 }, homes: {}, commanderId: BERTRAM, location: W });
  Object.assign(s.characters[BERTRAM], { armyId: "army_1" });
  Object.assign(s.armies.army_2, { units: { knights: 12 }, homes: {}, location: G });
  return ok(s, "west", "Move", { armyId: "army_1", provinceId: G });
}

test("in play: a commander is captured in battle and ransomed back", () => {
  let s = null;
  for (let seed = 1; seed < 40 && s?.characters[BERTRAM].status !== "captured"; seed++) s = engine.advanceTo(lostBattle(seed), days(6));
  const c = s.characters[BERTRAM];
  assert.equal(c.status, "captured");
  const e = s.events.find((x) => x.type === "CommanderCaptured").payload;
  assert.deepEqual([e.realm, e.by, e.characterId, e.ransom], ["west", "east", BERTRAM, null]);
  assert.deepEqual([c.armyId, c.captivity.realm, lordProvince(s, c)], [null, "east", s.realms.east.capital]);
  no(s, "NotFree", "west", "AssignCommander", { characterId: BERTRAM });
  no(s, "NoRansomAsked", "west", "Ransom", { characterId: BERTRAM, gold: 100 });
  const price = defaultRansom(rules, c);
  assert.equal(price, 400 * c.martial);
  s = ok(structuredClone(s), "east", "Ransom", { characterId: BERTRAM, gold: price });
  s.realms.west.resources.gold = price + 5;
  const before = s.realms.east.resources.gold;
  no(s, "WrongPrice", "west", "Ransom", { characterId: BERTRAM, gold: 1 });
  s = ok(s, "west", "Ransom", { characterId: BERTRAM, gold: price });
  assert.deepEqual([s.realms.west.resources.gold, s.realms.east.resources.gold], [5, before + price]);
  assert.deepEqual([s.characters[BERTRAM].status, s.characters[BERTRAM].captivity, s.characters[BERTRAM].location], ["free", null, s.realms.west.capital]);
});

test("the same game always ends the same, in one jump or many steps", () => {
  const start = lostBattle(3);
  let s = start;
  for (let t = 1; t <= 48; t++) s = engine.advanceTo(s, hours(t * 3));
  assert.deepEqual(engine.advanceTo(start, hours(144)), s);
});

test("ransom orders: who may name the price, how much, and who may pay", () => {
  const s = held();
  const usual = defaultRansom(rules, s.characters[BERTRAM]);
  no(s, "NotCaptive", "west", "Ransom", { characterId: "char_1", gold: 5 });
  no(s, "UnknownCharacter", "west", "Ransom", { characterId: "toString", gold: 5 });
  no(s, "BadPayload", "east", "Ransom", { characterId: BERTRAM, gold: 0 });
  no(s, "BadPayload", "east", "Ransom", { characterId: BERTRAM, gold: 2.5 });
  no(s, "TooMuch", "east", "Ransom", { characterId: BERTRAM, gold: usual * K.maxRansomMultiple + 1 });
  no(s, "SamePrice", "east", "Ransom", { characterId: BERTRAM });
  const asked = ok(s, "east", "Ransom", { characterId: BERTRAM, gold: 900 });
  no(asked, "SamePrice", "east", "Ransom", { characterId: BERTRAM, gold: 900 });
  asked.realms.west.resources.gold = 899;
  no(asked, "NotEnoughResources", "west", "Ransom", { characterId: BERTRAM, gold: 900 });
  const back = ok(asked, "east", "Ransom", { characterId: BERTRAM });
  assert.equal(back.characters[BERTRAM].captivity.ransom, null);
  const mine = held(BERTRAM, "minor_fenmoor", 900);
  no(mine, "NotCaptor", "east", "Ransom", { characterId: BERTRAM, gold: 900 });
  no(mine, "NotCaptor", "west", "Release", { characterId: BERTRAM });
  mine.realms.west.resources.gold = 1000;
  assert.equal(ok(mine, "west", "Ransom", { characterId: BERTRAM, gold: 900 }).realms.minor_fenmoor.resources.gold, undefined);
});

test("an independent province asks the usual price at once", () => {
  const s = fresh();
  s.armies.army_1.commanderId = BERTRAM;
  for (let i = 0; i < 50 && s.characters[BERTRAM].status !== "captured"; i++) {
    Object.assign(s.characters[BERTRAM], { status: "free", armyId: "army_1" });
    s.armies.army_1.commanderId = BERTRAM;
    commanderFate(s, { rules, world, emit() {} }, s.armies.army_1, "destroyed", { id: `b${i}`, realm: "minor_fenmoor" });
  }
  assert.equal(s.characters[BERTRAM].captivity.ransom, defaultRansom(rules, s.characters[BERTRAM]));
});

test("released: free at home, and morale rises in the captor's land for 3 days", () => {
  const start = held();
  const before = moraleTarget(rules, world, start, I).target;
  const s = ok(start, "east", "Release", { characterId: BERTRAM });
  assert.deepEqual([s.characters[BERTRAM].status, s.characters[BERTRAM].location], ["free", W]);
  assert.equal(moraleTarget(rules, world, s, I).target, before + K.released.moraleAdd);
  assert.equal(moraleTarget(rules, world, s, W).parts.deeds, 0);
  const later = engine.advanceTo(s, days(K.released.days));
  assert.equal(moraleTarget(rules, world, later, I).parts.deeds, 0);
});

test("executed: dead, his place is free, the captor's land is shocked and his realm fights harder", () => {
  const s = ok(held(), "east", "Execute", { characterId: BERTRAM });
  assert.deepEqual([s.characters[BERTRAM].status, s.characters[BERTRAM].captivity], ["dead", null]);
  assert.equal(moraleTarget(rules, world, s, I).parts.deeds, K.executed.moraleAdd);
  assert.equal(sideOf(rules, s, ["army_1"], W).effects.vengeancePct, K.vengeance.damagePct);
  assert.equal(sideOf(rules, s, ["army_2"], I).effects.vengeancePct, undefined);
  s.time = days(K.vengeance.days);
  assert.equal(deedEffect(s, "west", "damagePct"), 0);
  no(held("char_1"), "RulerProtected", "east", "Execute", { characterId: "char_1" });
  no(held(), "NotCaptor", "west", "Execute", { characterId: BERTRAM });
});

test("the same deed twice starts its days again, it doesn't add up", () => {
  const s = held();
  Object.assign(s.characters.char_3, { status: "captured", captivity: { realm: "east", since: 0, ransom: null } });
  const one = ok(s, "east", "Release", { characterId: BERTRAM });
  one.time = days(1);
  const two = ok(one, "east", "Release", { characterId: "char_3" });
  assert.deepEqual(two.realms.east.deeds, [{ deed: "released", until: days(1 + K.released.days), moraleAdd: K.released.moraleAdd }]);
});

test("a captor who loses his last province frees his captives", () => {
  const s = held();
  for (const p of Object.values(s.provinces)) if (p.owner === "east") Object.assign(p, { owner: "west" });
  Object.assign(s.provinces[I], { owner: "east", fortLevel: 0, fortHp: 0 });
  for (const a of Object.values(s.armies)) if (a.owner === "east") delete s.armies[a.id];
  Object.assign(s.armies.army_1, { location: I });
  const end = engine.advanceTo(s, days(1));
  assert.equal(end.provinces[I].owner, "west");
  assert.equal(end.characters[BERTRAM].status, "free");
  assert.ok(end.events.some((e) => e.type === "CommanderFreed"));
});
