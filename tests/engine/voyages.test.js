// Sea transport and landings (D-198 to D-203).
import test from "node:test";
import assert from "node:assert/strict";
import { armyAnywhere, armyLinkHours, landingHours, ashorePct, createBattle, createEngine, raidLootFactor, forecastBattle, planCrossing, planMove, realmUpkeep, visibleState, fightRound } from "../../engine/index.js";
import { order, rules } from "../helpers.js";
import { changeHands } from "../../engine/capture.js";
import { destroyArmy } from "../../engine/orders/battles.js";
import { inconsistencies } from "../consistent.js";
import { GW, HC, IH, W, WM, engine, fleet, later, no, of, ok, setup, world } from "../fixtures/seaWorld.js";

const T = rules.sea.transport;
let n = 0;
function army(s, owner, at, units = { men_at_arms: 6 }) {
  const id = `army_t${++n}`;
  s.armies[id] = { id, owner, location: at, units: { ...units }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
}
const embark = (s, realm, armyId, provinceId) => ok(s, realm, "Embark", { armyId, provinceId });
const until = (s, done, max = 400) => { for (let i = 0; i < max && !done(s); i++) s = later(s, 1); assert.ok(done(s), "never happened"); return s; };
/** The same world with every town 5 km from its port: there the landing takes its least time. */
const nearShore = (w) => ({ ...w, provinces: Object.fromEntries(Object.entries(w.provinces).map(([id, p]) => [id, p.coast ? { ...p, coast: Object.fromEntries(Object.keys(p.coast).map((z) => [z, 5])) } : p])) });
const landed = (id) => (s) => Boolean(s.armies[id]) && !s.embarks[id];

test("an army boards in a Port, pays when it sails, and lands on a hostile shore", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  const plan = planCrossing(rules, world, s, s.armies[id], GW);
  assert.equal(plan.port, WM);
  assert.equal(plan.shore, true);
  assert.equal(plan.cost, 6 * T.goldPerCompany);
  s = embark(s, "west", id, GW);
  assert.ok(s.armies[id], "it stands in the Port while it boards");
  const before = s.realms.west.resources.gold;
  s = later(s, T.boardHours + 0.5);
  assert.equal(s.armies[id], undefined);
  assert.equal(s.voyages[id].owner, "west");
  assert.equal(of(s, "ArmyEmbarked")[0].cost, plan.cost);
  assert.ok(s.realms.west.resources.gold < before + 100);
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, GW);
  assert.equal(of(s, "ArmyLanded")[0].shore, true);
  assert.ok(Math.abs(s.time - plan.arriveAt) <= 3_600_001, "it lands when the plan said");
});

test("it marches to the Port first, and Halt or a march calls the crossing off", () => {
  let s = setup({ wars: [["west", "north"]] });
  s.provinces[HC].owner = "west";
  const id = army(s, "west", HC);
  s = embark(s, "west", id, GW);
  assert.equal(s.armies[id].move.dest, WM);
  assert.equal(s.embarks[id].port, WM);
  const halted = ok(s, "west", "Halt", { armyId: id });
  assert.deepEqual(halted.embarks, {});
  s = until(s, (x) => Boolean(x.voyages[id]));
  no(s, "AtSea", "west", "Move", { armyId: id, provinceId: WM });
  no(s, "AtSea", "west", "Embark", { armyId: id, provinceId: WM });
});

test("an army that is gone leaves no crossing behind: destroyed on its way, or merged while it boards", () => {
  let s = setup({ wars: [["west", "north"]] });
  s.provinces[HC].owner = "west";
  const lost = army(s, "west", HC);
  s = embark(s, "west", lost, GW);
  destroyArmy(s, { emit() {}, cancel() {} }, s.armies[lost], "attrition");
  assert.deepEqual(s.embarks, {});
  const [a, b] = [army(s, "west", WM), army(s, "west", WM)];
  s = ok(embark(s, "west", a, GW), "west", "Merge", { armyId: a, intoArmyId: b });
  assert.deepEqual(s.embarks, {});
  assert.deepEqual(inconsistencies(s), []);
});

test("refusals: no coast, land at peace, someone else's army, no Port, no gold", () => {
  const s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  no(s, "NoCoast", "west", "Embark", { armyId: id, provinceId: HC });
  no(s, "CannotEnter", "west", "Embark", { armyId: id, provinceId: IH });
  no(s, "NotOwner", "east", "Embark", { armyId: id, provinceId: GW });
  no(s, "AlreadyThere", "west", "Embark", { armyId: id, provinceId: WM });
  s.realms.west.resources.gold = 10;
  no(s, "NotEnoughResources", "west", "Embark", { armyId: id, provinceId: GW });
  s.realms.west.resources.gold = 1000;
  s.provinces[WM].buildings = {};
  no(s, "NoPort", "west", "Embark", { armyId: id, provinceId: GW });
});

