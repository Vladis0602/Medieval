// Siege stances (M7, GDD §14, D-121): bombarding, breaches, assaults, relief, forecasts, determinism.
// West owns Westmarch (capital, fort 3) and Greenwood (fort 1); east besieges Westmarch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, minutes, siegeStatus, forecastAssault, forecastSally, nextSallyAt, occupationStatus, garrisonRecovery, pairKey, occupierOf } from "../../engine/index.js";
import { hoursToBreach, fortHp } from "../../engine/combat.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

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
  assert.equal(occupationStatus(rules, world, a, IH), null);
});

// --- Allies (D-123). The tiny map has two realms, so a third one is added next to them. ---
const north = { ...structuredClone(world.realms.east), id: "north", name: "Northern Realm" };
const world3 = { ...world, realms: { ...world.realms, north }, realmIds: [...world.realmIds, "north"] };
const engine3 = createEngine(rules, { world: world3 });
PLAYER.north = "p_north";
/** East (army_2) and north (army_70), both at war with west, stand before Westmarch; allies unless told. */
function joint(east, northern, { allies = true, change = () => {} } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
  delete s.armies.army_1;
  s.realms.north = { ...structuredClone(s.realms.east), id: "north", capital: null };
  s.players.p_north = { ...structuredClone(s.players.p_east), id: "p_north", realmId: "north" };
  s.relations[pairKey("north", "west")] = structuredClone(s.relations[pairKey("east", "west")]);
  if (allies) ally(s, "north", "east");
  Object.assign(s.armies.army_2, { location: WM, units: east, homes: {} });
  if (northern) s.armies.army_70 = { ...structuredClone(s.armies.army_2), id: "army_70", owner: "north", units: northern, commanderId: null };
  change(s);
  return engine3.advanceTo(s, minutes(10));
}
const send3 = (s, realm, type, payload) => engine3.applyOrder(s, order(PLAYER[realm], type, payload), s.time);
const ok3 = (s, ...a) => { const r = send3(s, ...a); assert.ok(r.ok, `${r.code} ${r.reason}`); return r.state; };

test("allies besiege together: both armies and both realms' engines count; the leader picks the stance", () => {
  let s = joint({ men_at_arms: 5 }, { battering_ram: 4 });
  const siege = siegeStatus(rules, world3, s, WM);
  assert.equal(siege.realm, "east", "the bigger contingent leads when both arrive at once");
  assert.deepEqual(siege.realms, ["east", "north"]);
  assert.deepEqual(siege.armies, ["army_2", "army_70"]);
  assert.equal(send3(s, "north", "SiegeStance", { armyId: "army_70", stance: "bombard" }).code, "NotSiegeLeader");
  s = ok3(s, "east", "SiegeStance", { armyId: "army_2", stance: "bombard" }); // with north's rams
  s = engine3.advanceTo(s, s.time + hours(2));
  assert.ok(s.provinces[WM].fortHp < 12000 - 2 * 4 * 300);
});

test("realms that aren't allies don't add up: only the bigger one besieges", () => {
  const s = joint({ men_at_arms: 5 }, { battering_ram: 4 }, { allies: false });
  assert.deepEqual(siegeStatus(rules, world3, s, WM).armies, ["army_2"]);
  assert.equal(send3(s, "north", "Assault", { armyId: "army_70" }).code, "NotBesieging");
  assert.equal(send3(s, "east", "SiegeStance", { armyId: "army_2", stance: "bombard" }).code, "NoSiegeEngines");
});

test("the realm that began the siege leads, even beside a bigger ally; if it leaves, the ally goes on", () => {
  let s = structuredClone(joint({ men_at_arms: 1 }, null));
  s.armies.army_70 = { ...structuredClone(s.armies.army_2), id: "army_70", owner: "north", units: { men_at_arms: 4 }, commanderId: null };
  s = engine3.advanceTo(s, s.time + hours(5));
  assert.equal(s.provinces[WM].occupation.realm, "east");
  const { since } = s.provinces[WM].occupation;
  const food = s.provinces[WM].food;
  s = ok3(s, "east", "Move", { armyId: "army_2", provinceId: IH });
  s = engine3.advanceTo(s, s.time + minutes(20));
  assert.equal(s.provinces[WM].occupation.realm, "north");
  assert.equal(s.provinces[WM].occupation.since, since, "the same siege");
  assert.ok(s.provinces[WM].food < food);
  assert.equal(eventsOf(s, "OccupationEnded").length, 0);
  assert.deepEqual(eventsOf(s, "SiegeLeaderChanged")[0].payload, { provinceId: WM, from: "east", realm: "north", owner: "west" });
  assert.equal(occupierOf(s, WM).realm, "north");
});

