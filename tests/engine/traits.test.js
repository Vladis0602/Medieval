// What commanders' traits do (M8, GDD §11, D-130).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, armyLosses, armyLinkHours, provinceSupply, siegeStatus, occupationStatus, moraleTarget, forecastBattle, hours, minutes, days, battleEffects,
} from "../../engine/index.js";
import { sideOf } from "../../engine/battles.js";
import { simulateBattle } from "../../engine/combat.js";
import { winBattle } from "../../engine/characters.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { forecastInfo } from "../../ui/panels/forecast.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", H = "prov_highcrag";
const FX = (id) => rules.data.traits.traits[id].effects;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${what ?? ""} ${a} vs ${b}`);
/** West's army led by char_2 with these traits, standing in `at`; the east's field army is gone. */
function led(traits, { at = W, units, martial = 5, east = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [] }));
  const a = s.armies.army_1;
  a.location = at;
  if (units) Object.assign(a, { units, homes: {} });
  if (traits) {
    a.commanderId = "char_2";
    Object.assign(s.characters.char_2, { traits, martial, armyId: "army_1" });
  }
  if (!east) for (const x of Object.values(s.armies)) if (x.owner === "east" && x.role === "field") delete s.armies[x.id];
  return s;
}

test("the best commander leads the side, with his traits; the siege engineer helps whoever leads", () => {
  const s = led(["brave"], { martial: 6 });
  s.armies.army_9 = { ...structuredClone(s.armies.army_1), id: "army_9", commanderId: "char_3" };
  Object.assign(s.characters.char_3, { martial: 8, traits: ["cautious", "inspiring"], armyId: "army_9" });
  const side = sideOf(rules, s, ["army_1", "army_9"], W);
  assert.deepEqual([side.martial, side.retreatAt, side.morale], [8, 0.45, 1.15]);
  assert.deepEqual(side.effects, { levyDamagePct: 0.1 });
  s.characters.char_2.traits = ["siege_engineer"];
  assert.equal(sideOf(rules, s, ["army_1", "army_9"], W).effects.fortDamagePct, 0.3);
});

test("the Defender's bonus counts on his realm's land only", () => {
  const s = led(["defender"]);
  assert.equal(sideOf(rules, s, ["army_1"], W).effects.ownLandDamagePct, 0.2);
  assert.deepEqual(sideOf(rules, s, ["army_1"], H).effects, {});
});

test("damage: melee, cavalry, levies, all of it and what is taken, each by its share", () => {
  const dealt = (traits, units, key = "a", ownLand = false, foe = {}) => {
    const b = simulateBattle(rules, { attacker: { units, martial: 5, ...battleEffects(rules, traits, ownLand) }, defender: { units: { men_at_arms: 50 }, martial: 5, ...foe }, terrain: "plains" }, { maxRounds: 1 });
    return b.rounds[0].dealt[key];
  };
  const ratio = (t, units, key, own) => dealt(t, units, key, own) / dealt([], units, key, own);
  const M = { men_at_arms: 2 }, K = { knights: 2 }, L = { levy_spearmen: 2 }, B = { levy_bowmen: 2 };
  near(ratio(["brave"], M), 1.1);
  near(ratio(["cavalry_master"], K), 1.15);
  near(ratio(["cavalry_master"], M), 1);
  near(ratio(["brave", "cavalry_master"], K), 1.25, "shares add up");
  near(ratio(["inspiring"], M), 1.15);
  near(ratio(["inspiring"], L), 1.15 * 1.1);
  near(ratio(["defender"], M, "a", true), 1.2);
  near(ratio(["reckless"], M), 1.2);
  assert.ok(ratio(["brave"], B) > 1 && ratio(["brave"], B) < 1.1, "not the arrows");
  const few = { men_at_arms: 60 };
  near(ratio(["reckless"], few, "b"), 1.1, "damage taken: less than what he deals more (D-329)");
});

test("a cautious commander breaks off earlier", () => {
  const end = (traits) => {
    const b = simulateBattle(rules, { attacker: { units: { levy_spearmen: 4 }, martial: 5, ...battleEffects(rules, traits, false) }, defender: { units: { men_at_arms: 6 }, martial: 5 }, terrain: "plains" });
    assert.equal(b.winner, "b");
    return b.rounds;
  };
  const brave = end([]), careful = end(["cautious"]);
  assert.ok(careful.length < brave.length && careful.at(-1).hpShare.a > brave.at(-1).hpShare.a);
});

test("the forecast counts the traits and names them", () => {
  const f = (traits) => {
    const s = led(traits, { east: true, units: { men_at_arms: 5, knights: 2 } });
    const foe = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
    foe.location = G;
    return forecastBattle(rules, world, s, "army_1", { province: G });
  };
  const plain = f([]), brave = f(["brave", "cavalry_master"]);
  assert.ok(brave.attacker.strengthEnd > plain.attacker.strengthEnd);
  assert.deepEqual(brave.modifiers.filter((m) => m.kind === "trait").map((m) => [m.side, m.text, m.value]), [["attacker", "meleeDamagePct", 0.1], ["attacker", "cavalryDamagePct", 0.15]]);
  assert.deepEqual(f(["inspiring"]).modifiers.filter((m) => m.kind === "trait").map((m) => m.value), [15, 0.1], "morale, and the levies of the garrison that comes out to help (D-141)");
  const words = forecastInfo(brave, { world, rules }).modifiers;
  assert.ok(words.includes("Your commander: +10% melee damage, +15% cavalry damage"), words.join(" | "));
});

test("Logistician: more supply and half the losses, for his own army", () => {
  const units = { men_at_arms: 12 };
  const l = (traits, season = "winter") => { const s = led(traits, { at: H, units }); return armyLosses(rules, world, s, s.armies.army_1, H, season); };
  const plain = l([]), fed = l(["logistician"]);
  near(fed.limit, plain.limit * 1.3);
  const perOver = rules.terrain.supply.overLimitAttrition.perUnitOverPerHour;
  near(fed.overPct, (12 - fed.limit) * perOver * 0.5);
  near(fed.pctPerHour - fed.overPct, (plain.pctPerHour - plain.overPct) * 0.5);
  const s = led(["logistician"], { at: H, units });
  near(provinceSupply(rules, world, s, H, "west", s.armies.army_1).limit, provinceSupply(rules, world, s, H, "west").limit * 1.3);
});

test("Winter Campaigner: half of winter's losses and slowness, nothing in other seasons", () => {
  const units = { men_at_arms: 1 };
  const run = (traits, season) => { const s = led(traits, { at: H, units }); return { loss: armyLosses(rules, world, s, s.armies.army_1, H, season), hours: armyLinkHours(rules, world, s, s.armies.army_1, W, G, season) }; };
  const plain = run([], "winter"), hardy = run(["winter_campaigner"], "winter");
  near(hardy.loss.pctPerHour - hardy.loss.overPct, (plain.loss.pctPerHour - plain.loss.overPct) / 2);
  assert.ok(hardy.hours < plain.hours && hardy.hours > run([], "summer").hours * 0.999);
  assert.deepEqual(run(["winter_campaigner"], "autumn"), run([], "autumn"));
});

/** East's army, led by char_5 with these traits, besieges Westmarch from the first tick. */
function besieging(traits, units, change = () => {}) {
  const s = led(null, { east: true });
  delete s.armies.army_1;
  const a = Object.values(s.armies).find((x) => x.owner === "east" && x.role === "field");
  Object.assign(a, { location: W, units, homes: {}, commanderId: "char_5" });
  Object.assign(s.characters.char_5, { traits, martial: 5, armyId: a.id });
  change(s);
  return engine.advanceTo(s, minutes(10));
}

test("sieges: an engineer's engines hit walls harder, a cruel commander starves the castle 30% faster", () => {
  const rams = { battering_ram: 2, men_at_arms: 2 };
  const perHour = (traits) => siegeStatus(rules, world, besieging(traits, rams), W).perHour;
  near(perHour(["siege_engineer"]), perHour([]) * 1.3);
  const run = (traits) => {
    const s = besieging(traits, { men_at_arms: 6 });
    const { captureAt, foodLasts, food } = occupationStatus(rules, world, s, W);
    near(foodLasts, traits.length ? food / 1.3 : food);
    const e = engine.advanceTo(s, days(9)).events.find((x) => x.type === "GarrisonSurrendered");
    assert.ok(Math.abs(captureAt - hours(rules.buildings.capture.holdHours) - e.time) <= minutes(20), "the estimate is right");
    return e.time;
  };
  const ratio = run([]) / run(["cruel"]);
  assert.ok(Math.abs(ratio - 1.3) < 0.02, String(ratio));
});

test("cruel: the province he captures loses 10 morale at once", () => {
  const morale = (traits) => {
    const s = besieging(traits, { men_at_arms: 6 }, (x) => { for (const a of Object.values(x.armies)) if (a.owner === "west" && a.location === W) delete x.armies[a.id]; });
    for (let x = s; x.time < days(3);) {
      x = engine.advanceTo(x, x.time + minutes(10));
      if (x.provinces[W].owner === "east") return x.provinces[W].morale;
    }
    throw new Error("not captured");
  };
  near(morale([]) - morale(["cruel"]), -FX("cruel").occupiedMoraleAdd);
});

test("a just ruler lifts morale in every province of his realm while he is free", () => {
  const s = led(null);
  const parts = (pid) => moraleTarget(rules, world, s, pid).parts.ruler;
  assert.equal(parts(W), 5); // Aldric the Fair
  assert.equal(parts(H), s.provinces[H].owner === "west" ? 5 : 0);
  s.characters.char_1.status = "captured";
  assert.equal(parts(W), 0);
});

test("victories: a point of martial every 3, every 2 for the ambitious, never past the maximum", () => {
  const c = { martial: 8, wins: 0, traits: [] };
  assert.deepEqual([1, 2, 3].map(() => winBattle(rules, c)), [false, false, true]);
  assert.deepEqual([c.martial, c.wins], [9, 0]);
  c.traits = ["ambitious"];
  assert.deepEqual([1, 2, 3].map(() => winBattle(rules, c)), [false, true, false]);
  assert.deepEqual([c.martial, c.wins], [10, 0]);
});

test("winning a battle in play counts, losing doesn't", () => {
  const s = led(["brave"], { east: true, units: { knights: 12 } });
  s.characters.char_2.wins = 2;
  const foe = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
  Object.assign(foe, { location: G, commanderId: "char_5" });
  Object.assign(s.characters.char_5, { armyId: foe.id });
  const move = engine.applyOrder({ ...s, players: { p: { id: "p", realmId: "west", status: "active", kind: "human", steward: null, realmOrders: [] } } }, { orderId: "o1", playerId: "p", issuedAt: 0, type: "Move", payload: { armyId: "army_1", provinceId: G } }, 0);
  assert.ok(move.ok, move.reason);
  const end = engine.advanceTo(move.state, days(8));
  assert.ok(end.events.some((e) => e.type === "BattleResolved" && e.payload.winnerRealm === "west"));
  assert.deepEqual([end.characters.char_2.martial, end.characters.char_2.wins, end.characters.char_5.wins], [6, 0, 0]);
  assert.ok(end.events.some((e) => e.type === "CommanderImproved"));
});
