// Bots build border and coastal forts where an army stands ready for them, man them, hold them, and leave them (D-222).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBots } from "../../bots/index.js";
import { general } from "../../bots/general.js";
import { outposts } from "../../bots/outposts.js";
import { BORDER_FORT_ID } from "../../engine/index.js";
import { rules, order } from "../helpers.js";
import { engine, world, setup, ok, later, of, WM, GW, IH, W } from "../fixtures/seaWorld.js";

const F = rules.buildings.borderForts.position;
const think = (s, ...behaviours) => createBots(engine, { behaviours }).think(s, "p_west");
let n = 0;
const army = (s, owner, at, units, road = null) => {
  const id = `army_o${++n}`;
  s.armies[id] = { id, owner, location: at, units, commanderId: null, role: "field", move: null, wait: null, road, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
};
const post = (to) => ({ a: WM, b: to, f: F });
const fort = (s, to, level = 2) => { s.provinces[WM].borderForts[to] = { level, f: F }; };
/** Every order is one the engine takes. */
const legal = (s, thoughts) => { for (const t of thoughts) assert.equal(engine.checkOrder(s, order("p_west", t.type, t.payload)), null, t.why); };
/** At war with the north next door, by land (Greenwood) and over the West Sea. */
const game = () => setup({ wars: [["west", "north"]] });

test("a fort is built only in war, where an army stands ready to go in, and one at a time", () => {
  const s = game();
  assert.deepEqual(think(s, outposts), [], "nobody to put there");
  army(s, "west", WM, { men_at_arms: 3 });
  const [go] = think(s, outposts);
  legal(s, [go]);
  assert.deepEqual([go.payload.building, go.payload.provinceId, go.payload.toward], [BORDER_FORT_ID, WM, GW], "by land first: a coast counts half");
  assert.deepEqual(think(ok(s, "west", "Build", go.payload), outposts), [], "one work at a time");
  fort(s, GW, 1);
  assert.deepEqual(think(s, outposts), [], "the army is meant for the empty one");
  const peace = game();
  peace.relations = {};
  army(peace, "west", WM, { men_at_arms: 3 });
  assert.deepEqual(think(peace, outposts), []);
});

test("an idle army goes into the fort if it can hold up who is coming, and out again when it can't", () => {
  const s = game();
  fort(s, GW);
  const mine = army(s, "west", WM, { men_at_arms: 3 }), foe = army(s, "north", GW, { men_at_arms: 4 });
  const [go] = think(s, general);
  assert.deepEqual(go.payload, { armyId: mine, provinceId: WM, toward: GW, frac: F });
  legal(s, [go]);
  const there = later(ok(s, "west", "Move", go.payload), 72);
  assert.ok(there.armies[mine].road);
  assert.deepEqual(think(there, general), [], "it stays while it is of use");
  there.armies[foe].units = { men_at_arms: 12 };
  assert.deepEqual(think(there, general), [], "too many, but they only stand there");
  const coming = later(ok(there, "north", "Move", { armyId: foe, provinceId: WM }), 24); // out of the forest and in sight
  assert.deepEqual(think(coming, general), [], "nowhere safe to go: better behind this fort than in the open at the city (D-272)");
  for (const n of world.provinces[WM].neighbors) if (n.id !== GW) coming.provinces[n.id].owner = "west";
  const [back] = think(coming, general);
  assert.match(back.why, /Away to .*too many/);
  assert.notEqual(back.payload.provinceId, WM, "past the city, where they would be beaten in the open");
  legal(coming, [back]);
});

test("it comes back from the fort when the war is over, and to take in others", () => {
  const s = game();
  fort(s, GW);
  army(s, "west", WM, { men_at_arms: 3 }, post(GW));
  assert.deepEqual(think(s, general), []);
  const more = structuredClone(s);
  army(more, "west", WM, { men_at_arms: 1 });
  assert.match(think(more, general)[0].why, /join us/);
  s.relations = {};
  assert.match(think(s, general)[0].why, /No enemy/);
});

test("enemies about to land: the army goes to the fort on that shore, and they are beaten there", () => {
  let s = game();
  fort(s, W, 3);
  const foe = army(s, "north", GW, { men_at_arms: 5 }), mine = army(s, "west", WM, { men_at_arms: 5 });
  s = later(ok(s, "north", "Embark", { armyId: foe, provinceId: WM }), 24); // out of the forest and in sight
  for (let h = 0; h < 200 && s.voyages[foe]?.leg?.to !== WM; h++) s = later(s, 1);
  assert.equal(s.voyages[foe].leg.to, WM);
  assert.ok(!think(s, general).some((t) => /fort/.test(t.why)), "still far out (D-336)");
  for (let h = 0; h < 200 && !engine.visibleState(s, "p_west").voyages[foe]; h++) s = later(s, 1);
  const [go] = think(s, general);
  assert.match(go.why, /hold the fort on the shore/);
  assert.deepEqual(go.payload, { armyId: mine, provinceId: WM, toward: W, frac: F });
  s = ok(s, "west", "Move", go.payload);
  assert.deepEqual(think(s, general), [], "it is on its way");
  s = later(s, 110);
  const [b] = of(s, "BattleResolved");
  assert.equal(b.fort.to, W);
  assert.equal(b.winnerRealm, "west");
});

test("a fort being stormed gets help from those who can be there in time", () => {
  let s = game();
  fort(s, GW, 3);
  army(s, "west", WM, { men_at_arms: 2 }, post(GW));
  const help = army(s, "west", WM, { men_at_arms: 4 }, { a: WM, b: GW, f: 0.2 }), foe = army(s, "north", GW, { men_at_arms: 6 });
  s = ok(s, "north", "Move", { armyId: foe, provinceId: WM });
  for (let h = 0; h < 100 && !Object.keys(s.battles).length; h++) s = later(s, 1);
  assert.ok(Object.values(s.battles)[0].fort);
  const go = think(s, general).find((t) => t.payload.armyId === help);
  assert.match(go.why, /help it in time/);
  legal(s, [go]);
});

test("after winning the shore it goes on to the city", () => {
  const s = game();
  s.provinces[GW].fortLevel = 0;
  const id = army(s, "west", GW, { men_at_arms: 8 }, { a: GW, b: W, f: F });
  const [go] = think(s, general);
  assert.deepEqual(go.payload, { armyId: id, provinceId: GW });
  assert.match(go.why, /on to Greenwood/);
  legal(s, [go]);
});

test("a landing is judged by the battle on the shore, if somebody holds it", () => {
  const s = setup({ wars: [["west", "east"]] });
  for (const pid of world.provinceIds) if (![WM, IH].includes(pid)) s.provinces[pid].owner = "south";
  s.provinces[IH].fortLevel = 0;
  s.pace = "swift";
  army(s, "west", WM, { men_at_arms: 10, crossbowmen: 4 });
  // Everything in sight: this is about the judgement, not the scouting.
  const lands = () => createBots({ ...engine, visibleState: (x) => x }, { behaviours: [general] }).think(s, "p_west").some((t) => t.type === "Embark");
  assert.ok(lands());
  const [zone] = Object.keys(world.provinces[IH].coast);
  s.provinces[IH].borderForts[zone] = { level: 3, f: F };
  army(s, "east", IH, { men_at_arms: 9 }, { a: IH, b: zone, f: F });
  assert.ok(!lands(), "they can't be thrown off that shore");
});