test("an assault is each realm's choice; an ally can join it, and the leader gets the province", () => {
  let s = joint({ men_at_arms: 5 }, { men_at_arms: 4 }, { change: (x) => { x.provinces[WM].fortLevel = 4; x.provinces[WM].fortHp = 16000; garrison(x).units.levy_spearmen = 4; } });
  const alone = forecastAssault(rules, world3, s, "army_70");
  assert.deepEqual(alone.attacker.armies, ["army_70"]);
  s = ok3(s, "north", "Assault", { armyId: "army_70" });
  assert.deepEqual(Object.values(s.battles)[0].sides.a, { realm: "north", armies: ["army_70"] }, "east stays in camp");
  s = engine3.advanceTo(s, s.time + hours(1));
  const both = forecastAssault(rules, world3, s, "army_2");
  assert.deepEqual(both.attacker.armies, ["army_70", "army_2"]);
  assert.ok(both.defender.strengthEnd < alone.defender.strengthEnd, "two hit harder than one");
  s = ok3(s, "east", "Assault", { armyId: "army_2" });
  assert.equal(Object.keys(s.battles).length, 1);
  s = structuredClone(s);
  s.provinces[WM].fortHp = 0;
  Object.assign(Object.values(s.battles)[0].combat, { fortLevel: 0, breached: true });
  s = engine3.advanceTo(s, s.time + hours(20));
  const r = eventsOf(s, "BattleResolved")[0].payload;
  assert.equal(r.winnerRealm, "north");
  assert.deepEqual(r.attacker.allies, ["east"]);
  const c = eventsOf(s, "ProvinceCaptured")[0].payload;
  assert.equal(c.to, "east");
  assert.deepEqual(c.allies, ["north"]);
  assert.equal(s.provinces[WM].owner, "east");
});

test("a leader beaten in its assault retreats; its ally keeps the siege going", () => {
  let s = joint({ levy_spearmen: 3 }, { levy_spearmen: 2 });
  s = ok3(s, "east", "Assault", { armyId: "army_2" });
  while (!eventsOf(s, "BattleResolved").length) s = engine3.advanceTo(s, s.time + hours(1));
  s = engine3.advanceTo(s, s.time + minutes(20));
  assert.equal(eventsOf(s, "BattleResolved")[0].payload.winnerRealm, "west");
  assert.equal(s.provinces[WM].occupation.realm, "north");
  assert.deepEqual(siegeStatus(rules, world3, s, WM).armies, ["army_70"]);
});

// --- Siege engines built on site (D-124) ---
/** East besieges Westmarch, rich, with a Siege Workshop of this level at home. */
const yard = (units, level = 2, change = () => {}) => besieged(units, (s) => {
  s.provinces[IH].buildings.siege_workshop = level;
  Object.assign(s.realms.east.resources, { gold: 20000, timber: 20000, iron: 5000, manpower: 2000 });
  change(s);
});
const build = { armyId: "army_2", unit: "battering_ram" };
const SITE = rules.terrain.siegeOnSite;
const ramMs = hours(rules.units.battering_ram.buildHours * SITE.buildTimeMultiplier[TERRAIN]);

test("an engine that a full army has no room for forms an army beside it (D-269)", () => {
  let s = ok(yard({ men_at_arms: rules.data.units.armies.maxCompanies }), "east", "BuildEngine", build);
  s = engine.advanceTo(s, s.time + ramMs);
  assert.equal(s.armies.army_2.units.battering_ram, undefined);
  const { armyId } = eventsOf(s, "EngineBuilt")[0].payload;
  const beside = s.armies[armyId];
  assert.deepEqual([Object.keys(beside.units), beside.location, beside.owner], [["battering_ram"], WM, "east"]);
  assert.ok(beside.units.battering_ram > 0.99);
  assert.ok(siegeStatus(rules, world, s, WM).armies.includes(armyId), "it takes part in the siege");
});

