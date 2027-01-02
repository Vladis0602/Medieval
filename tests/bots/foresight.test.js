// Bots look ahead (D-331): enemies met on the road, on the way to a fort and behind a coast, and the match's last Winter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { days } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { inTime, lastSeason, nextRest, resting, warSeason } from "../../bots/campaign.js";
import { trapOn, turnBack } from "../../bots/caution.js";
import { general } from "../../bots/general.js";
import { levies } from "../../bots/levies.js";
import { campaigning } from "../../bots/intel.js";
import { rules, order } from "../helpers.js";
import { engine, world, setup, ok, later, WM, GW, FM, IH, HC } from "../fixtures/seaWorld.js";

const F = rules.buildings.borderForts.position;
const FEW = { men_at_arms: 2 }, MANY = { men_at_arms: 14 };
let n = 0;
const army = (s, owner, at, units) => {
  const id = `army_f${++n}`;
  s.armies[id] = { id, owner, location: at, units: { ...units }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
};
/** Everything in sight: this is about the judgement, not the scouting. */
const open = { ...engine, visibleState: (x) => x };
const think = (s, ...behaviours) => createBots(open, { behaviours }).think(s, "p_west");
const botOf = (s) => { let bot; think(s, (b) => { bot = b; return []; }); return bot; };
const legal = (s, t) => assert.equal(engine.checkOrder(s, order("p_west", t.type, t.payload)), null, t.why);
/** West holds Westmarch and Fenmoor and is at war with the north in Greenwood. */
const game = () => { const s = setup({ wars: [["west", "north"]] }); s.provinces[FM].owner = "west"; return s; };
const marching = (s, realm, id, to) => later(ok(s, realm, "Move", { armyId: id, provinceId: to }), 2);

test("an enemy who comes the other way on the road counts like one in the town ahead", () => {
  const s = game();
  const mine = army(s, "west", WM, FEW), foe = army(s, "north", GW, MANY);
  const coming = marching(s, "north", foe, WM);
  assert.equal(trapOn(botOf(coming), coming.armies[mine], [WM, GW]), GW, "before it sets out");
  assert.equal(trapOn(botOf(coming), coming.armies[mine], [WM, FM]), null, "the other road is free");
  // Both on the way: the small one turns back, and goes on past the town the big one marches to.
  const met = marching(ok(s, "west", "Move", { armyId: mine, provinceId: GW }), "north", foe, WM);
  const [turn] = turnBack(botOf(met), [met.armies[mine]]);
  assert.equal(turn.type, "Redirect");
  assert.equal(turn.payload.provinceId, FM);
  legal(met, turn);
  const weak = structuredClone(met);
  weak.armies[foe].units = { men_at_arms: 0.5 };
  assert.deepEqual(turnBack(botOf(weak), [weak.armies[mine]]), [], "a weaker one is no reason to turn");
});

test("an army on its way to a fort turns back when a stronger enemy gets there first", () => {
  const s = game();
  s.provinces[WM].borderForts[GW] = { level: 1, f: F };
  const mine = army(s, "west", FM, FEW), foe = army(s, "north", GW, MANY);
  const going = later(ok(s, "west", "Move", { armyId: mine, provinceId: WM, toward: GW, frac: F }), 2);
  assert.ok(going.armies[mine].move.point);
  assert.deepEqual(turnBack(botOf(going), [going.armies[mine]]), [], "the way is free");
  going.armies[foe].location = WM;
  const [turn] = turnBack(botOf(going), [going.armies[mine]]);
  assert.equal(turn?.payload.provinceId, FM);
  legal(going, turn);
});

test("a landing must be a match for the enemies next door too", () => {
  const s = setup({ wars: [["west", "east"]] });
  for (const pid of world.provinceIds) if (![WM, IH].includes(pid)) s.provinces[pid].owner = "south";
  s.provinces[IH].fortLevel = 0;
  s.pace = "swift";
  army(s, "west", WM, { men_at_arms: 10, crossbowmen: 4 });
  const lands = () => think(s, general).some((t) => t.type === "Embark" && t.payload.provinceId === IH);
  assert.ok(lands());
  const foe = army(s, "east", HC, MANY);
  assert.ok(!lands(), "they would be there before the ships");
  s.armies[foe].units = { men_at_arms: 1 };
  assert.ok(lands());
});

test("ships turn back when the coast is lost", () => {
  const s = setup({ wars: [["west", "north"]] });
  for (const pid of world.provinceIds) if (![WM, GW].includes(pid)) s.provinces[pid].owner = "south";
  s.provinces[GW].fortLevel = 0;
  s.pace = "swift";
  const mine = army(s, "west", WM, { men_at_arms: 10, crossbowmen: 4 });
  const sea = ok(s, "west", "Embark", { armyId: mine, provinceId: GW });
  let at = sea;
  for (let h = 0; h < 400 && !at.voyages[mine]; h++) at = later(at, 1);
  assert.ok(at.voyages[mine]);
  assert.ok(!think(at, general).some((t) => t.type === "RedirectVoyage"), "nobody there");
  army(at, "north", GW, { men_at_arms: 40 });
  const turn = think(at, general).find((t) => t.type === "RedirectVoyage");
  assert.equal(turn?.payload.provinceId, WM);
  legal(at, turn);
});

test("only the match's last Winter is no season of rest", () => {
  const s = setup({ wars: [["west", "north"]] });
  s.years = 2;
  const at = (d) => ({ ...botOf(s), world: { ...world, scenario: { ...world.scenario, startSeason: "spring" } }, state: { ...s, time: days(d) } });
  const { onlyIfInvaded } = rules.data.bots.global.levies;
  assert.ok(resting(at(22), ["winter"]), "the first Winter");
  assert.ok(!warSeason(at(19)), "shortly before it");
  assert.ok(!campaigning(at(22)));
  assert.equal(nextRest(at(30), onlyIfInvaded), days(42), "the second harvest");
  assert.ok(warSeason(at(50)) && campaigning(at(50)));
  assert.ok(lastSeason(at(50)) && !resting(at(50), onlyIfInvaded));
  assert.equal(nextRest(at(50), onlyIfInvaded), Infinity);
  assert.ok(!warSeason(at(54)), "nothing would come of it any more");
  assert.ok(inTime(at(54), 47) && !inTime(at(54), 48));
});

test("in the last Winter levies are called for a war, and no attack is begun that can't be finished", () => {
  // The fixture begins in Summer, so its years end in Spring: a match that began in Spring has Winter last.
  const spring = { ...open, world: { ...world, scenario: { ...world.scenario, startSeason: "spring" } } };
  const plan = (d, behaviour, edit = () => {}) => {
    const s = game();
    s.years = 2;
    s.time = days(d);
    s.provinces[GW].fortLevel = 0;
    edit(s);
    return createBots(spring, { behaviours: [behaviour] }).think(s, "p_west");
  };
  const calls = (d) => plan(d, levies).filter((t) => t.type === "RaiseLevies").length;
  assert.equal(calls(22), 0, "not in the first Winter");
  assert.ok(calls(50) > 0);
  assert.equal(calls(55), 0, "too late");
  const attacks = (d) => plan(d, general, (s) => army(s, "west", WM, { men_at_arms: 8, crossbowmen: 4 })).some((t) => t.type === "Move" && t.payload.provinceId === GW);
  assert.ok(attacks(50));
  assert.ok(!attacks(55));
});
