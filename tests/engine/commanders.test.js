// Appointing commanders and giving them armies (M8, GDD §11, D-129).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, commanderSlots, hours } from "../../engine/index.js";
import { sideOf } from "../../engine/battles.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const A = rules.data.traits.appointment;
const W = "prov_westmarch", G = "prov_greenwood";
const RULER = "char_1", BERTRAM = "char_2", HUGUES = "char_3";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
const send = (s, type, payload, player = "p_west") => engine.applyOrder(s, order(player, type, payload), s.time);
const ok = (s, type, payload) => { const r = send(s, type, payload); assert.ok(r.ok, r.reason); return structuredClone(r.state); };
const no = (s, type, payload, code, player) => assert.equal(send(s, type, payload, player).code, code);
/** army_1 stands in Greenwood, the lords stay in Westmarch. */
function away() {
  const s = fresh();
  s.provinces[G].owner = "west";
  s.armies.army_1.location = G;
  return s;
}

test("the army standing with him gets a commander at once; the old one is free", () => {
  let s = ok(fresh(), "AssignCommander", { characterId: BERTRAM, armyId: "army_1" });
  assert.deepEqual([s.armies.army_1.commanderId, s.characters[BERTRAM].armyId, s.characters[BERTRAM].travel], [BERTRAM, "army_1", null]);
  assert.equal(sideOf(rules, s, ["army_1"], W).martial, 7);
  s = ok(s, "AssignCommander", { characterId: RULER, armyId: "army_1" });
  assert.equal(s.armies.army_1.commanderId, RULER);
  assert.deepEqual([s.characters[BERTRAM].armyId, s.characters[BERTRAM].location], [null, W]);
  assert.equal(s.events.at(-1).payload.freedCommander, BERTRAM);
  no(s, "AssignCommander", { characterId: RULER, armyId: "army_1" }, "SameArmy");
  s = ok(s, "AssignCommander", { characterId: RULER });
  assert.deepEqual([s.armies.army_1.commanderId, s.characters[RULER].armyId], [null, null]);
  no(s, "AssignCommander", { characterId: RULER }, "NoCommand");
});

test("elsewhere he rides there and takes command on arrival, in one step or many", () => {
  const s = ok(away(), "AssignCommander", { characterId: BERTRAM, armyId: "army_1" });
  const { travel } = s.characters[BERTRAM];
  assert.ok(travel.arriveAt > hours(1) && travel.to === G);
  assert.equal(s.armies.army_1.commanderId, null);
  no(s, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" }, "OnTheWay");
  const before = engine.advanceTo(s, travel.arriveAt - 1);
  assert.equal(before.armies.army_1.commanderId, null);
  const once = engine.advanceTo(s, travel.arriveAt + 1);
  assert.deepEqual([once.armies.army_1.commanderId, once.characters[BERTRAM].location, once.characters[BERTRAM].travel], [BERTRAM, G, null]);
  assert.deepEqual(engine.advanceTo(before, travel.arriveAt + 1), once);
});

test("the army he rides to merges: he follows it; it is gone: he waits there", () => {
  const start = away();
  start.armies.army_8 = { ...structuredClone(start.armies.army_1), id: "army_8" };
  const s = ok(start, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" });
  const { arriveAt } = s.characters[BERTRAM].travel;
  const merged = engine.advanceTo(ok(s, "Merge", { armyId: "army_1", intoArmyId: "army_8" }), arriveAt);
  assert.equal(merged.armies.army_8.commanderId, BERTRAM);
  delete s.armies.army_1;
  const alone = engine.advanceTo(s, arriveAt);
  assert.deepEqual([alone.characters[BERTRAM].location, alone.characters[BERTRAM].travel], [G, null]);
  assert.ok(alone.events.some((e) => e.type === "CommanderFoundNoArmy"));
  delete s.armies.army_8; // it would take the province back
  s.provinces[G].owner = "east";
  assert.equal(engine.advanceTo(s, arriveAt).characters[BERTRAM].location, W, "not his land any more: back to the capital");
});

test("he arrives during a battle: he takes command when it is over", () => {
  const s = ok(away(), "AssignCommander", { characterId: BERTRAM, armyId: "army_1" });
  const { arriveAt } = s.characters[BERTRAM].travel;
  s.battles.battle_x = { id: "battle_x", provinceId: G, startedAt: 0, sides: { a: { realm: "east", armies: [] }, b: { realm: "west", armies: ["army_1"] } }, scheduleId: null };
  const during = structuredClone(engine.advanceTo(s, arriveAt));
  assert.equal(during.armies.army_1.commanderId, null);
  assert.equal(during.characters[BERTRAM].travel.arriveAt, arriveAt + hours(1));
  delete during.battles.battle_x;
  assert.equal(engine.advanceTo(during, arriveAt + hours(1)).armies.army_1.commanderId, BERTRAM);
});

test("refused: other realms' lords and armies, garrisons, marching armies, captives, no way there", () => {
  const s = fresh();
  no(s, "AssignCommander", { characterId: "char_99", armyId: "army_1" }, "UnknownCharacter");
  no(s, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" }, "NotOwner", "p_east");
  const theirs = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field").id;
  no(s, "AssignCommander", { characterId: BERTRAM, armyId: theirs }, "NotOwner");
  no(s, "AssignCommander", { characterId: BERTRAM, armyId: Object.values(s.armies).find((a) => a.owner === "west" && a.role === "garrison").id }, "NotFieldArmy");
  const led = ok(s, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" });
  const marching = ok(led, "Move", { armyId: "army_1", provinceId: G });
  no(marching, "AssignCommander", { characterId: BERTRAM }, "ArmyMoving");
  no(marching, "AssignCommander", { characterId: HUGUES, armyId: "army_1" }, "ArmyMoving");
  s.characters[BERTRAM].status = "captured";
  no(s, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" }, "NotFree");
  const cut = away();
  cut.characters[BERTRAM].location = "prov_fenmoor";
  cut.armies.army_1.location = W;
  cut.provinces[W].owner = "east";
  cut.relations = {};
  no(cut, "AssignCommander", { characterId: BERTRAM, armyId: "army_1" }, "NoRoute");
});

test("appointing: costs gold, needs a place, which Training Grounds 3 give up to the maximum", () => {
  const s = fresh();
  s.realms.west.resources.gold = 10_000;
  assert.deepEqual(commanderSlots(rules, s, "west"), { used: 2, limit: A.startSlots, max: A.maxSlots });
  no(s, "AppointCommander", {}, "NoCommanderSlot");
  s.provinces[W].buildings.training_grounds = 3;
  const s1 = ok(s, "AppointCommander", {});
  assert.equal(s1.realms.west.resources.gold, 10_000 - A.cost.gold);
  const e = s1.events.at(-1);
  const c = s1.characters[e.payload.characterId];
  assert.deepEqual([e.type, c.role, c.realmId, c.location, c.status], ["CommanderAppointed", "commander", "west", W, "free"]);
  assert.ok(c.name && c.traits.length);
  no(s1, "AppointCommander", {}, "NoCommanderSlot");
  s1.characters[c.id].status = "dead";
  assert.equal(commanderSlots(rules, s1, "west").used, 2, "the dead leave their place");
  s1.realms.west.resources.gold = A.cost.gold - 1;
  no(s1, "AppointCommander", {}, "NotEnoughResources");
  for (const p of Object.values(s1.provinces)) Object.assign(p, { owner: "west", buildings: { training_grounds: 3 } });
  assert.equal(commanderSlots(rules, s1, "west").limit, A.maxSlots);
  no(s1, "AppointCommander", { free: true }, "BadPayload");
});