test("a ram built on site costs timber and time by terrain, joins the army, and can bombard", () => {
  let s = yard({ men_at_arms: 3 });
  const before = { ...s.realms.east.resources };
  s = ok(s, "east", "BuildEngine", build);
  const { cost, manpower } = rules.units.battering_ram;
  assert.equal(before.timber - s.realms.east.resources.timber, Math.round(cost.timber * SITE.timberCostMultiplier[TERRAIN]));
  assert.equal(before.gold - s.realms.east.resources.gold, cost.gold);
  assert.equal(before.manpower - s.realms.east.resources.manpower, manpower);
  const start = s.time;
  assert.equal(engine.advanceTo(s, start + ramMs - 1).armies.army_2.units.battering_ram, undefined);
  s = engine.advanceTo(s, start + ramMs);
  assert.equal(s.armies.army_2.units.battering_ram, 1);
  assert.deepEqual(s.provinces[WM].occupation.works, []);
  assert.equal(eventsOf(s, "EngineBuilt")[0].payload.armyId, "army_2");
  ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "bombard" });
});

test("building on site is refused without a siege, know-how, a crew, room, money or paid upkeep", () => {
  const s = yard({ men_at_arms: 3 });
  no(s, "NotSiegeEngine", "east", "BuildEngine", { armyId: "army_2", unit: "knights" });
  no(s, "NotSiegeEngine", "east", "BuildEngine", { armyId: "army_2", unit: "constructor" });
  no(s, "NotOwner", "west", "BuildEngine", build);
  no(yard({ men_at_arms: 3 }, 0), "BuildingRequired", "east", "BuildEngine", build);
  no(yard({ men_at_arms: 3 }, 1), "BuildingRequired", "east", "BuildEngine", { armyId: "army_2", unit: "trebuchet" });
  ok(yard({ men_at_arms: 3 }, 2), "east", "BuildEngine", { armyId: "army_2", unit: "trebuchet" });
  no(yard({ men_at_arms: 1, levy_spearmen: 5 }), "NoEngineers", "east", "BuildEngine", build);
  ok(yard({ huscarls: 2 }), "east", "BuildEngine", build); // in place of Men-at-Arms
  no(yard({ men_at_arms: 3 }, 2, (x) => { x.realms.east.resources.timber = 100; }), "NotEnoughResources", "east", "BuildEngine", build);
  const unpaid = structuredClone(s);
  unpaid.realms.east.upkeepUnpaid = true;
  no(unpaid, "RecruitingStopped", "east", "BuildEngine", build);
  let full = s;
  for (let i = 0; i < 4; i++) full = ok(full, "east", "BuildEngine", build);
  no(full, "QueueFull", "east", "BuildEngine", build);
  no(engine.createGame({ gameSeed: 3, players: [{ id: "p_east", realmId: "east" }] }), "NotBesieging", "east", "BuildEngine", build);
});

test("a commander is crew enough, and a Siege Engineer builds faster", () => {
  const led = (traits) => yard({ levy_spearmen: 5 }, 2, (x) => {
    x.characters.char_test = { id: "char_test", realmId: "east", role: "commander", name: "T", martial: 5, traits, status: "active", armyId: "army_2" };
    x.armies.army_2.commanderId = "char_test";
  });
  const time = (s) => { const t = ok(s, "east", "BuildEngine", build); return t.provinces[WM].occupation.works[0].finishAt - t.time; };
  assert.equal(time(led([])), ramMs);
  assert.equal(time(led(["siege_engineer"])), Math.round(ramMs * SITE.siegeEngineerTraitTimeMultiplier));
});