test("without gold when it is time to sail, it stays", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  s = embark(s, "west", id, GW);
  s.realms.west.resources.gold = 0;
  s = later(s, T.boardHours + 0.1);
  if (!of(s, "ArmyEmbarkFailed").length) assert.fail("no refusal");
  assert.ok(s.armies[id]);
});

test("a hostile guard sinks part of it and turns it back; raiders leave it alone", () => {
  for (const [task, caught] of [["guard", true], ["raid", false]]) {
    let s = setup({ wars: [["west", "north"]] });
    const id = army(s, "west", WM, { men_at_arms: 10 });
    fleet(s, "north", W, { cog: 2 }, task);
    s = embark(s, "west", id, GW);
    s = until(s, (x) => landed(id)(x) && x.time > T.boardHours * 3_600_000 && of(x, "ArmyEmbarked").length > 0);
    assert.equal(s.armies[id].location, caught ? WM : GW);
    if (!caught) continue;
    const e = of(s, "ArmyIntercepted")[0];
    assert.equal(e.by, "north");
    assert.equal(e.sharePct, Math.round(2 * T.lossPerShip * 100));
    assert.ok(s.armies[id].units.men_at_arms < 10 * (1 - 2 * T.lossPerShip) + 0.5);
    assert.equal(of(s, "ArmyIntercepted").length, 1, "one turned back is let go");
  }
});

test("an escort sails along, fights the guard, and the army goes on", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  const escort = fleet(s, "west", WM, { war_galley: 6 }, "escort");
  fleet(s, "north", W, { raider: 1 }, "guard");
  s = embark(s, "west", id, GW);
  s = until(s, (x) => Boolean(x.voyages[id]));
  assert.equal(s.fleets[escort].move.leg.to, W, "it leaves with the army");
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, GW);
  assert.equal(of(s, "SeaBattleResolved")[0].winnerRealm, "west");
  assert.equal(of(s, "ArmyIntercepted").length, 0);
});

test("a beaten escort leaves the army to the enemy", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  fleet(s, "west", WM, { raider: 1 }, "escort");
  fleet(s, "north", W, { war_galley: 6 }, "guard");
  s = embark(s, "west", id, GW);
  s = until(s, (x) => of(x, "ArmyIntercepted").length > 0);
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, WM);
});

test("an army at sea can be sent elsewhere, and lands in a friendly Port sooner than on a shore", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  s = embark(s, "west", id, GW);
  s = until(s, (x) => x.voyages[id]?.leg.to === GW);
  no(s, "AlreadyThere", "west", "RedirectVoyage", { armyId: id, provinceId: GW });
  s = ok(s, "west", "RedirectVoyage", { armyId: id, provinceId: WM });
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, WM);
  assert.equal(of(s, "ArmyLanded")[0].shore, false);
});

test("peace while it is at sea: it lands on its own coast instead", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  s = embark(s, "west", id, GW);
  s = until(s, (x) => Boolean(x.voyages[id]));
  s.relations = {};
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, WM);
  assert.equal(of(s, "VoyageDiverted").length, 1);
});

test("off an open shore an army fights at half strength for a while, whoever attacks, and the forecast says so", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM, { men_at_arms: 6 });
  const foe = army(s, "north", GW, { men_at_arms: 4 });
  const at = (landing) => forecastBattle(rules, world, s, id, { province: GW, landing });
  assert.equal(at(false).winner, at(false).mine);
  assert.notEqual(at(true).winner, at(true).mine);
  assert.equal(at(true).modifiers.find((m) => m.kind === "landing").value, T.ashoreDamage);
  assert.ok(!at(false).modifiers.some((m) => m.kind === "landing"));
  const side = (effects) => ({ units: { men_at_arms: 6 }, martial: null, effects });
  const hurt = (effects) => fightRound(rules, createBattle(rules, { attacker: side(effects), defender: side({}), terrain: "plains" }), null).rounds[0].dealt;
  assert.ok(Math.abs(hurt({ ashorePct: -0.5 }).a / hurt({}).a - 0.5) < 1e-9);
  assert.equal(hurt({ ashorePct: -0.5 }).b, hurt({}).b);
  s = embark(s, "west", id, GW);
  let calm = structuredClone(s);
  s = until(s, (x) => of(x, "BattleStarted").length > 0);
  assert.equal(Object.values(s.battles)[0].combat.sides.a.effects.ashorePct, T.ashoreDamage - 1);
  s = until(s, (x) => of(x, "BattleResolved").length > 0);
  assert.equal(of(s, "BattleResolved")[0].winnerRealm, "north");
  assert.ok(armyAnywhere(s, id), "beaten, but not lost: it flees by land or by ship");
  // Nobody there: it is attacked while it gets in order, and no longer after that.
  delete calm.armies[foe];
  calm = until(calm, landed(id));
  assert.deepEqual([calm.armies[id].ashore.provinceId, calm.armies[id].ashore.damage], [GW, T.ashoreDamage]);
  assert.equal(ashorePct(rules, calm, [calm.armies[id]], GW), T.ashoreDamage - 1);
  assert.equal(ashorePct(rules, calm, [calm.armies[id]], WM), 0, "only on that shore");
  assert.equal(visibleState(rules, world, calm, "p_north").armies[id].ashore.provinceId, GW, "the enemy sees it");
  const other = army(calm, "west", GW, calm.armies[id].units);
  assert.ok(Math.abs(ashorePct(rules, calm, [calm.armies[id], calm.armies[other]], GW) - (T.ashoreDamage - 1) / 2) < 1e-9, "by strength");
  const merged = ok(calm, "west", "Merge", { armyId: id, intoArmyId: other });
  assert.deepEqual(merged.armies[other].ashore, calm.armies[id].ashore, "merging doesn't end it");
  const half = ok(calm, "west", "Split", { armyId: id, units: { men_at_arms: 3 } });
  assert.deepEqual(half.armies[of(half, "ArmySplit")[0].newArmyId].ashore, calm.armies[id].ashore);
  assert.equal(later(calm, T.ashoreHours + 1).armies[id].ashore, undefined);
});

