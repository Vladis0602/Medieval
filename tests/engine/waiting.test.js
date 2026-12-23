// Arriving together (M12.5, D-171): a march order with a time of arrival. The army waits where it is
// and leaves just in time. On the tiny test map: West owns Westmarch and Greenwood, east Ironhold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, forecastBattle, hours, planDeparture, planMove, visibleState } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold";
const H = hours(1);

/** army_1 and army_8 (foot, slower) in Westmarch, army_9 in Greenwood; no enemy army unless `foe`. */
function setup({ foe = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }] }));
  s.armies.army_1.location = WM;
  s.armies.army_8 = { ...structuredClone(s.armies.army_1), id: "army_8", commanderId: null, units: { levy_spearmen: 4 } };
  s.armies.army_9 = { ...structuredClone(s.armies.army_8), id: "army_9", location: GW };
  if (!foe) delete s.armies.army_2;
  return s;
}
const give = (s, type, payload, time = s.time) => engine.applyOrder(s, order("player_1", type, payload), time);
function ok(s, type, payload, time) {
  const r = give(s, type, payload, time);
  assert.ok(r.ok, `${type}: ${r.reason}`);
  return r.state;
}
const to = (s, armyId, dest) => planMove(rules, world, s, s.armies[armyId], s.time, { province: dest }).arriveAt;
const of = (s, type, armyId) => s.events.filter((e) => e.type === type && (!armyId || e.payload.armyId === armyId));

test("a nearer army waits at home and arrives at the same moment as the one further off", () => {
  let s = setup();
  s = ok(s, "Move", { armyId: "army_8", provinceId: IH });
  const eta = of(s, "ArmyMoveOrdered").at(-1).payload.etaAt;
  assert.ok(to(s, "army_9", IH) < eta);
  s = ok(s, "Move", { armyId: "army_9", provinceId: IH, arriveAt: eta });
  const { wait, move, location } = s.armies.army_9;
  assert.deepEqual([move, location, wait.target, wait.arriveAt], [null, GW, { province: IH }, eta]);
  assert.equal(engine.advanceTo(s, wait.leaveAt - 1).armies.army_9.move, null);
  const left = engine.advanceTo(s, wait.leaveAt);
  assert.ok(left.armies.army_9.move && left.armies.army_9.wait === null);
  const end = engine.advanceTo(s, Math.ceil(eta) + H);
  const [a, b] = ["army_8", "army_9"].map((id) => of(end, "ArmyArrived", id).find((e) => e.payload.provinceId === IH).time);
  assert.ok(Math.abs(a - b) < 100, `${a} and ${b}`);
});

test("they fight the enemy there side by side from the first round", () => {
  let s = setup({ foe: true });
  s.armies.army_2.location = IH;
  s = ok(s, "Move", { armyId: "army_8", provinceId: IH });
  s = ok(s, "Move", { armyId: "army_9", provinceId: IH, arriveAt: of(s, "ArmyMoveOrdered").at(-1).payload.etaAt });
  const eta = s.armies.army_9.wait.arriveAt;
  const [battle] = Object.values(engine.advanceTo(s, Math.ceil(eta) + 1000).battles);
  assert.deepEqual([...battle.sides.a.armies].sort(), ["army_8", "army_9"]);
  assert.equal(battle.combat.round, 0);
});

test("the forecast counts the armies that arrive with it, each once", () => {
  const s = setup({ foe: true });
  s.armies.army_2.location = IH;
  const alone = forecastBattle(rules, world, s, "army_8", { province: IH });
  const both = forecastBattle(rules, world, s, "army_8", { province: IH }, ["army_8", "army_9"]);
  const sum = (f) => Object.values(f.attacker.start).reduce((x, n) => x + n, 0);
  assert.deepEqual([sum(alone), sum(both)], [4, 8]);
  assert.deepEqual([...both.attacker.armies].sort(), ["army_8", "army_9"]);
});

test("a time it can't keep, or that has passed, means: leave at once", () => {
  const s = setup();
  for (const arriveAt of [0, to(s, "army_9", IH)]) {
    const after = ok(s, "Move", { armyId: "army_9", provinceId: IH, arriveAt });
    assert.ok(after.armies.army_9.move && !after.armies.army_9.wait);
  }
});

