// Siege stances (M7, GDD §14, D-121): bombarding, breaches, assaults, relief, forecasts, determinism.
// West owns Westmarch (capital, fort 3) and Greenwood (fort 1); east besieges Westmarch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, minutes, siegeStatus, forecastAssault, occupationStatus, garrisonRecovery } from "../../engine/index.js";
import { hoursToBreach, fortHp } from "../../engine/combat.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold";
const PLAYER = { west: "p_west", east: "p_east" };
const TERRAIN = world.provinces[WM].terrain;
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);
const send = (s, realm, type, payload) => engine.applyOrder(s, order(PLAYER[realm], type, payload), s.time);
const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, `${r.code} ${r.reason}`); return r.state; };
const no = (s, code, ...a) => assert.equal(send(s, ...a).code, code);

/** East's army_2, with these companies, has besieged Westmarch since the first tick. */
function besieged(units, change = () => {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
  delete s.armies.army_1;
  s.armies.army_2.location = WM;
  s.armies.army_2.units = units;
  s.armies.army_2.homes = {};
  change(s);
  return engine.advanceTo(s, minutes(10));
}
const garrison = (s) => Object.values(s.armies).find((a) => a.role === "garrison" && a.location === WM);

test("bombard: engines breach the walls in the simulator's time while the blockade goes on", () => {
  let s = besieged({ battering_ram: 4, men_at_arms: 4 });
  assert.equal(siegeStatus(rules, world, s, WM).stance, "blockade");
  assert.equal(engine.advanceTo(s, s.time + hours(5)).provinces[WM].fortHp, s.provinces[WM].fortHp, "a blockade spares the walls");
  const start = s.time, food = s.provinces[WM].food;
  s = ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "bombard" });
  const eta = siegeStatus(rules, world, s, WM).breachAt;
  // The land feeds only half of this army, so the rams lose a little strength: within 3%.
  const ideal = hours(hoursToBreach(rules, "battering_ram", 4, 3, TERRAIN));
  const close = (t) => Math.abs((t - start) / ideal - 1) < 0.03;
  assert.ok(close(eta), `${eta} vs ${ideal}`);
  s = engine.advanceTo(s, start + hours(5));
  assert.ok(s.provinces[WM].food < food, "the garrison still eats");
  s = engine.advanceTo(s, Math.round(eta) + minutes(30));
  assert.equal(s.provinces[WM].fortHp, 0);
  assert.equal(eventsOf(s, "WallsBreached").length, 1);
  assert.ok(close(eventsOf(s, "WallsBreached")[0].time));
  no(ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "blockade" }), "AlreadyBreached", "east", "SiegeStance", { armyId: "army_2", stance: "bombard" });
});

test("orders are refused without engines, a siege, or the army", () => {
  const s = besieged({ men_at_arms: 4 });
  no(s, "NoSiegeEngines", "east", "SiegeStance", { armyId: "army_2", stance: "bombard" });
  no(s, "SameStance", "east", "SiegeStance", { armyId: "army_2", stance: "blockade" });
  no(s, "BadPayload", "east", "SiegeStance", { armyId: "army_2", stance: "storm" });
  no(s, "NotOwner", "west", "Assault", { armyId: "army_2" });
  no(ok(s, "east", "Pillage", { armyId: "army_2" }), "NotBesieging", "east", "Assault", { armyId: "army_2" });
  const home = engine.createGame({ gameSeed: 3, players: [{ id: "p_east", realmId: "east" }] });
  no(home, "NotBesieging", "east", "Assault", { armyId: "army_2" });
  no(ok(s, "east", "Assault", { armyId: "army_2" }), "InBattle", "east", "Assault", { armyId: "army_2" });
});

