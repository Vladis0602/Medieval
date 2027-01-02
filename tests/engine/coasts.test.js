// Coast roads and coastal forts (D-221, D-222): armies stand on the shore, meet those who land there, and a
// fort there holds the landing up.
import test from "node:test";
import assert from "node:assert/strict";
import { armyLinkHours, buildWorld, createEngine, fortCoasts, fortSites, forecastBattle, heldShore, landingHours, planMove, portName, portSeas, roadBetween, seaSight, stormHours, visibleState, BORDER_FORT_ID, MS_PER_HOUR } from "../../engine/index.js";
import { rules } from "../helpers.js";
import { E, FM, GW, HC, IH, W, WM, engine, later, map, no, of, ok, scenario, setup, world } from "../fixtures/seaWorld.js";

const T = rules.sea.transport, B = rules.buildings, F = B.borderForts.position;
let n = 0;
function army(s, owner, at, units = { men_at_arms: 6 }, road = null) {
  const id = `army_c${++n}`;
  s.armies[id] = { id, owner, location: at, units: { ...units }, commanderId: null, role: "field", move: null, wait: null, road, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
}
const shore = { a: GW, b: W, f: F };
const until = (s, done, max = 400) => { for (let i = 0; i < max && !done(s); i++) s = later(s, 1); assert.ok(done(s), "never happened"); return s; };
/** West lands in north's Greenwood, where `guard` companies hold the shore, in a fort of `level`. */
function landing({ guard = null, level = 0, units = { men_at_arms: 6 }, port = true } = {}) {
  let s = setup({ wars: [["west", "north"]] });
  if (!port) s.provinces[GW].buildings = {};
  if (level) s.provinces[GW].borderForts[W] = { level, f: F };
  const g = guard && army(s, "north", GW, guard, shore);
  const id = army(s, "west", WM, units);
  s = ok(s, "west", "Embark", { armyId: id, provinceId: GW });
  return { s, id, g };
}
const type = (s, t) => s.events.find((e) => e.type === t);

test("an army marches to the shore and holds it, but not beyond; a march inland starts there", () => {
  let s = setup();
  const id = army(s, "west", WM);
  assert.equal(roadBetween(world, WM, W).km, 120);
  assert.equal(roadBetween(world, WM, E), null);
  no(s, "NoRoad", "west", "Move", { armyId: id, provinceId: WM, toward: E, frac: F });
  no(s, "AtSea", "west", "Move", { armyId: id, provinceId: WM, toward: W, frac: 0.5 });
  no(s, "UnknownProvince", "west", "Move", { armyId: id, provinceId: W, toward: WM, frac: 0.7 });
  const plan = planMove(rules, world, s, s.armies[id], s.time, { province: WM, toward: W, frac: F });
  assert.ok(Math.abs((plan.arriveAt - s.time) / MS_PER_HOUR - F * armyLinkHours(rules, world, s, s.armies[id], WM, W, "summer")) < 1e-6);
  s = until(ok(s, "west", "Move", { armyId: id, provinceId: WM, toward: W, frac: F }), (x) => x.armies[id].road);
  assert.deepEqual(s.armies[id].road, { a: WM, b: W, f: F });
  assert.equal(s.armies[id].location, WM);
  s = ok(s, "west", "Move", { armyId: id, provinceId: WM });
  assert.equal(later(s, 1).armies[id].move.leg.toFrac, 0);
  s = until(s, (x) => !x.armies[id].move);
  assert.equal(s.armies[id].road, null);
});

test("ships are boarded from the shore too, by the Port's town", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM, undefined, { a: WM, b: W, f: F });
  s = until(ok(s, "west", "Embark", { armyId: id, provinceId: GW }), (x) => x.voyages[id]);
  assert.equal(s.voyages[id].army.road, null);
});

test("coastal forts are built towards the seas of a province, and nowhere else", () => {
  assert.deepEqual(fortCoasts(world.provinces[FM], B), [W, E]);
  assert.deepEqual(fortCoasts(world.provinces[HC], B), []);
  assert.ok(fortSites(world.provinces[WM], B).includes(W));
  let s = setup();
  no(s, "NoBorder", "west", "Build", { provinceId: WM, building: BORDER_FORT_ID, toward: E });
  s = ok(s, "west", "Build", { provinceId: WM, building: BORDER_FORT_ID, toward: W });
  s = until(s, (x) => x.provinces[WM].borderForts[W]);
  assert.deepEqual(s.provinces[WM].borderForts, { [W]: { level: 1, f: F } });
});

test("whoever holds the shore meets the landing there; an empty fort holds nobody up", () => {
  const met = landing({ guard: { men_at_arms: 2 } });
  let s = until(met.s, (x) => type(x, "ArmyLanded"));
  assert.deepEqual(type(s, "ArmyLanded").payload.road, shore);
  assert.deepEqual(type(s, "BattleStarted").payload.road, shore);
  assert.deepEqual(s.armies[met.id].road, shore);
  assert.equal(type(s, "BattleStarted").payload.defender.realm, "north");
  for (const level of [0, 3]) {
    const free = landing({ level });
    s = until(free.s, (x) => type(x, "ArmyLanded"));
    assert.equal(s.armies[free.id].road, null);
    assert.equal(type(s, "BattleStarted"), undefined);
  }
});