test("engines queue one after another; cancelling refunds all of a waiting one, a share of the one being built", () => {
  let s = yard({ men_at_arms: 3 });
  const gold = s.realms.east.resources.gold;
  for (let i = 0; i < 3; i++) s = ok(s, "east", "BuildEngine", build);
  const [a, b, c] = s.provinces[WM].occupation.works;
  assert.ok(a.startedAt !== null && b.startedAt === null);
  no(s, "UnknownJob", "east", "CancelEngine", { armyId: "army_2", jobId: "eng_99" });
  s = ok(s, "east", "CancelEngine", { armyId: "army_2", jobId: c.id });
  assert.equal(s.realms.east.resources.gold, gold - 2 * 540);
  s = ok(s, "east", "CancelEngine", { armyId: "army_2", jobId: a.id });
  assert.equal(s.realms.east.resources.gold, gold - 540 - 540 * (1 - rules.buildings.recruitment.cancelRefund));
  assert.equal(s.provinces[WM].occupation.works[0].startedAt, s.time, "the next one starts at once");
  assert.equal(engine.advanceTo(s, s.time + ramMs).armies.army_2.units.battering_ram, 1);
});

test("engines on order are refunded when the besiegers leave or the castle falls", () => {
  let s = ok(ok(yard({ men_at_arms: 3 }), "east", "BuildEngine", build), "east", "BuildEngine", build);
  const left = engine.advanceTo(ok(s, "east", "Move", { armyId: "army_2", provinceId: IH }), s.time + minutes(20));
  const e = eventsOf(left, "EnginesAbandoned")[0].payload;
  assert.deepEqual(e.units, ["battering_ram", "battering_ram"]);
  assert.equal(e.refund.gold, 540 + 540 * 0.75);
  assert.ok(!left.scheduled.some((x) => x.type === "EngineDone"));
  s = structuredClone(s);
  delete s.armies[garrison(s).id];
  s = engine.advanceTo(s, s.time + minutes(10));
  assert.deepEqual(s.provinces[WM].occupation.works, []);
  assert.equal(eventsOf(s, "EnginesAbandoned").length, 1);
  s = engine.advanceTo(s, s.time + ramMs);
  assert.equal(s.provinces[WM].owner, "east");
  assert.equal(s.armies.army_2.units.battering_ram, undefined);
});

test("an engine finished during an assault waits until the fighting is over", () => {
  let s = ok(yard({ men_at_arms: 8 }), "east", "BuildEngine", build);
  s = engine.advanceTo(s, s.time + ramMs - minutes(5));
  s = ok(s, "east", "Assault", { armyId: "army_2" });
  s = engine.advanceTo(s, s.time + minutes(5));
  assert.equal(Object.keys(s.battles).length, 1);
  assert.equal(s.provinces[WM].occupation.works.length, 1);
  assert.equal(s.armies.army_2.units.battering_ram, undefined);
  while (Object.keys(s.battles).length) s = engine.advanceTo(s, s.time + minutes(10));
  s = engine.advanceTo(s, s.time + hours(1));
  assert.ok(eventsOf(s, "EngineBuilt").length + eventsOf(s, "EnginesAbandoned").length === 1, "built or refunded, never lost");
});

test("allies each have their own yard at a joint siege; one leaving is refunded alone", () => {
  let s = joint({ men_at_arms: 3 }, { men_at_arms: 2 }, { change: (x) => {
    x.provinces[IH].buildings.siege_workshop = 1;
    x.provinces[GW].owner = "north"; x.provinces[GW].buildings.siege_workshop = 1;
    for (const r of ["east", "north"]) Object.assign(x.realms[r].resources, { gold: 9000, timber: 9000, manpower: 900 });
  } });
  s = ok3(ok3(s, "east", "BuildEngine", build), "north", "BuildEngine", { armyId: "army_70", unit: "battering_ram" });
  const works = s.provinces[WM].occupation.works;
  assert.ok(works.every((j) => j.startedAt === s.time), "both build at once");
  assert.equal(send3(s, "north", "CancelEngine", { armyId: "army_70", jobId: works[0].id }).code, "UnknownJob");
  s = ok3(s, "north", "Move", { armyId: "army_70", provinceId: GW });
  s = engine3.advanceTo(s, s.time + minutes(20));
  assert.deepEqual(s.provinces[WM].occupation.works.map((j) => j.realm), ["east"]);
  assert.equal(eventsOf(s, "EnginesAbandoned")[0].payload.realm, "north");
});

