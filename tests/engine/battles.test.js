// Battles (M5, GDD §10, D-096) on the tiny test map: contact when armies meet, rounds of the M2
// combat engine with seeded randomness, losses on the armies, retreat, reinforcements, minors'
// garrisons, orders refused while fighting, determinism and catch-up.
// West owns Westmarch and Greenwood, east owns Ironhold and Highcrag, Fenmoor is a minor with a
// fort (level 2). The scenario starts west and east at war.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createEngine, buildWorld, findRoute, seed, createBattle, fightRound, battleOf, hostile, fighters, hours, days,
  pairKey,
} from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order } from "../helpers.js";

const H = hours(1);
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const PLAYERS = [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }];
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const eventsOf = (s, type) => s.events.filter((e) => e.type === type);

/**
 * West army_1 in Westmarch, east army_2 standing in Greenwood (moved there for the test). The
 * realms' free garrisons (army_4..6, D-097) are taken out: garrison tests are in roads.test.js.
 */
function setup() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = GW;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id];
  return s;
}
function ok(state, player, type, payload, time = state.time, eng = engine) {
  const r = eng.applyOrder(state, order(player, type, payload), time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function rejected(state, player, type, payload) {
  const r = engine.applyOrder(state, order(player, type, payload), state.time);
  assert.equal(r.ok, false, `${type} ${JSON.stringify(payload)} should be rejected`);
  return r.code;
}
/** Advance until an event of `type` has been logged (in hour steps, at most `limit`). */
function until(state, type, limit = days(20), eng = engine) {
  let s = state;
  const n = eventsOf(s, type).length;
  while (eventsOf(s, type).length === n) {
    assert.ok(s.time < limit, `no ${type} before ${limit}`);
    s = eng.advanceTo(s, s.time + H);
  }
  return s;
}
/** March army_1 into Greenwood and stop at the moment the battle starts. */
function battleInGreenwood() {
  let s = ok(setup(), "p_west", "Move", { armyId: "army_1", provinceId: GW });
  const arrive = s.armies.army_1.move.leg.endAt;
  s = engine.advanceTo(s, arrive);
  return s;
}

test("hostile: realms at war, or a realm and a minor; never two minors or realms at peace", () => {
  const s = setup();
  assert.equal(hostile(s, "west", "east"), true);
  assert.equal(hostile(s, "west", "minor_fenmoor"), true);
  assert.equal(hostile(s, "minor_fenmoor", "minor_other"), false);
  assert.equal(hostile(s, "west", "west"), false);
  delete s.relations[pairKey("west", "east")];
  assert.equal(hostile(s, "west", "east"), false);
});

test("an army arriving where an enemy army stands starts a battle; the newcomer attacks", () => {
  const s = battleInGreenwood();
  const started = eventsOf(s, "BattleStarted");
  assert.equal(started.length, 1);
  assert.equal(started[0].time, s.time);
  assert.deepEqual(started[0].payload, {
    battleId: "battle_1", provinceId: GW, road: null,
    attacker: { realm: "west", armies: ["army_1"] }, defender: { realm: "east", armies: ["army_2"] },
  });
  const b = s.battles.battle_1;
  assert.deepEqual(b.combat.sides.a.units, s.armies.army_1.units);
  assert.deepEqual(b.combat.sides.b.units, s.armies.army_2.units);
  assert.equal(b.combat.terrain, "forest");
  assert.equal(b.combat.fortLevel, 0, "a field battle: the fort's garrison stays behind the walls");
  assert.equal(b.combat.sides.a.martial, null, "no commander");
  assert.equal(s.armies.army_1.move, null, "the attacker stops in the province");
  assert.equal(battleOf(s, "army_1").id, "battle_1");
  assert.equal(battleOf(s, "army_2").id, "battle_1");
});

test("every round is one fightRound of the M2 engine with seed(gameSeed, battleId/round_n)", () => {
  let s = battleInGreenwood();
  const start = s.time;
  const b0 = s.battles.battle_1;
  // Replay the same battle straight through the combat engine.
  let replay = createBattle(rules, {
    attacker: { units: { ...s.armies.army_1.units }, martial: null },
    defender: { units: { ...s.armies.army_2.units }, martial: null },
    terrain: "forest", river: false, fortLevel: 0,
  });
  assert.deepEqual(replay, b0.combat);
  while (!replay.over) replay = fightRound(rules, replay, seed(7, `battle_1/round_${replay.round + 1}`));

  s = engine.advanceTo(s, start + H - 1);
  assert.equal(s.battles.battle_1.combat.round, 0, "the first round is fought one game hour after contact");
  s = until(s, "BattleResolved");
  const ev = eventsOf(s, "BattleResolved")[0];
  assert.equal(ev.time, start + replay.round * H, "one round per game hour");
  assert.deepEqual(ev.payload.rounds, replay.rounds);
  assert.deepEqual(ev.payload.end, { a: replay.sides.a.units, b: replay.sides.b.units });
  assert.equal(ev.payload.winner, replay.winner);
  assert.equal(ev.payload.battleId, "battle_1");
  assert.equal(ev.payload.provinceId, GW);
  assert.equal(ev.payload.timedOut, false);
  assert.equal(ev.payload.winnerRealm, replay.winner === "a" ? "west" : replay.winner === "b" ? "east" : null);
  assert.equal(s.battles.battle_1, undefined, "the battle is over");
  // Exact result for this seed (fixed seeds, exact results: CLAUDE.md).
  assert.equal(replay.winner, "a");
  assert.equal(replay.round, 4);
});

test("losses land on the armies (fractional companies) and the loser retreats to its nearest province", () => {
  let s = until(battleInGreenwood(), "BattleResolved");
  const ev = eventsOf(s, "BattleResolved")[0].payload;
  const west = s.armies.army_1;
  for (const [u, n] of Object.entries(ev.end.a)) {
    if (n >= rules.combat.companyGoneBelow) assert.ok(near(west.units[u], n), `${u}: ${west.units[u]} vs ${n}`);
    else assert.equal(west.units[u], undefined, `${u} is spent`);
  }
  assert.equal(west.location, GW, "the winner holds the field");
  assert.equal(west.move, null);
  const east = s.armies.army_2;
  assert.equal(east.location, GW, "the loser is on its way out");
  assert.equal(east.move.retreat, true);
  assert.equal(east.move.dest, IH, "Ironhold is east's nearest province from Greenwood");
  const r = eventsOf(s, "ArmyRetreated")[0].payload;
  assert.deepEqual(r, { realm: "east", armyId: "army_2", from: GW, dest: IH, route: r.route, etaAt: r.etaAt, road: null });
  const plan = findRoute(rules, world, { ...s, armies: { ...s.armies, army_2: { ...east, move: null } } }, east, [{ province: GW, at: s.time }], IH);
  assert.deepEqual(r.route, plan.path);
  s = engine.advanceTo(s, east.move.leg.endAt);
  assert.equal(s.armies.army_2.location, plan.path[1]);
});

test("both sides learn from a battle, the winner more, and veterans fight the next one better (D-302)", () => {
  const s = until(battleInGreenwood(), "BattleResolved");
  const { winner } = eventsOf(s, "BattleResolved")[0].payload;
  const xp = (id) => Object.values(s.armies[id]?.men ?? {}).flat().map((c) => c.xp);
  const [won, lost] = winner === "a" ? ["army_1", "army_2"] : ["army_2", "army_1"];
  assert.ok(xp(won).length > 0 && xp(won).every((x) => x > 0 && x <= rules.combat.experience.won));
  assert.ok(xp(lost).length > 0 && xp(lost).every((x) => x > 0 && x <= rules.combat.experience.fought));
  const next = battleInGreenwood();
  assert.equal(next.battles[Object.keys(next.battles)[0]].combat.sides.a.veterans, undefined);
  const skilled = setup();
  skilled.armies.army_1.men = Object.fromEntries(Object.keys(skilled.armies.army_1.units).map((u) => [u, [{ id: "c1", hp: 1, xp: 99 }]]));
  const moved = ok(skilled, "p_west", "Move", { armyId: "army_1", provinceId: GW });
  const b = Object.values(engine.advanceTo(moved, moved.armies.army_1.move.leg.endAt).battles)[0];
  assert.ok(Object.values(b.combat.sides.a.veterans).every((r) => r > 0 && r <= 3));
});

test("a march through a province with enemy troops stops there and fights", () => {
  let s = setup();
  s.armies.army_2.location = IH;
  s.provinces[FM].fortLevel = 2;
  // West marches to Highcrag; every route passes Ironhold, where east's army stands.
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: HC });
  s = until(s, "BattleStarted");
  assert.equal(s.armies.army_1.location, IH);
  assert.equal(s.armies.army_1.move, null);
  const stopped = eventsOf(s, "ArmyStopped").at(-1).payload;
  assert.deepEqual(stopped, { realm: "west", armyId: "army_1", provinceId: IH, dest: HC, reason: "battle" });
});