test("seafarers pay less, land faster and in better order, board without a Port, and take more from coasts", () => {
  const S = T.seafarers;
  const w = { ...world, realms: { ...world.realms, west: { ...world.realms.west, culture: S.cultures[0] } } };
  const norse = createEngine(rules, { world: w });
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  const [plan, usual] = [w, world].map((x) => planCrossing(rules, nearShore(x), s, s.armies[id], GW));
  assert.equal(plan.cost, usual.cost * S.priceFactor);
  assert.ok(Math.abs((usual.arriveAt - plan.arriveAt) / 3_600_000 - T.shoreHours * (1 - S.shoreFactor)) < 0.01);
  assert.equal(forecastBattle(rules, w, { ...s, armies: { ...s.armies, foe: { ...s.armies[id], id: "foe", owner: "north", location: GW } } }, id, { province: GW, landing: true }).modifiers.find((m) => m.kind === "landing").value, S.ashoreDamage);
  s.armies[id].location = GW;
  assert.equal(planCrossing(rules, w, s, s.armies[id], WM).port, GW, "from the beach where it stands");
  const r = norse.applyOrder(s, order("p_west", "Embark", { armyId: id, provinceId: WM }), s.time);
  assert.ok(r.ok, r.reason);
  const sea = norse.advanceTo(r.state, r.state.time + (T.boardHours + 0.5) * 3_600_000);
  assert.ok(sea.voyages[id], "it sails home without a Port");
  assert.equal(raidLootFactor(rules, w, "west", GW), S.lootFactor);
  assert.equal(raidLootFactor(rules, w, "west", HC), 1, "no coast");
  assert.equal(raidLootFactor(rules, world, "west", GW), 1);
});

test("a raiding stance outlasts the crossing", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  s = ok(s, "west", "Pillage", { armyId: id });
  s = until(embark(s, "west", id, GW), landed(id));
  s = until(s, (x) => Boolean(x.provinces[GW].raid));
  assert.equal(s.provinces[GW].raid.realm, "west");
});

test("beaten on a coast without a way home by land, it flees by ship", () => {
  let s = setup({ wars: [["west", "east"]] });
  const id = army(s, "west", WM, { men_at_arms: 4 });
  for (const pid of world.provinceIds) if (![WM, IH].includes(pid)) s.provinces[pid].owner = "south"; // at peace: no way through
  assert.equal(planMove(rules, world, s, { ...s.armies[id], location: IH }, s.time, { province: WM }), null);
  army(s, "east", IH, { knights: 10 });
  s = embark(s, "west", id, IH);
  s = until(s, (x) => of(x, "ArmyTakenOff").length > 0);
  assert.equal(s.voyages[id].retreat, true);
  s = until(s, landed(id));
  assert.equal(s.armies[id].location, WM);
});

test("at sea it still costs upkeep, and its commander can't leave it", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  const lord = Object.values(s.characters).find((c) => c.realmId === "west");
  s.armies[id].commanderId = lord.id;
  lord.armyId = id;
  const before = realmUpkeep(rules, world, s).west.armies;
  s = embark(s, "west", id, GW);
  s = until(s, (x) => Boolean(x.voyages[id]));
  assert.deepEqual(realmUpkeep(rules, world, s).west.armies, before);
  no(s, "AtSea", "west", "AssignCommander", { characterId: lord.id });
});