test("building on site: one jump equals many small steps", () => {
  const s0 = ok(ok(yard({ men_at_arms: 4 }), "east", "BuildEngine", build), "east", "BuildEngine", build);
  const end = s0.time + 2 * ramMs + hours(1);
  let s = s0;
  while (s.time < end) s = engine.advanceTo(s, Math.min(end, s.time + minutes(37)));
  assert.deepEqual(s, engine.advanceTo(s0, end));
  assert.equal(Math.ceil(s.armies.army_2.units.battering_ram), 2);
});

// --- Sallying out (D-125) ---
const sally = { provinceId: WM };

test("a sally is one round against everyone in the camp, and the siege goes on without a pause", () => {
  const s = besieged({ men_at_arms: 6, battering_ram: 2 });
  const out = ok(s, "west", "Sally", sally);
  const e = eventsOf(out, "SallyFought")[0].payload;
  assert.equal(e.rounds.length, 1);
  assert.equal(e.fortLevel, 0, "in the open: no walls for either side");
  assert.equal(e.besiegersBroke, false);
  assert.deepEqual(out.battles, {});
  assert.ok(garrison(out).units.levy_spearmen < 3);
  assert.ok(out.armies.army_2.units.battering_ram < 2);
  assert.ok(Math.abs(out.armies.army_2.units.battering_ram - e.end.b.battering_ram) < 1e-9);
  assert.equal(out.provinces[WM].fortHp, s.provinces[WM].fortHp);
  assert.equal(engine.advanceTo(out, out.time + hours(1)).provinces[WM].food, engine.advanceTo(s, s.time + hours(1)).provinces[WM].food);
});

test("engines left unguarded suffer far more than behind Men-at-Arms", () => {
  const lost = (units) => units.battering_ram - ok(besieged(units), "west", "Sally", sally).armies.army_2.units.battering_ram;
  assert.ok(lost({ battering_ram: 4 }) > 3 * lost({ battering_ram: 4, men_at_arms: 4 }));
});

test("besiegers who break retreat and lose the siege", () => {
  let s = structuredClone(besieged({ battering_ram: 1 }));
  garrison(s).units.levy_spearmen = 12;
  s = ok(s, "west", "Sally", sally);
  assert.equal(eventsOf(s, "SallyFought")[0].payload.besiegersBroke, true);
  assert.ok(!s.armies.army_2 || s.armies.army_2.move?.retreat);
  s = engine.advanceTo(s, s.time + minutes(20));
  assert.equal(s.provinces[WM].occupation, null);
});

test("a garrison that dies in its sally leaves the castle open", () => {
  let s = structuredClone(besieged({ men_at_arms: 8 }));
  garrison(s).units.levy_spearmen = 0.05;
  s = ok(s, "west", "Sally", sally);
  assert.equal(garrison(s), undefined);
  assert.equal(eventsOf(s, "ArmyDestroyed")[0].payload.reason, "sally");
  s = engine.advanceTo(s, s.time + hours(2));
  assert.equal(s.provinces[WM].owner, "east");
});

test("sally orders: only the owner, only besieged, not during a battle, once per 12 hours", () => {
  const s = besieged({ men_at_arms: 6 });
  no(s, "NotOwner", "east", "Sally", sally);
  no(s, "NotBesieged", "west", "Sally", { provinceId: GW });
  no(s, "UnknownProvince", "west", "Sally", { provinceId: "prov_none" });
  no(ok(s, "east", "Assault", { armyId: "army_2" }), "BattleUnderWay", "west", "Sally", sally);
  const out = ok(s, "west", "Sally", sally);
  no(out, "SallyTooSoon", "west", "Sally", sally);
  const at = nextSallyAt(rules, out.provinces[WM]);
  assert.equal(at, out.time + hours(rules.buildings.fortifications.sallyCooldownHours));
  no(engine.advanceTo(out, at - 1), "SallyTooSoon", "west", "Sally", sally);
  ok(engine.advanceTo(out, at), "west", "Sally", sally);
});