test("an assault on standing walls is far bloodier than after a breach", () => {
  const units = { men_at_arms: 8 };
  const whole = forecastAssault(rules, world, besieged(units), "army_2");
  const broken = forecastAssault(rules, world, besieged(units, (s) => { s.provinces[WM].fortHp = 0; }), "army_2");
  assert.equal(whole.breachedAfter, null);
  assert.equal(broken.breachedAfter, 0);
  assert.equal(broken.winner, "attacker");
  assert.ok(broken.attacker.strengthEnd > whole.attacker.strengthEnd + 0.1, `${broken.attacker.strengthEnd} vs ${whole.attacker.strengthEnd}`);
  assert.ok(whole.modifiers.some((m) => m.kind === "walls" && m.value < 0.5));
  assert.ok(!broken.modifiers.some((m) => m.kind === "walls" || m.kind === "fort"));
});

test("a won assault destroys the garrison; the province falls and broken walls keep a quarter", () => {
  let s = besieged({ men_at_arms: 10 }, (x) => { x.provinces[WM].fortHp = 0; });
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  assert.equal(eventsOf(s, "BattleStarted")[0].payload.assault, true);
  s = engine.advanceTo(s, s.time + hours(20));
  const r = eventsOf(s, "BattleResolved")[0].payload;
  assert.equal(r.winnerRealm, "east");
  assert.equal(r.fortLevel, 3);
  assert.equal(garrison(s), undefined);
  assert.equal(eventsOf(s, "ArmyDestroyed")[0].payload.reason, "assault");
  assert.equal(s.provinces[WM].owner, "east");
  assert.equal(eventsOf(s, "ProvinceCaptured")[0].payload.from, "west");
  // It repairs from there: 2% of full per hour.
  const full = fortHp(rules, 3, TERRAIN);
  const since = (s.time - eventsOf(s, "ProvinceCaptured")[0].time) / hours(1);
  assert.ok(Math.abs(s.provinces[WM].fortHp / full - (0.25 + 0.02 * (since + 1 / 6))) < 1e-6);
});

test("a beaten assault retreats and lifts the siege; the garrison keeps its losses", () => {
  let s = besieged({ levy_spearmen: 2 });
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  while (s.provinces[WM].occupation) s = engine.advanceTo(s, s.time + minutes(10));
  assert.equal(eventsOf(s, "BattleResolved")[0].payload.winnerRealm, "west");
  assert.ok(eventsOf(s, "ArmyRetreated").length === 1 || eventsOf(s, "ArmyDestroyed").length === 1);
  assert.ok(garrison(s).units.levy_spearmen < 3 && garrison(s).units.levy_spearmen > 1);
});

test("engines breach the walls during an assault and never hit the garrison through them", () => {
  let s = besieged({ battering_ram: 12, men_at_arms: 6 });
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  const f = forecastAssault(rules, world, besieged({ battering_ram: 12, men_at_arms: 6 }), "army_2");
  assert.ok(f.breachedAfter >= 3 && f.breachedAfter <= 5, String(f.breachedAfter));
  s = engine.advanceTo(s, s.time + hours(f.breachedAfter + 1));
  assert.equal(s.provinces[WM].fortHp, 0);
  assert.equal(eventsOf(s, "WallsBreached").length, 1);
  const rams = forecastAssault(rules, world, besieged({ battering_ram: 1 }), "army_2");
  assert.ok(rams.defender.strengthEnd === 1 || rams.breachedAfter !== null, "a lone ram does nothing to the garrison");
});