test("others see its ships in seas they watch, but not where they go", () => {
  let s = setup({ wars: [["west", "north"]], allies: ["west", "south"] });
  const id = army(s, "west", WM);
  s = embark(s, "west", id, GW);
  assert.equal(visibleState(rules, world, s, "p_north").embarks[id], undefined);
  s = until(s, (x) => x.voyages[id]?.leg?.from === W);
  assert.equal(visibleState(rules, world, s, "p_north").voyages[id], undefined, "far from their shore (D-336)");
  fleet(s, "north", W, { cog: 1 }, "raid"); // raiders leave armies alone, but see them
  const theirs = visibleState(rules, world, s, "p_north").voyages[id];
  assert.equal(theirs.dest, null);
  assert.equal(theirs.army.units, null);
  assert.ok(theirs.army.size);
  assert.equal(visibleState(rules, world, s, "p_east").voyages[id], undefined, "out of sight");
  assert.equal(visibleState(rules, world, s, "p_south").voyages[id].dest, GW);
});

test("one long step gives the same as many small ones", () => {
  let s = setup({ wars: [["west", "north"]] });
  const id = army(s, "west", WM);
  fleet(s, "west", WM, { war_galley: 3 }, "escort");
  fleet(s, "north", W, { cog: 2 }, "guard");
  s = embark(s, "west", id, GW);
  let small = s;
  for (let i = 0; i < 300; i++) small = later(small, 0.5);
  assert.deepEqual(later(s, 150), small);
});

test("a province that falls while its relief is landing is an open shore for it from then on (D-292)", () => {
  const start = () => { let s = setup({ wars: [["west", "north"]] }); s.provinces[GW].owner = "west"; s.provinces[GW].buildings.port = 1; const id = army(s, "west", WM); return [embark(s, "west", id, GW), id]; };
  const hour = 3_600_000;
  const legTo = (id) => (x) => x.voyages[id]?.leg?.to === GW;
  // The province falls when `left` hours of the way remain; the relief needs `then` hours from there on.
  const fall = (left) => {
    let [s, id] = start();
    s = until(s, legTo(id));
    const end = s.voyages[id].leg.arriveAt;
    s = engine.advanceTo(s, Math.round(end - left * hour));
    const cancelled = [], planned = [];
    changeHands(s, { rules, world, emit() {}, cancel: (x) => cancelled.push(x), schedule: (at) => { planned.push(at); return "again"; } }, s.provinces[GW], "north");
    const v = s.voyages[id];
    assert.deepEqual([cancelled.length, planned, v.scheduleId], [1, [v.leg.arriveAt], "again"]);
    return (v.leg.arriveAt - s.time) / hour;
  };
  const [s, id] = start();
  const walk = (x) => landingHours(rules, world, x, s.armies[id], GW, W), taken = structuredClone(s);
  taken.provinces[GW].owner = "north";
  const own = walk(s), hostile = walk(taken);
  assert.ok(hostile > own + 1, "slower through land that is hostile now");
  assert.ok(Math.abs(fall(own + 1) - (hostile + 1)) < 0.01, "still at sea: the whole way through hostile land");
  assert.ok(Math.abs(fall(own / 2) - hostile / 2) < 0.01, "half way to the city: half of it is left");
});

test("after landing an army walks up to the city at its own speed, never quicker than a landing takes (D-297)", () => {
  let s = setup({ wars: [["west", "north"]] });
  const men = { owner: "west", units: { men_at_arms: 6 } }, riders = { owner: "west", units: { knights: 2 } }, engines = { owner: "west", units: { men_at_arms: 2, trebuchet: 1 } };
  const land = (a, pid, w = world, state = s) => landingHours(rules, w, state, a, pid, W);
  assert.ok(Math.abs(land(men, WM) - armyLinkHours(rules, world, s, men, W, WM, "summer") / 2) < 1e-9, "half of a coast road is land");
  assert.ok(land(riders, WM) < land(men, WM) && land(men, WM) < land(engines, WM));
  assert.equal(land(men, WM, nearShore(world)), T.portHours);
  assert.equal(land(men, GW, nearShore(world)), T.shoreHours);
  const open = structuredClone(s);
  open.provinces[WM].buildings = {};
  for (const w of [world, nearShore(world)]) for (const a of [men, riders, engines]) assert.ok(land(a, WM, w, open) >= land(a, WM, w), "an open shore is never quicker");
  // The match keeps to it: from the last sea to the city.
  s.provinces[GW].owner = "west";
  const id = army(s, "west", WM), plan = planCrossing(rules, world, s, s.armies[id], GW);
  assert.ok(Math.abs((plan.arriveAt - plan.landAt) / 3_600_000 - land(men, GW)) < 0.01);
  s = until(embark(s, "west", id, GW), landed(id));
  assert.ok(Math.abs(s.time - plan.arriveAt) <= 3_600_001);
});
