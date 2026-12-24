// What allies gain (M10, GDD §18a, D-141), on the test map shared by four realms: west in
// Westmarch, north in Greenwood, east in Ironhold, south in Highcrag; Fenmoor is independent.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, hours, canEnter, provinceSupply, armyLosses, occupationStatus, forecastBattle, visibleState, pairKey,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const scenario = structuredClone(files.scenario);
const [west, east] = scenario.realms;
delete east.moraleOverrides;
scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
scenario.provinces[GW] = { owner: "north", fortLevel: 1, capital: true };
scenario.provinces[HC] = { owner: "south", fortLevel: 0, capital: true };
scenario.startingWars = [];
scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [] };
const world = buildWorld(rules, files.map, scenario);
const engine = createEngine(rules, { world });
const REALMS = ["west", "east", "north", "south"];

/** A game with only the given field armies ({id, owner, at, units}); garrisons stay. */
function setup({ armies = [], allies = [], wars = [] }) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: REALMS.map((r) => ({ id: `p_${r}`, realmId: r })) }));
  const shape = Object.values(s.armies).find((a) => a.role === "field");
  for (const a of Object.values(s.armies)) if (a.role === "field") delete s.armies[a.id];
  for (const { id, owner, at, units } of armies) s.armies[id] = { ...structuredClone(shape), id, owner, location: at, units: { ...units }, homes: {}, commanderId: null };
  if (allies.length) ally(s, ...allies);
  for (const [a, b] of wars) s.relations[pairKey(a, b)] = { status: "war", since: 0, attacker: a };
  return s;
}
const send = (s, realm, type, payload = {}) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, `${a[0]} ${a[1]}: ${r.code} ${r.reason}`); return r.state; };
const later = (s, h) => engine.advanceTo(s, s.time + hours(h));
const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ""} ${a} ≠ ${b}`);
const army = (id, owner, at, units) => ({ id, owner, at, units });
/** March an army next door until it has arrived or fights. */
function march(s, id, dest) {
  s = ok(s, s.armies[id].owner, "Move", { armyId: id, provinceId: dest });
  for (let h = 0; h < 300 && s.armies[id]?.move; h++) s = later(s, 1);
  return s;
}
const lines = (s) => Object.values(s.battles).map((b) => [b.sides.a.realm, b.sides.a.armies, b.sides.b.realm, b.sides.b.armies]);

test("military access: an ally's land is open, no occupation follows; when the alliance ends guests go home", () => {
  const w1 = army("w1", "west", WM, { men_at_arms: 2 });
  assert.equal(send(setup({ armies: [w1] }), "west", "Move", { armyId: "w1", provinceId: GW }).code, "CannotEnter");
  let s = setup({ armies: [w1], allies: ["west", "north"] });
  assert.ok(canEnter(s, "west", GW) && canEnter(s, "north", WM) && !canEnter(s, "west", IH));
  s = later(march(s, "w1", GW), 5);
  assert.deepEqual([s.armies.w1.location, s.armies.w1.move, s.provinces[GW].occupation, Object.keys(s.battles)], [GW, null, null, []]);
  s = later(ok(s, "north", "LeaveAlliance"), 24);
  assert.equal(canEnter(s, "west", GW), false);
  assert.deepEqual(of(s, "ArmySentHome").map((e) => [e.armyId, e.dest]), [["w1", WM]]);
});

test("shared vision: each ally sees what the other sees, but not his orders, stocks or plans at home", () => {
  const base = { armies: [army("n1", "north", GW, { men_at_arms: 2 }), army("s1", "south", HC, { knights: 1 }), army("n2", "north", HC, { men_at_arms: 1 })] };
  const alone = visibleState(rules, world, setup(base), "p_west");
  const s = setup({ ...base, allies: ["west", "north"] });
  s.armies.n1.standing = { type: "RetreatIfStronger", provinceId: GW };
  const v = visibleState(rules, world, s, "p_west");
  assert.notEqual(alone.sight[HC], "full");
  assert.deepEqual([v.sight[HC], v.sight[GW], v.sight[WM]], ["full", "full", "own"]);
  assert.deepEqual(v.armies.s1.units, { knights: 1 }, "seen through the ally's army");
  assert.deepEqual([v.armies.n1.units, v.armies.n1.standing], [{ men_at_arms: 2 }, null]);
  assert.deepEqual([v.realms.north.resources, v.provinces[GW].recruitment], [null, null]);
  const m = ok(s, "north", "Move", { armyId: "n1", provinceId: WM });
  assert.deepEqual([visibleState(rules, world, m, "p_west").armies.n1.move.dest, visibleState(rules, world, m, "p_west").armies.n1.move.scheduleId], [WM, null]);
  assert.notEqual(visibleState(rules, world, s, "p_south").sight[WM], "full", "nobody else gains");
});

test("shared supply: the host's armies eat first, guests share the rest by need and never eat it bare", () => {
  const spears = (n) => ({ men_at_arms: n });
  const at = (list) => setup({ armies: list, allies: ["west", "north", "south"] });
  const sup = (s, r) => provinceSupply(rules, world, s, GW, r);
  const full = sup(at([]), "north").limit;
  near(sup(at([]), "west").limit, full, "the whole limit for a guest in empty land");
  near(sup(at([army("n1", "north", GW, spears(2))]), "west").limit, full - 2);
  const both = at([army("n1", "north", GW, spears(2)), army("w1", "west", GW, spears(6)), army("s1", "south", GW, spears(3))]);
  near(sup(both, "north").limit, full, "the host doesn't notice");
  near(sup(both, "west").limit, (full - 2) * (6 / 9));
  near(sup(both, "south").limit, (full - 2) * (3 / 9));
  const crowded = at([army("n1", "north", GW, spears(20)), army("w1", "west", GW, spears(1))]);
  assert.equal(sup(crowded, "west").limit, 0, "nothing left");
  near(armyLosses(rules, world, both, both.armies.w1, GW, "spring").limit, sup(both, "west").limit);
  // The tick takes the same: the guests lose, and the land isn't eaten bare.
  const t = later(both, 1);
  assert.ok(t.armies.w1.units.men_at_arms < 6 && t.armies.s1.units.men_at_arms < 3);
  assert.equal(t.armies.n1.units.men_at_arms, 2);
  assert.deepEqual(later(both, 24).provinces[GW].foraged, {});
});

test("weather costs a guest half", () => {
  const list = [army("w1", "west", HC, { men_at_arms: 1 })];
  const loss = (extra) => { const s = setup({ armies: list, ...extra }); const l = armyLosses(rules, world, s, s.armies.w1, HC, "winter"); return l.byUnit.men_at_arms - l.overPct; };
  assert.ok(loss({ wars: [["west", "south"]] }) > 0);
  near(loss({ allies: ["west", "south"] }), loss({ wars: [["west", "south"]] }) / 2);
});

const HOST = army("n1", "north", GW, { men_at_arms: 4 });
const FOE = army("e1", "east", FM, { men_at_arms: 6 });
/** Fenmoor without its own troops, so that armies can pass. */
const calm = (s) => { for (const a of Object.values(s.armies)) if (a.location === FM && a.role === "garrison") delete s.armies[a.id]; return s; };

test("joint battle: an ally at the place who is at war with the attacker fights along, and arrives as reinforcement", () => {
  const armies = [HOST, army("w1", "west", GW, { men_at_arms: 3 }), army("w2", "west", WM, { men_at_arms: 1 }), FOE];
  const s0 = calm(setup({ armies, allies: ["west", "north"], wars: [["east", "north"], ["east", "west"]] }));
  const f = forecastBattle(rules, world, s0, "e1", { province: GW });
  let s = march(s0, "e1", GW);
  const [b] = Object.values(s.battles);
  assert.equal(b.sides.b.realm, "north", "the host leads his side");
  assert.ok(b.sides.b.armies.includes("w1") && b.sides.b.armies.includes("n1"));
  assert.deepEqual([...f.defender.armies].sort(), [...b.sides.b.armies].sort(), "the forecast counts the same armies");
  assert.deepEqual(f.defender.realms, ["north", "west"]);
  const started = of(s, "BattleStarted").at(-1);
  assert.deepEqual([started.defender.allies, started.attacker.allies], [["west"], undefined]);
  assert.ok(engine.visibleState(s, "p_west").events.some((e) => e.type === "BattleStarted"));
  // Another army of the ally's comes to help.
  s = ok(structuredClone(s), "west", "Move", { armyId: "w2", provinceId: GW });
  const m = structuredClone(s);
  const leg = m.armies.w2.move.leg;
  const due = m.scheduled.find((x) => x.id === m.armies.w2.move.scheduleId);
  due.at = leg.endAt = m.time + 1;
  m.scheduled.sort((x, y) => x.at - y.at);
  const joined = engine.advanceTo(m, m.time + 2);
  assert.deepEqual(of(joined, "BattleJoined").map((e) => [e.armyId, e.realm, e.side]), [["w2", "west", "defender"]]);
  const end = later(joined, 60);
  const done = of(end, "BattleResolved").find((x) => x.battleId === b.id);
  assert.equal(done.winnerRealm, "north");
  assert.deepEqual(done.defender.allies, ["west"]);
  assert.ok(end.armies.w1.units.men_at_arms < 3 && end.armies.n1.units.men_at_arms < 4, "losses are shared");
});

test("joint battle: an ally who isn't at war with everyone on the other side stays out", () => {
  const armies = [HOST, army("w1", "west", GW, { men_at_arms: 3 }), FOE];
  const s = march(calm(setup({ armies, allies: ["west", "north"], wars: [["east", "north"]] })), "e1", GW);
  assert.ok(!lines(s)[0][3].includes("w1") && !lines(s)[0][1].includes("w1"));
  // Once he answers the call to arms he joins the battle under way.
  const w = ok(s, "west", "DeclareWar", { realmId: "east" });
  assert.ok(lines(w)[0][3].includes("w1"));
  assert.equal(of(w, "BattleJoined").at(-1).side, "defender");
});

test("joint attack: allies halted side by side attack together", () => {
  const armies = [army("w1", "west", FM, { men_at_arms: 3 }), army("n1", "north", FM, { men_at_arms: 3 }), army("e1", "east", IH, { men_at_arms: 4 })];
  const s = march(calm(setup({ armies, allies: ["west", "north"], wars: [["west", "east"], ["north", "east"]] })), "e1", FM);
  assert.deepEqual(lines(s), [["east", ["e1"], "north", ["n1", "w1"]]], "Fenmoor fell to north meanwhile, so it leads");
  const p = later(ok(ok(s, "west", "ProposePeace", { realmId: "east" }), "east", "AcceptPeace", { proposalId: Object.keys(ok(s, "west", "ProposePeace", { realmId: "east" }).proposals)[0] }), 0);
  assert.equal(of(p, "BattleCalledOff").length, 1, "a separate peace stops the joint battle");
  assert.deepEqual(lines(p).map((l) => l.filter(Array.isArray).flat().sort()), [["e1", "n1"]], "the one still at war fights on alone");
});

/** West marches to relieve Greenwood; east's siege there is an hour old and west three hours away. */
function relief(foe, own, wars) {
  let s = calm(setup({ armies: [{ ...foe, at: IH }, own], allies: ["west", "north"], wars }));
  s = ok(s, "west", "Move", { armyId: "w1", provinceId: GW });
  s = structuredClone(engine.advanceTo(s, s.armies.w1.move.leg.endAt - hours(4)));
  s.armies.e1.location = GW;
  return later(s, 1);
}

test("relief: an ally's army and the garrison attack the besiegers together; an ally at peace neither helps nor shields", () => {
  const garrison = (s) => Object.values(s.armies).find((a) => a.location === GW && a.role === "garrison").id;
  const make = (wars) => relief(army("e1", "east", IH, { men_at_arms: 3 }), army("w1", "west", WM, { men_at_arms: 5 }), wars);
  const s0 = make([["east", "north"], ["east", "west"]]);
  assert.equal(occupationStatus(rules, world, s0, GW).phase, "blockade");
  const g = garrison(s0);
  const f = forecastBattle(rules, world, s0, "w1", { province: GW });
  assert.deepEqual([f.kind, f.attacker.armies, f.defender.realm], ["battle", ["w1", g], "east"], "the forecast counts on the garrison");
  const s = later(s0, 3.1);
  assert.deepEqual(lines(s), [["west", ["w1", g], "east", ["e1"]]]);
  const end = later(s, 60);
  assert.equal(end.provinces[GW].occupation, null);
  assert.ok(of(end, "OccupationEnded").length);
  const neutral = later(make([["east", "north"]]), 8);
  assert.deepEqual(lines(neutral), []);
  assert.equal(neutral.armies.w1.location, GW);
  assert.equal(neutral.provinces[GW].occupation?.realm, "east", "the siege goes on");
});

test("relief: an ally's army calls off an assault", () => {
  let s = relief(army("e1", "east", IH, { men_at_arms: 8 }), army("w1", "west", WM, { men_at_arms: 2 }), [["east", "north"], ["east", "west"]]);
  s = engine.advanceTo(s, s.armies.w1.move.leg.endAt - 1);
  s = ok(s, "east", "Assault", { armyId: "e1" });
  assert.ok(Object.values(s.battles)[0].assault);
  assert.equal(forecastBattle(rules, world, s, "w1", { province: GW }).attacker.armies.length, 2, "forecast: a new battle beside the garrison");
  s = engine.advanceTo(s, s.time + 2);
  assert.equal(of(s, "AssaultCalledOff").length, 1);
  const [b] = Object.values(s.battles);
  assert.deepEqual([b.assault, b.sides.a.realm, b.sides.a.armies.length, b.sides.b.realm], [null, "west", 2, "east"]);
});

test("a guest whose alliance ends in mid-battle goes home after it", () => {
  const armies = [HOST, army("w1", "west", GW, { men_at_arms: 6 }), { ...FOE, units: { men_at_arms: 12 } }];
  const s0 = calm(setup({ armies, allies: ["west", "north"], wars: [["east", "north"], ["east", "west"]] }));
  let s = structuredClone(march(s0, "e1", GW));
  assert.equal(lines(s).length, 1);
  delete s.alliances.alliance_test;
  const end = later(s, 80);
  assert.equal(Object.keys(end.battles).length, 0);
  assert.ok(!end.armies.w1 || end.armies.w1.move || end.armies.w1.location === WM, "not left standing in closed land");
});

test("one jump gives the same as many small steps with allies fighting and eating together", () => {
  const armies = [HOST, army("w1", "west", WM, { men_at_arms: 6 }), FOE];
  let s = calm(setup({ armies, allies: ["west", "north"], wars: [["east", "north"], ["east", "west"]] }));
  s = ok(ok(s, "west", "Move", { armyId: "w1", provinceId: GW }), "east", "Move", { armyId: "e1", provinceId: GW });
  let steps = s;
  for (let h = 1; h <= 220; h++) steps = engine.advanceTo(steps, hours(h));
  assert.deepEqual(steps, engine.advanceTo(s, hours(220)));
  assert.ok(of(steps, "BattleResolved").length);
});