test("a manned fort holds the landing up and turns a battle; the disorder ashore begins after the wait", () => {
  const fight = (level) => {
    const x = landing({ guard: { men_at_arms: 3 }, level, units: { men_at_arms: 6 } });
    const s = until(until(x.s, (y) => type(y, "BattleStarted")), (y) => type(y, "BattleResolved"));
    return { ...x, s, took: (type(s, "BattleResolved").time - type(s, "BattleStarted").time) / MS_PER_HOUR, won: type(s, "BattleResolved").payload.winnerRealm };
  };
  const [open, fort] = [fight(0), fight(3)];
  assert.ok(fort.took >= stormHours(rules, fort.s, 3));
  assert.ok(open.took < stormHours(rules, open.s, 3));
  assert.equal(fort.won, "north");
  const x = landing({ guard: { men_at_arms: 3 }, level: 3 });
  const s = until(x.s, (y) => type(y, "BattleStarted"));
  const landedAt = type(s, "ArmyLanded").time;
  assert.ok(Math.abs((s.armies[x.id].ashore.until - landedAt) / MS_PER_HOUR - T.ashoreHours - stormHours(rules, s, 3)) < 0.01);
});

test("the forecast of a landing is the battle on the shore, the same as the real one without luck", () => {
  const { s, id } = landing({ guard: { men_at_arms: 3 }, level: 2 });
  const f = forecastBattle(rules, world, s, id, { province: GW, landing: true, sea: W });
  assert.deepEqual([f.road, f.fort.level], [shore, 2]);
  assert.ok(f.modifiers.some((m) => m.kind === "borderFort") && f.modifiers.some((m) => m.kind === "landing"));
  assert.equal(heldShore(world, s, "west", GW, W).f, F);
  assert.equal(heldShore(world, s, "north", GW, W), null);
});

test("beaten on the shore they take to their ships again, and a stormed fort loses a level", () => {
  const lost = landing({ guard: { men_at_arms: 9 }, level: 1 });
  let s = until(lost.s, (x) => type(x, "BattleResolved"));
  assert.ok(s.voyages[lost.id]?.retreat || type(s, "ArmyDestroyed"), "off by ship");
  assert.equal(of(s, "ArmyRetreated").filter((p) => p.armyId === lost.id).length, 0);
  assert.equal(s.provinces[GW].borderForts[W].level, 1);
  const won = landing({ guard: { men_at_arms: 1 }, level: 2, units: { men_at_arms: 15 } });
  s = until(won.s, (x) => type(x, "BattleResolved"));
  assert.equal(s.provinces[GW].borderForts[W].level, 1);
  assert.deepEqual(s.armies[won.id].road, shore, "it stands on the shore; the way to the city is free");
  s = until(ok(s, "west", "Move", { armyId: won.id, provinceId: GW }), (x) => !x.armies[won.id].move);
  assert.equal(s.armies[won.id].location, GW);
});

test("a manned coastal fort sees the next seas too, and other realms see who holds it as on any road", () => {
  const s = setup();
  assert.deepEqual([...seaSight(world, s, "west")], [W]);
  s.provinces[WM].borderForts[W] = { level: 1, f: F };
  assert.deepEqual([...seaSight(world, s, "west")], [W], "empty: nothing");
  army(s, "west", WM, undefined, { a: WM, b: W, f: F });
  assert.deepEqual([...seaSight(world, s, "west")].sort(), [E, W]);
  const view = visibleState(rules, world, s, "p_west");
  assert.ok(view.seaSeen.includes(E));
  assert.equal(view.sight[W], undefined);
  assert.ok(landingHours(rules, world, s, { owner: "west", units: { men_at_arms: 1 } }, IH, E) > 0);
  assert.doesNotThrow(() => engine.advanceTo(s, s.time + 48 * MS_PER_HOUR));
});

test("one port for two seas: one road and one fort, which meets landings from either (D-253)", () => {
  const joined = structuredClone(map);
  joined.seas.shores[`${FM}|${E}`].at = joined.seas.shores[`${FM}|${W}`].at;
  const w = buildWorld(rules, joined, scenario), geo = w.provinces[FM], eng = createEngine(rules, { world: w });
  assert.deepEqual([portName(geo, E), portName(geo, W), portSeas(geo, E)], [W, W, [W, E]]);
  assert.deepEqual([portName(world.provinces[FM], E), portSeas(world.provinces[FM], E)], [E, [E]], "two ports stay two");
  assert.deepEqual(fortCoasts(geo, B), [W]);
  assert.deepEqual(Object.keys(geo.coast), [W, E], "ships sail to both seas");
  const s = structuredClone(setup({ wars: [["west", "north"]] }));
  s.provinces[FM].owner = "north";
  s.provinces[FM].borderForts[W] = { level: 1, f: F };
  const id = army(s, "north", FM, undefined, { a: FM, b: W, f: F });
  for (const zone of [W, E]) assert.deepEqual(heldShore(w, s, "west", FM, zone), { a: FM, b: W, f: F });
  assert.equal(heldShore(world, s, "west", FM, E), null, "with two ports the other is open");
  const send = (toward) => eng.applyOrder(s, { orderId: "o", playerId: "p_north", issuedAt: s.time, type: "Move", payload: { armyId: id, provinceId: FM, toward, frac: 0.3 } }, s.time);
  assert.equal(send(E).code, "NoRoad");
  assert.ok(send(W).ok);
});
