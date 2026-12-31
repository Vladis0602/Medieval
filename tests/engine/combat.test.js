// Combat rules (GDD §10) with randomness off or fixed seeds; exact numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createBattle, fightRound, chargeLeft, simulateBattle, battleSummary, battleResolvedPayload,
  commanderMultiplier, retreatShare, reinforceSide, fortHp, fortDamagePerHour, hoursToBreach,
} from "../../engine/combat.js";
import { seed } from "../../engine/rng.js";
import { rules } from "../helpers.js";

const C = rules.combat;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg ?? ""} ${a} ≠ ${b}`);
const side = (units, extra = {}) => ({ units, martial: 5, ...extra });
const round1 = (attacker, defender, opts = {}) =>
  fightRound(rules, createBattle(rules, { attacker, defender, terrain: "plains", ...opts }), null);
/** HP lost by one unit type of a side in round 1. */
const hpLost = (b, s, id) => (b.sides[s].start[id] - b.sides[s].units[id]) * rules.units[id].hp;

test("hit = max(minHit, attack − armour) + bonus, × COMBAT_SCALE", () => {
  // Men-at-Arms mirror: 133 − 40 = 93 per company, × 2.573.
  const b = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1 }));
  close(hpLost(b, "b", "men_at_arms"), 93 * C.combatScale);
  close(hpLost(b, "a", "men_at_arms"), 93 * C.combatScale);
  // Bowmen melee 20 vs armour 40 → minimum hit 10 (their arrows: 80 − 30 = 50 in the ranged phase).
  const bow = round1(side({ levy_bowmen: 1 }), side({ men_at_arms: 1 }));
  close(hpLost(bow, "b", "men_at_arms"), (50 + C.minHit) * C.combatScale);
  // Bonus damage is not reduced by armour: light cavalry vs a trebuchet = (90 − 0) + 80.
  const lc = round1(side({ light_cavalry: 1 }), side({ trebuchet: 1 }));
  close(hpLost(lc, "b", "trebuchet"), (90 + 80) * C.combatScale);
  // Phases resolve in order: bowmen shoot first, so cavalry reach them weakened.
  const lcb = round1(side({ light_cavalry: 1 }), side({ levy_bowmen: 1 }));
  const lcLeft = 1 - ((80 - 20) * C.combatScale) / rules.units.light_cavalry.hp;
  close(hpLost(lcb, "b", "levy_bowmen"), lcLeft * (89 + 40) * C.combatScale);
});

test("charge in round 1 only, weakened by the share of spears, scaled by terrain", () => {
  // Knights vs Men-at-Arms: 200 + 51 charge − 40 armour.
  const b = round1(side({ knights: 1 }), side({ men_at_arms: 1 }));
  assert.equal(b.rounds[0].charge.a, true);
  close(hpLost(b, "b", "men_at_arms"), (200 + 51 - 40) * C.combatScale);
  const r2 = fightRound(rules, b, null);
  assert.equal(r2.rounds[1].charge.a, false);
  // Spears take off their share by count (D-329): a quarter of spears leaves three quarters of the charge.
  const some = round1(side({ knights: 1 }), side({ men_at_arms: 3, levy_spearmen: 1 }));
  assert.equal(some.rounds[0].charge.a, true);
  close(hpLost(some, "b", "men_at_arms"), 0.75 * (200 + 51 * 0.75 - 40) * C.combatScale);
  assert.equal(chargeLeft(rules, { men_at_arms: 3, levy_spearmen: 1 }), 0.75);
  assert.equal(round1(side({ knights: 1 }), side({ levy_spearmen: 1 })).rounds[0].charge.a, false, "nothing but spears stops it");
  // Hills halve the charge; forest has none (and heavy cavalry deals ×0.85 / ×0.65 there).
  const hills = round1(side({ knights: 1 }), side({ men_at_arms: 1 }), { terrain: "hills" });
  close(hpLost(hills, "b", "men_at_arms") * rules.terrain.defenderBonus.hills, (200 + 51 * 0.5 - 40) * C.combatScale * 0.85);
  const forest = round1(side({ knights: 1 }), side({ men_at_arms: 1 }), { terrain: "forest" });
  close(hpLost(forest, "b", "men_at_arms") * rules.terrain.defenderBonus.forest, (200 - 40) * C.combatScale * 0.65);
});

test("screening: behind a melee line, ranged units are hit with weight 0.3", () => {
  // Men-at-Arms hit crossbows for 113 and Men-at-Arms for 93.
  const screened = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1, crossbowmen: 1 }));
  close(hpLost(screened, "b", "crossbowmen") / hpLost(screened, "b", "men_at_arms"), (113 * C.screen.weight) / 93);
  // Under 30% melee units there is no screen: hits split by count.
  const open = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 0.25, crossbowmen: 1 }));
  close(hpLost(open, "b", "crossbowmen") / hpLost(open, "b", "men_at_arms"), 113 / (93 * 0.25));
});

test("defender bonus by terrain, plus the river", () => {
  const hills = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1 }), { terrain: "hills" });
  close(hpLost(hills, "b", "men_at_arms"), (93 * C.combatScale) / 1.3);
  close(hpLost(hills, "a", "men_at_arms"), 93 * C.combatScale, "the attacker gets no bonus");
  const river = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1 }), { terrain: "hills", river: true });
  close(hpLost(river, "b", "men_at_arms"), (93 * C.combatScale) / (1.3 + rules.terrain.features.river.defenderBonusAdd));
});

test("fort: walls, garrison armour and fort defender bonus; a breach removes the walls", () => {
  // Level 2: walls ×0.33, armour +20, defender bonus 1 + 0.5.
  const fort = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1 }), { fortLevel: 2 });
  close(hpLost(fort, "b", "men_at_arms"), ((133 - 60) * C.combatScale * C.fortWallMultiplier2) / 1.5);
  close(hpLost(fort, "a", "men_at_arms"), 93 * C.combatScale, "the garrison fights normally");
  const breached = round1(side({ men_at_arms: 1 }), side({ men_at_arms: 1 }), { fortLevel: 2, breached: true });
  close(hpLost(breached, "b", "men_at_arms"), ((133 - 60) * C.combatScale) / 1.5);
  // Walls by level: ×0.57 / 0.33 / 0.19 / 0.11.
  const walls = [1, 2, 3, 4].map((l) => C.fortWallMultiplier2 ** (l / 2));
  assert.deepEqual(walls.map((w) => Math.round(w * 100) / 100), [0.57, 0.33, 0.19, 0.11]);
});

test("commander: ±5.2% per martial point from 5; no commander −10%", () => {
  close(commanderMultiplier(C, 8), 1 + 3 * 0.052);
  close(commanderMultiplier(C, 5), 1);
  close(commanderMultiplier(C, null), 0.9);
  const b = round1(side({ men_at_arms: 1 }, { martial: 8 }), side({ men_at_arms: 1 }, { martial: null }));
  close(hpLost(b, "b", "men_at_arms"), 93 * C.combatScale * 1.156);
  close(hpLost(b, "a", "men_at_arms"), 93 * C.combatScale * 0.9);
});

test("continuous strength: results do not depend on army size", () => {
  const setup = (k) => ({
    attacker: side({ knights: 2 * k, men_at_arms: 3 * k }),
    defender: side({ levy_spearmen: 5 * k, crossbowmen: 2 * k }),
    terrain: "plains",
  });
  const small = battleSummary(rules, simulateBattle(rules, setup(1)));
  const big = battleSummary(rules, simulateBattle(rules, setup(7.5)));
  assert.equal(small.rounds, big.rounds);
  close(small.efficiency, big.efficiency);
});

test("retreat below 30% HP ends the battle; the other side wins", () => {
  const b = simulateBattle(rules, { attacker: side({ levy_spearmen: 4 }), defender: side({ knights: 1 }), terrain: "plains" });
  assert.equal(b.over, true);
  assert.equal(b.winner, "a");
  const last = b.rounds.at(-1);
  assert.ok(last.hpShare.b < C.retreatAtHpShare);
  assert.ok(b.rounds.slice(0, -1).every((r) => r.hpShare.a >= C.retreatAtHpShare && r.hpShare.b >= C.retreatAtHpShare));
  // A cautious side can retreat earlier (M8 traits will set this).
  const cautious = simulateBattle(rules, {
    attacker: side({ levy_spearmen: 4 }), defender: side({ knights: 1 }, { retreatAt: 0.45 }), terrain: "plains",
  });
  assert.ok(cautious.round <= b.round);
});

test("Teutonic Knights hold out longer, by their share of the strength that has fought (D-232)", () => {
  const T = rules.units.teutonic_knights.hp, L = rules.units.levy_spearmen.hp;
  const share = (units, extra) => retreatShare(rules, createBattle(rules, { attacker: side(units, extra), defender: side({ knights: 1 }), terrain: "plains" }).sides.a);
  close(share({ teutonic_knights: 3 }), 0.15);
  close(share({ teutonic_knights: 1, levy_spearmen: T / L }), 0.225, "half of the strength");
  close(share({ teutonic_knights: 3 }, { retreatAt: 0.45 }), 0.225, "with a cautious commander");
  assert.equal(share({ knights: 3 }), C.retreatAtHpShare);
  assert.equal(share({}), C.retreatAtHpShare);
  const b = createBattle(rules, { attacker: side({ teutonic_knights: 1 }), defender: side({ knights: 1 }), terrain: "plains" });
  close(retreatShare(rules, reinforceSide(rules, b, "a", { levy_spearmen: T / L }).sides.a), 0.225, "reinforcements count");
  // They fight on between 30% and 15%, and the threshold doesn't move as companies fall.
  const f = simulateBattle(rules, { attacker: side({ levy_spearmen: 5 }), defender: side({ teutonic_knights: 1 }), terrain: "plains" });
  assert.equal(f.winner, "a");
  assert.ok(f.rounds.at(-1).hpShare.b < 0.15 && f.rounds.slice(0, -1).every((r) => r.hpShare.b >= 0.15));
  close(retreatShare(rules, f.sides.b), 0.15);
});

test("Naffatun are better armoured in a border fort, only they and only there (D-232)", () => {
  const lost = (id, effects, opts) => hpLost(round1(side({ men_at_arms: 1 }), side({ [id]: 1 }, { effects }), opts), "b", id);
  const open = rules.units.men_at_arms.melee - rules.units.naffatun.meleeArmor;
  close(lost("naffatun", { borderFortBonus: 0.5 }), (lost("naffatun", {}) * (open - 20)) / open / 1.5); // their own arrows are the same in both
  close(lost("crossbowmen", { borderFortBonus: 0.5 }), lost("crossbowmen", {}) / 1.5);
});

test("a battle that never breaks stops at maxRounds with no winner", () => {
  const b = simulateBattle(rules, { attacker: side({ men_at_arms: 1 }), defender: side({ men_at_arms: 1 }), terrain: "plains" }, { maxRounds: 2 });
  assert.equal(b.round, 2);
  assert.equal(b.over, false);
  assert.equal(b.winner, null);
});

test("fixed seed gives a fixed battle; fightRound never changes its input", () => {
  const setup = {
    attacker: side({ knights: 3, men_at_arms: 4, crossbowmen: 2 }),
    defender: side({ levy_spearmen: 6, levy_bowmen: 3, men_at_arms: 2 }),
    terrain: "hills",
  };
  const random = (r) => seed(77, `battle_1/r${r}`);
  const a = simulateBattle(rules, setup, { randomForRound: random });
  const b = simulateBattle(rules, setup, { randomForRound: random });
  assert.deepEqual(a, b);
  const s = battleSummary(rules, a);
  assert.equal(s.rounds, 3);
  assert.equal(s.winner, "a");
  close(s.efficiency, 1.101050773650425); // more of the charge gets through since D-329
  const start = createBattle(rules, setup);
  const snapshot = structuredClone(start);
  fightRound(rules, start, random(1));
  assert.deepEqual(start, snapshot);
});

test("BattleResolved payload carries per-round data and is plain JSON", () => {
  const b = simulateBattle(rules, { attacker: side({ knights: 2 }), defender: side({ levy_bowmen: 3 }), terrain: "plains" });
  const p = battleResolvedPayload(rules, b, { battleId: "battle_1", provinceId: "test_p1" });
  assert.equal(p.battleId, "battle_1");
  assert.equal(p.winner, "a");
  assert.equal(p.rounds.length, b.round);
  assert.deepEqual(Object.keys(p.rounds[0]).sort(), ["charge", "dealt", "hpShare", "round", "units"]);
  assert.ok(p.lostValue.b > p.lostValue.a);
  assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test("bad setups are refused", () => {
  const ok = { attacker: side({ knights: 1 }), defender: side({ knights: 1 }), terrain: "plains" };
  assert.throws(() => createBattle(rules, { ...ok, terrain: "ocean" }), /terrain/);
  assert.throws(() => createBattle(rules, { ...ok, attacker: side({ dragon: 1 }) }), /unknown unit/);
  assert.throws(() => createBattle(rules, { ...ok, attacker: side({ knights: -1 }) }), /bad count/);
  assert.throws(() => createBattle(rules, { ...ok, fortLevel: 9 }), /fort level/);
});

test("fort HP and wall damage by terrain (siege targets S1–S3)", () => {
  assert.equal(fortHp(rules, 3, "plains"), 12000);
  assert.equal(fortHp(rules, 3, "hills"), 15000);
  assert.equal(fortHp(rules, 3, "mountains"), 18000);
  // Ram: max(10, 20 − 60) + 330 Fort bonus, × the terrain ram multiplier.
  assert.equal(fortDamagePerHour(rules, "battering_ram", 3, "plains"), 340);
  assert.equal(fortDamagePerHour(rules, "battering_ram", 3, "hills"), 255);
  // Trebuchets ignore terrain: (80 − 60) + 750.
  assert.equal(fortDamagePerHour(rules, "trebuchet", 3, "mountains"), 770);
  // Men-at-Arms: (133 − 60 + 40) × 0.5 at a Stone Keep, × 0.25 at level 4.
  assert.equal(fortDamagePerHour(rules, "men_at_arms", 3, "plains"), 56.5);
  assert.equal(fortDamagePerHour(rules, "men_at_arms", 4, "plains"), (133 - 80 + 40) * 0.25);
  close(hoursToBreach(rules, "battering_ram", 4, 3, "plains"), 12000 / 1360);
});