test("armies at peace, and a garrison behind walls, don't fight; a garrison without a fort does", () => {
  // At peace: west and east armies share minor Fenmoor, whose garrison stays inside its fort.
  let s = setup();
  delete s.relations[pairKey("west", "east")];
  s.armies.army_2.location = HC; // at home
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: FM });
  s = structuredClone(engine.advanceTo(s, s.armies.army_1.move.leg.endAt - 1));
  s.armies.army_2.location = FM; // just now: it holds nothing yet
  s = engine.advanceTo(s, s.armies.army_1.move.leg.endAt);
  assert.equal(s.armies.army_1.location, FM);
  assert.equal(eventsOf(s, "BattleStarted").length, 0);
  assert.deepEqual(fighters(s, FM).map((a) => a.id), ["army_1", "army_2"], "the garrison (army_3) is behind walls");

  // Without a fort the minor's garrison comes out and fights; beaten, it is destroyed.
  s = setup();
  s.provinces[FM].fortLevel = 0;
  s.armies.army_1.units = { men_at_arms: 6, knights: 2 };
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: FM });
  s = until(s, "BattleStarted");
  assert.deepEqual(eventsOf(s, "BattleStarted")[0].payload.defender, { realm: "minor_fenmoor", armies: ["army_3"] });
  s = until(s, "BattleResolved");
  assert.equal(eventsOf(s, "BattleResolved")[0].payload.winnerRealm, "west");
  assert.equal(s.armies.army_3, undefined);
  assert.deepEqual(eventsOf(s, "ArmyDestroyed")[0].payload, { realm: "minor_fenmoor", armyId: "army_3", provinceId: FM, reason: "routed" });
});