test("a time of arrival must be a number", () => {
  for (const arriveAt of ["soon", null, -1, Infinity, NaN]) assert.equal(give(setup(), "Move", { armyId: "army_9", provinceId: IH, arriveAt }).ok, false, String(arriveAt));
});

test("an army on the road halts there to wait, and sets out again from there", () => {
  let s = ok(setup(), "Move", { armyId: "army_1", provinceId: GW });
  const eta = s.armies.army_1.move.leg.endAt;
  s = ok(s, "Redirect", { armyId: "army_1", provinceId: GW, arriveAt: eta + 10 * H }, Math.round(eta / 2));
  const a = s.armies.army_1;
  assert.ok(a.move === null && a.road && a.wait);
  const end = engine.advanceTo(s, eta + 11 * H);
  assert.equal(end.armies.army_1.location, GW);
  assert.ok(Math.abs(of(end, "ArmyArrived", "army_1").at(-1).time - (eta + 10 * H)) < 100);
});

test("Halt drops the plan; a new march replaces it", () => {
  const s = ok(setup(), "Move", { armyId: "army_9", provinceId: IH, arriveAt: days(6) });
  const { leaveAt } = s.armies.army_9.wait;
  const halted = ok(s, "Halt", { armyId: "army_9" });
  assert.equal(halted.armies.army_9.wait, null);
  assert.equal(engine.advanceTo(halted, leaveAt + 1).armies.army_9.move, null);
  assert.equal(give(halted, "Halt", { armyId: "army_9" }).code, "NotMoving");
  const other = ok(s, "Move", { armyId: "army_9", provinceId: WM });
  assert.deepEqual([other.armies.army_9.wait, other.armies.army_9.move.dest], [null, WM]);
  assert.equal(engine.advanceTo(other, leaveAt + 1).armies.army_9.move?.dest ?? WM, WM);
});

test("peace in the meantime: the army stays and its realm is told", () => {
  const s = structuredClone(ok(setup(), "Move", { armyId: "army_9", provinceId: IH, arriveAt: days(6) }));
  s.relations = {};
  const end = engine.advanceTo(s, s.armies.army_9.wait.leaveAt);
  assert.deepEqual([end.armies.army_9.move, end.armies.army_9.wait], [null, null]);
  assert.equal(of(end, "ArmyMoveBlocked").length, 1);
});

test("a merged army's plan goes with it; a split-off part has none", () => {
  const s = ok(setup(), "Move", { armyId: "army_8", provinceId: IH, arriveAt: days(8) });
  const { leaveAt } = s.armies.army_8.wait;
  const merged = ok(s, "Merge", { armyId: "army_8", intoArmyId: "army_1" });
  assert.equal(engine.advanceTo(merged, leaveAt + 1).armies.army_1.move, null);
  const split = ok(s, "Split", { armyId: "army_8", units: { levy_spearmen: 1 } });
  assert.ok(split.armies.army_8.wait);
  assert.equal(split.armies[of(split, "ArmySplit").at(-1).payload.newArmyId].wait, null);
});

test("nobody else sees that an army waits, or for what", () => {
  const s = ok(setup(), "Move", { armyId: "army_9", provinceId: IH, arriveAt: days(6) });
  assert.ok(visibleState(rules, world, s, "player_1").armies.army_9.wait);
  const theirs = visibleState(rules, world, s, "player_2");
  assert.ok(!theirs.armies.army_9?.wait);
  assert.deepEqual(theirs.events.filter((e) => e.type === "ArmyWaiting"), []);
});

test("never late where a season turns on the way, and one jump equals many steps", () => {
  const base = setup();
  for (let d = 1; d < 30; d += 0.5) {
    const s = engine.advanceTo(base, days(d));
    const target = { province: IH };
    for (const extra of [5, 40, 100]) {
      const arriveAt = to(s, "army_8", IH) + extra * H;
      const p = planDeparture(rules, world, s, s.armies.army_8, s.time, target, arriveAt);
      assert.ok(p.leaveAt >= s.time && p.plan.arriveAt <= arriveAt, `day ${d} + ${extra} h`);
    }
  }
  const s = ok(base, "Move", { armyId: "army_9", provinceId: IH, arriveAt: days(6) });
  let steps = s;
  for (let t = H; t <= days(7); t += H) steps = engine.advanceTo(steps, t);
  assert.deepEqual(steps, engine.advanceTo(s, days(7)));
});