test("a sally hits allied besiegers alike; the forecast is its round without luck", () => {
  const s = joint({ men_at_arms: 3 }, { battering_ram: 2 });
  const f = forecastSally(rules, world3, s, WM);
  assert.deepEqual(f.defender.armies, ["army_2", "army_70"]);
  assert.equal(f.rounds, 1);
  const out = ok3(s, "west", "Sally", sally);
  const e = eventsOf(out, "SallyFought")[0].payload;
  assert.deepEqual(e.defender.realms, ["east", "north"]);
  assert.ok(out.armies.army_2.units.men_at_arms < 3 && out.armies.army_70.units.battering_ram < 2);
  for (const u of ["men_at_arms", "battering_ram"]) {
    const start = f.defender.start[u];
    const expected = start - f.defender.end[u], real = start - e.end.b[u];
    assert.ok(real / expected > 0.85 && real / expected < 1.15, `${u}: ${real} vs ${expected}`);
  }
  assert.deepEqual(ok3(s, "west", "Sally", sally).armies, out.armies, "the same again");
});

// --- Standing siege orders (D-126) ---
const setTo = (siegeOrder) => (s) => { s.armies.army_2.siegeOrder = siegeOrder; };

test("SetSiegeOrder: validated, stored, works on the march, copied by a split", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
  const set = { armyId: "army_2", siegeOrder: "assault" };
  assert.equal(s.armies.army_2.siegeOrder, "blockade");
  no(s, "NotOwner", "west", "SetSiegeOrder", set);
  no(s, "UnknownArmy", "east", "SetSiegeOrder", { ...set, armyId: "army_99" });
  no(s, "NotFieldArmy", "east", "SetSiegeOrder", { ...set, armyId: "army_6" });
  no(s, "BadPayload", "east", "SetSiegeOrder", { ...set, siegeOrder: "sack" });
  no(s, "AlreadySet", "east", "SetSiegeOrder", { ...set, siegeOrder: "blockade" });
  const marching = ok(s, "east", "Move", { armyId: "army_2", provinceId: GW });
  assert.equal(ok(marching, "east", "SetSiegeOrder", set).armies.army_2.siegeOrder, "assault");
  const split = ok(ok(s, "east", "SetSiegeOrder", set), "east", "Split", { armyId: "army_2", units: { levy_spearmen: 1 } });
  assert.equal(split.armies[eventsOf(split, "ArmySplit")[0].payload.newArmyId].siegeOrder, "assault");
});

test("ordered to bombard: starts with an engine, waits for one without; the player's word goes first", () => {
  const units = { men_at_arms: 4, battering_ram: 2 };
  let s = besieged(units, setTo("bombard"));
  assert.equal(siegeStatus(rules, world, s, WM).stance, "bombard");
  assert.deepEqual(eventsOf(s, "SiegeStanceSet").map((e) => e.payload.standing), [true]);
  assert.equal(siegeStatus(rules, world, besieged(units), WM).stance, "blockade", "the default order");
  s = ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "blockade" });
  assert.equal(s.armies.army_2.siegeOrder, "blockade");
  assert.equal(siegeStatus(rules, world, engine.advanceTo(s, s.time + hours(2)), WM).stance, "blockade", "not undone");
  let w = structuredClone(besieged({ men_at_arms: 4 }, setTo("bombard")));
  assert.equal(siegeStatus(rules, world, w, WM).stance, "blockade");
  w.armies.army_2.units.battering_ram = 1;
  w = engine.advanceTo(w, w.time + minutes(10));
  assert.equal(siegeStatus(rules, world, w, WM).stance, "bombard");
});