test("an army with no way back to its own land is destroyed", () => {
  let s = setup();
  s.armies.army_2.location = IH;
  s.provinces[HC].owner = "minor_fenmoor"; // east is down to Ironhold, where it fights
  s.armies.army_1.units = { men_at_arms: 8, knights: 2 };
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: IH });
  s = until(s, "BattleResolved");
  assert.equal(eventsOf(s, "BattleResolved")[0].payload.winnerRealm, "west");
  assert.equal(s.armies.army_2, undefined);
  assert.deepEqual(eventsOf(s, "ArmyDestroyed")[0].payload, { realm: "east", armyId: "army_2", provinceId: IH, reason: "noRetreat" });
});

test("armies of the two realms arriving later join their side as reinforcements", () => {
  let s = setup();
  s.armies.army_k = { id: "army_k", owner: "west", location: WM, units: { knights: 2 }, commanderId: null, role: "field", move: null };
  s = structuredClone(engine.advanceTo(s, days(1))); // east has taken Greenwood by now, so both marches cross enemy land
  assert.equal(s.provinces[GW].owner, "east");
  const ride = (id) => findRoute(rules, world, s, s.armies[id], [{ province: WM, at: s.time }], GW).arriveAt - s.time;
  const sendAt = Math.ceil(s.time + ride("army_1") + H + 1 - ride("army_k")); // the knights arrive in round 2
  s = ok(s, "p_west", "Move", { armyId: "army_1", provinceId: GW });
  s = ok(s, "p_west", "Move", { armyId: "army_k", provinceId: GW }, sendAt);
  s = until(s, "BattleJoined");
  const joined = eventsOf(s, "BattleJoined")[0].payload;
  assert.deepEqual(joined, { battleId: "battle_1", provinceId: GW, realm: "west", armyId: "army_k", side: "attacker", units: joined.units });
  assert.deepEqual(joined.units, s.armies.army_k.units);
  assert.ok(joined.units.knights > 1.8 && joined.units.knights < 2, "Greenwood can't feed them all (D-117)");
  const b = s.battles.battle_1;
  assert.deepEqual(b.sides.a.armies, ["army_1", "army_k"]);
  const first = eventsOf(s, "BattleStarted")[0];
  assert.ok(first);
  assert.ok(b.combat.sides.a.start.knights > joined.units.knights + 0.9, "the knights count towards the side from now on");
  assert.equal(eventsOf(s, "ArmyStopped").length, 0, "the knights were going to Greenwood anyway");
});

