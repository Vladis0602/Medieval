// Forced marches (M12.7, D-177) on the tiny test map: West owns Westmarch and Greenwood, east Ironhold,
// Fenmoor is independent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyLinkHours, armyLosses, buildWorld, createEngine, forcedCost, hours, planMove } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", F = "prov_fenmoor", I = "prov_ironhold", H = "prov_highcrag";
const { speed, lossPctPerHour } = rules.terrain.forcedMarch;
const A = "army_1";
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

function setup({ pace, foe = false } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, pace, players: [{ id: "player_1", realmId: "west" }] }));
  Object.assign(s.armies[A], { location: W, units: { men_at_arms: 4 } }); // few enough to be fed everywhere
  if (!foe) delete s.armies.army_2;
  return s;
}
const give = (s, type, payload = {}, time = s.time) => engine.applyOrder(s, order("player_1", type, { armyId: A, ...payload }), time);
function ok(s, type, payload, time) {
  const r = give(s, type, payload, time);
  assert.ok(r.ok, `${type}: ${r.reason}`);
  return r.state;
}
const total = (s) => Object.values(s.armies[A].units).reduce((x, n) => x + n, 0);
const link = (s, a, b) => armyLinkHours(rules, world, s, s.armies[A], a, b, "spring");

test("it is faster in its own and its allies' land only", () => {
  const s = setup();
  const forced = ok(s, "ForceMarch");
  assert.ok(near(link(s, W, G), link(forced, W, G) * speed));
  assert.equal(link(forced, I, H), link(s, I, H), "enemy land stays slow");
  assert.ok(link(forced, G, F) > link(s, G, F) / speed, "only the half at home counts");
  const friends = structuredClone(forced);
  friends.relations = {};
  const before = link(friends, I, H);
  ally(friends, "west", "east");
  assert.ok(near(link(friends, I, H), before / speed), "an ally's roads are open to it");
});

test("it loses strength for every hour of the march, and recovers standing; it ends on arrival", () => {
  let s = ok(ok(setup(), "ForceMarch"), "Move", { provinceId: G });
  const start = total(s);
  const eta = s.armies[A].move.leg.endAt;
  const plan = planMove(rules, world, setup(), { ...setup().armies[A], forced: true }, 0, { province: G });
  const cost = forcedCost(rules, world, s, { ...s.armies[A], move: null }, 0, plan);
  assert.ok(near(cost, 100 * (1 - Math.exp((-eta / hours(1)) * lossPctPerHour / 100)), 1e-4));
  s = engine.advanceTo(s, eta);
  assert.equal(s.armies[A].location, G);
  assert.equal(s.armies[A].forced, false);
  assert.ok(Math.abs((1 - total(s) / start) * 100 - cost) < 0.2, `${(1 - total(s) / start) * 100} vs ${cost}`);
  const rested = engine.advanceTo(s, eta + hours(10));
  assert.ok(total(rested) > total(s), "it recovers at home (D-179)");
  assert.equal(armyLosses(rules, world, s, { ...s.armies[A], forced: true }, G, "spring").forcedPct, 0, "not while it stands");
});

test("a road costs the same strength at every pace", () => {
  const cost = (pace) => {
    const s = setup({ pace });
    const a = { ...s.armies[A], forced: true };
    return forcedCost(rules, world, s, a, 0, planMove(rules, world, s, a, 0, { province: G }));
  };
  assert.ok(near(cost("classic"), cost("swift")));
  assert.ok(near(cost("classic"), cost("blitz")));
});

test("switched on and off on the way, the rest of the road is timed anew from there", () => {
  const s = ok(setup(), "Move", { provinceId: G });
  const eta = s.armies[A].move.leg.endAt;
  const half = Math.round(eta / 2);
  const on = ok(s, "ForceMarch", {}, half);
  assert.ok(near(on.armies[A].move.leg.endAt, half + half / speed, 1e-4));
  assert.equal(on.armies[A].move.dest, G);
  const off = ok(on, "StopForceMarch", {}, half);
  assert.ok(near(off.armies[A].move.leg.endAt, eta, 1e-4));
  const there = engine.advanceTo(on, on.armies[A].move.leg.endAt);
  assert.equal(there.armies[A].location, G);
  assert.equal(there.events.filter((e) => e.type === "ArmyArrived" && e.payload.armyId === A).length, 1, "the old arrival is cancelled");
});

test("an army that waits for others still arrives with them", () => {
  let s = setup();
  s = structuredClone(ok(s, "Move", { provinceId: G, arriveAt: hours(200) }));
  const { leaveAt } = s.armies[A].wait;
  s = ok(s, "ForceMarch");
  assert.ok(s.armies[A].wait.leaveAt > leaveAt);
  assert.equal(s.armies[A].wait.arriveAt, hours(200));
  assert.ok(s.armies[A].forced);
  const back = ok(s, "StopForceMarch");
  assert.ok(Math.abs(back.armies[A].wait.leaveAt - leaveAt) < 1000);
  const late = ok(s, "StopForceMarch", {}, leaveAt + hours(1));
  assert.ok(late.armies[A].move && !late.armies[A].wait, "too late to wait: it sets out");
});

test("halting and meeting an enemy end it", () => {
  const s = ok(ok(setup(), "ForceMarch"), "Move", { provinceId: G });
  assert.equal(ok(s, "Halt", {}, hours(3)).armies[A].forced, false);
  const foe = setup({ foe: true });
  foe.armies.army_2.location = G;
  let b = ok(ok(foe, "ForceMarch"), "Move", { provinceId: G });
  b = engine.advanceTo(b, b.armies[A].move.leg.endAt);
  assert.ok(Object.keys(b.battles).length);
  assert.equal(b.armies[A].forced, false);
  assert.equal(give(b, "ForceMarch").code, "InBattle");
});

test("it is refused twice, for others' armies and for garrisons", () => {
  const s = setup({ foe: true });
  assert.equal(give(s, "StopForceMarch").code, "NotForced");
  assert.equal(give(ok(s, "ForceMarch"), "ForceMarch").code, "AlreadyForced");
  assert.equal(give(s, "ForceMarch", { armyId: "army_2" }).code, "NotOwner");
  const garrison = Object.values(s.armies).find((a) => a.owner === "west" && a.role === "garrison");
  assert.equal(give(s, "ForceMarch", { armyId: garrison.id }).code, "NotFieldArmy");
});

test("one long step gives the same as many small ones", () => {
  const s = ok(ok(setup(), "ForceMarch"), "Move", { provinceId: F });
  let step = s;
  for (let h = 5; h <= 60; h += 5) step = engine.advanceTo(step, hours(h));
  assert.deepEqual(step, engine.advanceTo(s, hours(60)));
});
