// The sounds (D-344): which events the player hears, which wins, how often, and what the code makes of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mostPressing, soundFor, SOUND_ORDER } from "../../ui/notifications/sounds.js";
import { NOTICE_TYPES } from "../../ui/notifications/rules.js";
import { createSounds, createTurns, gainOf } from "../../ui/sound/player.js";
import { render, SAMPLE_RATE, SOUND_IDS } from "../../ui/sound/synth.js";

const heard = (type, payload, me = "west") => soundFor({ type, payload }, me);
const fight = (winnerRealm) => ({ attacker: { realm: "east" }, defender: { realm: "west", allies: ["north"] }, winnerRealm });
const seaFight = (winnerRealm) => ({ attacker: { realm: "east", realms: ["east"] }, defender: { realm: "west", realms: ["west", "north"] }, winnerRealm });

test("the one attacked hears the alarm, the attacker doesn't", () => {
  for (const type of ["SiegeStarted", "OccupationStarted", "RaidStarted"]) {
    assert.equal(heard(type, { owner: "west", realm: "east" }), "attack", type);
    assert.equal(heard(type, { owner: "west", realm: "east" }, "east"), null, type);
  }
  assert.equal(heard("BattleStarted", fight()), "attack");
  assert.equal(heard("BattleStarted", fight(), "east"), null);
  assert.equal(heard("SeaBattleStarted", seaFight()), "attack");
  assert.equal(heard("WarDeclared", { a: "east", b: "west" }), "attack");
  assert.equal(heard("WarDeclared", { a: "east", b: "west" }, "east"), null);
  assert.equal(heard("ArmyLanded", { owner: "west", realm: "east", hostile: true }), "attack");
  assert.equal(heard("ArmyLanded", { owner: "west", realm: "north", hostile: false }), null);
});

test("battles sound by who won, for allies at their side too; nobody won: silence", () => {
  for (const [type, f] of [["BattleResolved", fight], ["SeaBattleResolved", seaFight]]) {
    assert.deepEqual(["west", "north", "east", "south"].map((me) => heard(type, f("west"), me)), ["won", "won", "lost", null], type);
    assert.equal(heard(type, f(null)), null);
  }
});

test("provinces, buildings, offers, seasons and the end; never the affairs of others", () => {
  const took = { from: "west", to: "east" };
  assert.deepEqual(["west", "east", "north"].map((me) => heard("ProvinceCaptured", took, me)), ["fallen", "taken", null]);
  assert.deepEqual(["west", "north"].map((me) => heard("ProvinceRevolted", { realm: "west" }, me)), ["fallen", null]);
  for (const type of ["BuildingCompleted", "GreatWorkStageDone", "GreatWorkCompleted"]) assert.deepEqual(["west", "north"].map((me) => heard(type, { realm: "west" }, me)), ["built", null], type);
  for (const type of ["ProposalMade", "CalledToArms"]) assert.deepEqual(["west", "east", "north"].map((me) => heard(type, { from: "east", to: "west" }, me)), ["offer", null, null], type);
  assert.equal(heard("SeasonChanged", { season: "winter" }), "season");
  assert.equal(heard("GameEnded", { winners: ["east"] }), "end");
  assert.equal(heard("UnitRecruited", { realm: "west" }), null);
});

test("every sound exists, and the most pressing one wins", () => {
  assert.deepEqual([...SOUND_ORDER].sort(), [...SOUND_IDS].sort());
  assert.equal(mostPressing(["built", "season", "attack", "won"]), "attack");
  assert.equal(mostPressing(["built", "season"]), "season");
  assert.equal(mostPressing([]), null);
});

test("turns: a more pressing sound breaks in, another waits, and the same one rests", () => {
  let t = 0;
  const turns = createTurns(() => t);
  assert.ok(turns.may("built"));
  turns.started("built", 2000);
  assert.equal(turns.may("order"), false); // less pressing while it plays
  assert.equal(turns.may("attack"), true);
  t = 2500;
  assert.deepEqual([turns.may("order"), turns.may("built")], [true, false]);
  t = 8000;
  assert.ok(turns.may("built"));
  turns.started("order", 700);
  t = 9000;
  assert.equal(turns.may("order"), false);
  t = 11000;
  assert.ok(turns.may("order"));
});

test("the switch and the volume are kept; broken storage or a strange number means medium and on", () => {
  const kept = {}, storage = /** @type {any} */ ({ getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } });
  const make = (s) => createSounds({ storage: s, page: new EventTarget(), now: () => 0 });
  const first = make(storage);
  assert.deepEqual([first.isOn(), first.volume()], [true, 50]);
  first.turn(false); first.setVolume(20);
  const next = make(storage);
  assert.deepEqual([next.isOn(), next.volume()], [false, 20]);
  next.playOne(["attack"]); // nothing made yet: silence, no error
  kept["medieval.volume"] = "loud";
  assert.equal(make(storage).volume(), 50);
  const broken = /** @type {any} */ ({ getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } });
  make(broken).turn(false);
  assert.ok(make(broken).isOn());
  assert.deepEqual([gainOf(0), gainOf(100)], [0, 1]);
});

test("where the browser has no sound the game goes on in silence", () => {
  const page = new EventTarget(), sounds = createSounds({ storage: null, page, now: () => 0 });
  page.dispatchEvent(new Event("click"));
  sounds.playOne(["attack"]);
  sounds.sample();
  assert.equal(sounds.isOn(), false);
});

test("every sound is clean: no clipping, no numbers gone wrong, silent at its end, the same each time", () => {
  for (const id of SOUND_IDS) {
    const o = render(id);
    let top = 0, sum = 0;
    for (const v of o) { top = Math.max(top, Math.abs(v)); sum += v; }
    assert.ok(top > 0.3 && top <= 0.86, `${id}: ${top}`); // false for NaN too
    assert.ok(Math.abs(sum / o.length) < 0.005, `${id} hangs to one side`);
    assert.ok(Math.abs(o.at(-1)) < 0.001, `${id} is cut off`);
    assert.ok(o.length / SAMPLE_RATE < 9, id);
  }
  assert.deepEqual(render("order"), render("order"));
});

test("a sound never comes without a notice", () => {
  const own = ["SiegeStarted", "OccupationStarted", "RaidStarted", "ArmyLanded", "BattleStarted", "SeaBattleStarted", "WarDeclared", "BattleResolved", "SeaBattleResolved", "ProvinceCaptured", "ProvinceRevolted", "BuildingCompleted", "GreatWorkStageDone", "GreatWorkCompleted", "ProposalMade", "CalledToArms", "SeasonChanged", "GameEnded"];
  for (const type of own) assert.ok(NOTICE_TYPES.includes(type), type);
});