test("ordered to storm: at once when the forecast is good, else not before it is", () => {
  const strong = besieged({ men_at_arms: 30 }, setTo("assault"));
  assert.equal(eventsOf(strong, "BattleStarted").filter((e) => e.payload.assault).length, 1);
  const units = { men_at_arms: 4, battering_ram: 3 };
  const min = rules.buildings.fortifications.stormOrder.minStrengthLeft;
  let s = besieged(units, setTo("assault"));
  assert.equal(siegeStatus(rules, world, s, WM).stance, "bombard", "it bombards meanwhile");
  assert.deepEqual(s.battles, {});
  s = ok(ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "blockade" }), "east", "SetSiegeOrder", { armyId: "army_2", siegeOrder: "assault" });
  s = ok(s, "east", "SiegeStance", { armyId: "army_2", stance: "bombard" });
  assert.equal(s.armies.army_2.siegeOrder, "assault", "Bombard by hand keeps the order to storm");
  let before = s;
  for (let i = 0; i < 24 * 6 && !Object.keys(s.battles).length; i++) { before = s; s = engine.advanceTo(s, s.time + minutes(10)); }
  assert.equal(Object.values(s.battles).length, 1, "stormed in the end");
  assert.ok(before.provinces[WM].fortHp < strong.provinces[WM].fortHp, "after some bombardment");
  const f = forecastAssault(rules, world, s, "army_2") ?? forecastAssault(rules, world, before, "army_2");
  assert.equal(f.winner, "attacker");
  assert.ok(f.attacker.strengthEnd > min - 0.05);
});

test("among allies the leader's orders set the stance; each realm storms for itself", () => {
  const both = (order2, order70) => { const s = structuredClone(joint({ men_at_arms: 4 }, { battering_ram: 2 })); s.armies.army_70.units.men_at_arms = 30; s.armies.army_2.siegeOrder = order2; s.armies.army_70.siegeOrder = order70; return engine3.advanceTo(s, s.time + hours(1)); };
  assert.equal(siegeStatus(rules, world3, both("blockade", "bombard"), WM).stance, "blockade");
  assert.equal(siegeStatus(rules, world3, both("bombard", "blockade"), WM).stance, "bombard");
  const s = both("blockade", "assault");
  const start = eventsOf(s, "BattleStarted").find((e) => e.payload.assault);
  assert.equal(start.payload.attacker.realm, "north");
  assert.deepEqual(start.payload.attacker.armies, ["army_70"]);
});

test("standing siege orders: deterministic, and one call equals many small steps", () => {
  const s = besieged({ men_at_arms: 4, battering_ram: 3 }, setTo("assault"));
  const end = s.time + hours(48);
  let step = s;
  while (step.time < end) step = engine.advanceTo(step, Math.min(end, step.time + minutes(17)));
  assert.deepEqual(step, engine.advanceTo(s, end));
});

test("a Stone Keep can be taken three ways: starved, breached and stormed, or stormed over its walls", () => {
  assert.equal(besieged({ men_at_arms: 4 }).provinces[WM].fortLevel, 3);
  const taken = (units, siegeOrder, act = (s) => s) => {
    const start = act(besieged(units, (x) => { x.armies.army_2.siegeOrder = siegeOrder; }));
    const s = engine.advanceTo(start, hours(24 * 7));
    assert.equal(s.provinces[WM].owner, "east");
    const at = eventsOf(s, "ProvinceCaptured")[0].time; // before the army recovers in its new castle (D-179)
    return { s, hours: at / hours(1), kept: engine.advanceTo(start, at).armies.army_2.units.men_at_arms / units.men_at_arms };
  };
  const starved = taken({ men_at_arms: 6 }, "blockade");
  const breached = taken({ men_at_arms: 6, battering_ram: 3 }, "bombard", (s) => {
    const at = siegeStatus(rules, world, s, WM).breachAt;
    return ok(engine.advanceTo(s, Math.ceil(at) + hours(1)), "east", "Assault", { armyId: "army_2" });
  });
  const stormed = taken({ men_at_arms: 6 }, "blockade", (s) => ok(s, "east", "Assault", { armyId: "army_2" }));
  assert.equal(eventsOf(starved.s, "BattleStarted").length, 0);
  assert.equal(eventsOf(breached.s, "WallsBreached").length, 1);
  assert.equal(eventsOf(stormed.s, "WallsBreached").length, 0);
  assert.ok(breached.hours < starved.hours && stormed.hours < starved.hours, "starving takes longest");
  assert.ok(stormed.kept < breached.kept - 0.15, "standing walls cost the most lives");
});