test("armies in battle can't move, merge or split", () => {
  let s = battleInGreenwood();
  s.armies.army_w = { id: "army_w", owner: "west", location: GW, units: { levy_spearmen: 1 }, commanderId: null, role: "field", move: null };
  assert.equal(rejected(s, "p_west", "Move", { armyId: "army_1", provinceId: WM }), "InBattle");
  assert.equal(rejected(s, "p_west", "Split", { armyId: "army_1", units: { levy_spearmen: 1 } }), "InBattle");
  assert.equal(rejected(s, "p_west", "Merge", { armyId: "army_w", intoArmyId: "army_1" }), "InBattle");
  assert.equal(rejected(s, "p_east", "Move", { armyId: "army_2", provinceId: IH }), "InBattle");
});

test("a battle that reaches maxRounds ends with the attacker falling back", () => {
  const short = { ...rules, combat: { ...rules.combat, maxRounds: 1 } };
  const eng = createEngine(short, { world });
  let s = ok(setup(), "p_west", "Move", { armyId: "army_1", provinceId: GW }, 0, eng);
  s = until(s, "BattleResolved", days(20), eng);
  const ev = eventsOf(s, "BattleResolved")[0].payload;
  assert.equal(ev.timedOut, true);
  assert.equal(ev.winnerRealm, "east");
  assert.equal(ev.rounds.length, 1);
  assert.equal(s.armies.army_1.move.retreat, true);
  assert.equal(s.armies.army_1.move.dest, WM);
  assert.equal(s.armies.army_2.move, null);
});

test("battles are deterministic and catch-up equals small steps", () => {
  const move = { orderId: "o_move", playerId: "p_west", issuedAt: 0, type: "Move", payload: { armyId: "army_1", provinceId: GW } };
  const start = () => engine.applyOrder(setup(), move, 0).state;
  const end = days(6);
  const once = engine.advanceTo(start(), end);
  assert.equal(eventsOf(once, "BattleResolved").length, 1, "the battle is part of the run");
  assert.deepEqual(engine.advanceTo(start(), end), once, "same seed and orders, same state");
  let stepped = start();
  for (let t = hours(1) / 3 + 7; t < end; t += hours(1) / 3 + 7) stepped = engine.advanceTo(stepped, Math.floor(t));
  assert.deepEqual(engine.advanceTo(stepped, end), once, "one call equals many small steps");
  const other = engine.advanceTo(engine.applyOrder({ ...setup(), gameSeed: 8 }, move, 0).state, end);
  assert.notDeepEqual(eventsOf(other, "BattleResolved")[0].payload.rounds, eventsOf(once, "BattleResolved")[0].payload.rounds, "another seed, other rolls");
});