test("a garrison that beat the besiegers off recovers a company per 12 hours, up to full", () => {
  let s = besieged({ levy_spearmen: 2 });
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  while (s.provinces[WM].occupation) s = engine.advanceTo(s, s.time + minutes(10));
  const F = rules.buildings.fortifications;
  const hurt = garrison(s).units.levy_spearmen;
  const r = garrisonRecovery(rules, world, s, WM);
  assert.ok(Math.abs(r.missing - (3 - hurt)) < 1e-9);
  const six = engine.advanceTo(s, s.time + hours(6));
  assert.ok(Math.abs(garrison(six).units.levy_spearmen - Math.min(3, hurt + 6 / F.garrisonRefillHoursPerCompany)) < 1e-6);
  const later = engine.advanceTo(s, s.time + Math.ceil(hours(r.hours)) + minutes(10));
  assert.equal(garrison(later).units.levy_spearmen, 3);
  assert.equal(garrisonRecovery(rules, world, later, WM), null);
  // Not while besieged or unpaid, and a garrison that is gone doesn't come back.
  const held = structuredClone(besieged({ men_at_arms: 3 }));
  garrison(held).units.levy_spearmen = 1;
  assert.equal(garrison(engine.advanceTo(held, held.time + hours(6))).units.levy_spearmen, 1);
  const gone = structuredClone(s);
  delete gone.armies[garrison(gone).id];
  assert.equal(garrison(engine.advanceTo(gone, gone.time + hours(24))), undefined);
});

test("a minor's garrison recovers to what the scenario gives it, unit by unit", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [] }));
  const g = Object.values(s.armies).find((a) => a.location === "prov_fenmoor" && a.role === "garrison");
  const full = { ...g.units };
  g.units = { [Object.keys(full)[0]]: 0.5 };
  assert.deepEqual(engine.advanceTo(s, hours(24 * 7)).armies[g.id].units, full);
});

test("starvation takes a share of what is left: losses in an assault stay lost", () => {
  let s = besieged({ men_at_arms: 4 }, (x) => { x.provinces[WM].food = 0; });
  s = engine.advanceTo(s, s.time + hours(4));
  const a = structuredClone(s);
  garrison(a).units.levy_spearmen /= 2;
  const before = garrison(s).units.levy_spearmen;
  const later = (x) => garrison(engine.advanceTo(x, x.time + hours(2))).units.levy_spearmen;
  assert.ok(later(s) < before);
  assert.ok(Math.abs(later(a) - later(s) / 2) < 1e-9);
});

test("relief: the garrison's field army arriving calls the assault off for a field battle", () => {
  let s = besieged({ men_at_arms: 6 });
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  s = structuredClone(engine.advanceTo(s, s.time + hours(1)));
  const g = garrison(s);
  s.armies.army_90 = { ...structuredClone(g), id: "army_90", role: "field", location: GW, road: { a: GW, b: WM, f: 0.98 }, units: { men_at_arms: 3 }, homes: {} };
  s.armies.army_90.location = WM; // the road point is on Westmarch's side, just before the city
  s = ok(s, "west", "Move", { armyId: "army_90", provinceId: WM });
  s = engine.advanceTo(s, s.armies.army_90.move.leg.endAt);
  assert.equal(eventsOf(s, "AssaultCalledOff").length, 1);
  const b = Object.values(s.battles)[0];
  assert.equal(b.assault, null);
  assert.equal(b.combat.fortLevel, 0);
  const west = [b.sides.a, b.sides.b].find((x) => x.realm === "west");
  assert.deepEqual([...west.armies].sort(), [g.id, "army_90"].sort());
});

test("determinism and catch-up: bombard, then assault, in one jump or in small steps", () => {
  const run = (step) => {
    const give = (x, type, payload) => { const r = engine.applyOrder(x, { ...order("p_east", type, payload), orderId: type }, x.time); assert.ok(r.ok, r.reason); return r.state; };
    let s = besieged({ battering_ram: 2, men_at_arms: 7 });
    s = give(s, "SiegeStance", { armyId: "army_2", stance: "bombard" });
    const go = (to) => { while (s.time < to) s = engine.advanceTo(s, Math.min(to, s.time + step)); };
    go(hours(12));
    s = give(s, "Assault", { armyId: "army_2" });
    go(hours(40));
    return s;
  };
  const a = run(hours(40)), b = run(minutes(25));
  assert.deepEqual(a, b);
  assert.ok(eventsOf(a, "BattleResolved").length);
  assert.equal(occupationStatus(rules, a, IH), null);
});
