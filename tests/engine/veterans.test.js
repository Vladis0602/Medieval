// Companies one by one: experience and passing strength on (D-302).
import test from "node:test";
import assert from "node:assert/strict";
import { cards, cardsOf, headCount, joinMen, learn, leaveMen, passStrength, rankOf, settle, veterans } from "../../engine/veterans.js";
import { createBattle, simulateBattle } from "../../engine/combat.js";
import { MIGRATIONS } from "../../storage/migrations/index.js";
import { rules } from "../helpers.js";
import { W, fleet, no, ok, setup } from "../fixtures/seaWorld.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const hp = (cs) => cs.map((c) => Number(c.hp.toFixed(6)));
const total = (cs) => cs.reduce((s, c) => s + c.hp, 0);
const U = "levy_spearmen";

test("the cards always add up to the army's numbers", () => {
  assert.deepEqual(hp(cardsOf(undefined, 1.5, 0.5)), [0.75, 0.75], "nothing known: all alike");
  assert.deepEqual(cardsOf(undefined, 0), []);
  const men = [{ id: "c1", hp: 1, xp: 6 }, { id: "c2", hp: 0.5, xp: 0 }];
  assert.deepEqual(hp(cardsOf(men, 0.75, 1.25)), [0.5, 0.25], "losses hit all alike");
  assert.deepEqual(hp(cardsOf(men, 1.75, 0.25)), [1, 0.75], "what comes back goes to the damaged");
  const more = cardsOf(men, 2.5, 0.5);
  assert.deepEqual([hp(more), more.map((c) => c.xp)], [[1, 0.5, 1], [6, 0, 0]], "a new company is full and green");
  assert.deepEqual(cardsOf(men, 1).map((c) => c.id), ["c1"], "the weakest goes first");
  for (const [n, lost] of [[0.2, 0], [1.3, 0.2], [2, 1], [3.7, 0.3]]) { const c = cardsOf(men, n, lost); near(total(c), n); assert.equal(c.length, headCount(n, lost)); }
});

test("joining and leaving keep each company's strength and experience", () => {
  const a = { units: { [U]: 1.5 }, lost: { [U]: 0.5 }, men: { [U]: [{ id: "c1", hp: 1, xp: 6 }, { id: "c2", hp: 0.5, xp: 2 }] } };
  const b = { units: { [U]: 1, knights: 1 }, lost: {} };
  joinMen(a, b);
  assert.deepEqual(a.men[U].map((c) => [c.id, c.hp, c.xp]), [["c1", 1, 6], ["c2", 0.5, 2], ["c3", 1, 0]]);
  a.units[U] = 2.5;
  const out = {};
  near(leaveMen(a, U, 1, out), 0);
  assert.deepEqual(out.men[U].map((c) => c.xp), [6], "a full one goes, and nothing of what is lost");
  a.units[U] = 1.5;
  assert.deepEqual(hp(cards(a, U)), [0.5, 1]);
  assert.equal(leaveMen({ units: { [U]: 2 }, lost: {} }, U, 1, {}), null, "nothing known: an equal share");
  delete a.units[U];
  settle(a);
  assert.equal(a.men, undefined);
});

test("strength passed on: 75% and 75% become 100% and 50%", () => {
  const a = { units: { [U]: 1.5 }, lost: { [U]: 0.5 } };
  assert.equal(passStrength(a, U, "c1", "c2"), false);
  assert.deepEqual(hp(cards(a, U)), [0.5, 1]);
  assert.deepEqual([a.units[U], a.lost[U]], [1.5, 0.5]);
  const b = { units: { [U]: 1 }, lost: { [U]: 1 }, men: { [U]: [{ id: "c1", hp: 0.5, xp: 8 }, { id: "c2", hp: 0.5, xp: 0 }] } };
  assert.equal(passStrength(b, U, "c1", "c2"), true, "it gave everything: its place is free");
  assert.deepEqual([b.men[U], b.lost], [[{ id: "c2", hp: 1, xp: 4 }], {}]);
  assert.equal(cards(b, U).length, 1);
});

test("the order: own, same kind, not full, not in a battle", () => {
  let s = setup();
  const id = fleet(s, "west", W, { war_galley: 1.5 });
  s.fleets[id].lost = { war_galley: 0.5 };
  const pay = { fleetId: id, unit: "war_galley", from: "c1", to: "c2" };
  no(s, "NotOwner", "east", "PassStrength", pay);
  no(s, "UnknownCompany", "west", "PassStrength", { ...pay, to: "c1" });
  no(s, "UnknownCompany", "west", "PassStrength", { ...pay, to: "c9" });
  no(s, "UnknownUnit", "west", "PassStrength", { ...pay, unit: "cog" });
  no(s, "BadPayload", "west", "PassStrength", { ...pay, armyId: "army_1" });
  no(s, "UnknownFleet", "west", "PassStrength", { ...pay, fleetId: "fleet_99" });
  s = ok(s, "west", "PassStrength", pay);
  assert.deepEqual(hp(cards(s.fleets[id], "war_galley")), [0.5, 1]);
  no(s, "FullStrength", "west", "PassStrength", pay);
});

test("battles teach: the winner more, a weak enemy little; ranks by points", () => {
  const X = rules.combat.experience;
  const fight = (a, b) => ({ sides: { a: { start: { [U]: a } }, b: { start: { [U]: b } } } });
  const xp = (combat, side, winner) => { const f = { units: { [U]: 2 }, lost: {} }; learn(rules, combat, side, winner, [f]); return f.men?.[U][0].xp ?? 0; };
  assert.equal(xp(fight(5, 5), "a", "a"), X.won);
  assert.equal(xp(fight(5, 5), "b", "a"), X.fought);
  near(xp(fight(10, 1), "a", "a"), (X.won * 0.1) / X.fullAtEnemyShare);
  assert.deepEqual([0, X.ranks[0].xp, X.ranks[1].xp, X.ranks[2].xp, 99].map((x) => rankOf(rules, x)), [0, 1, 2, 3, 3]);
});

test("veterans hit harder and take less; without them nothing changes", () => {
  const men = { [U]: [{ id: "c1", hp: 1, xp: 99 }, { id: "c2", hp: 1, xp: 0 }] };
  const skill = veterans(rules, [{ units: { [U]: 2 }, lost: {}, men }]);
  assert.deepEqual(skill, { [U]: 1.5 });
  assert.deepEqual(veterans(rules, [{ units: { [U]: 2 }, lost: {} }]), {});
  const left = (v) => { const r = simulateBattle(rules, { attacker: { units: { [U]: 5 }, martial: 5, veterans: v }, defender: { units: { [U]: 5 }, martial: 5 }, terrain: "plains" }, { maxRounds: 3 }); return [r.sides.a.units[U], r.sides.b.units[U]]; };
  const [plain, skilled] = [left(undefined), left({ [U]: 3 })];
  assert.ok(skilled[0] > plain[0] && skilled[1] < plain[1]);
  assert.equal("veterans" in createBattle(rules, { attacker: { units: { [U]: 1 }, martial: 5, veterans: {} }, defender: { units: { [U]: 1 }, martial: 5 }, terrain: "plains" }).sides.a, false);
});

test("v33 → v34: older armies have nothing noted", () => {
  assert.deepEqual(MIGRATIONS[33]({ schemaVersion: 33, armies: {} }), { schemaVersion: 34, armies: {} });
});
