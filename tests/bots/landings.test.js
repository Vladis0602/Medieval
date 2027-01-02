// Bots cross the sea to take a coast, and meet a landing on their own (D-201).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBots } from "../../bots/index.js";
import { general } from "../../bots/general.js";
import { createEngine } from "../../engine/index.js";
import { rules, order } from "../helpers.js";
import { engine, world, setup, fleet, WM, IH, W } from "../fixtures/seaWorld.js";

const think = (s) => createBots(engine, { behaviours: [general] }).think(s, "p_west");
let n = 0;
const army = (s, owner, at, units) => {
  const id = `army_b${++n}`;
  s.armies[id] = { id, owner, location: at, units, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
};
/** West at war with East across the sea; everything between them is at peace. */
function game() {
  const s = setup({ wars: [["west", "east"]] });
  for (const pid of world.provinceIds) if (![WM, IH].includes(pid)) s.provinces[pid].owner = "south";
  s.provinces[IH].fortLevel = 0;
  s.pace = "swift"; // the tiny seas are wide
  return s;
}

test("with nothing to take by land it lands on a hostile coast, unless it sees a fleet that waits for it", () => {
  const s = game();
  const id = army(s, "west", WM, { men_at_arms: 10, crossbowmen: 4 });
  const go = think(s).find((t) => t.type === "Embark");
  assert.equal(go.payload.provinceId, IH);
  assert.equal(engine.checkOrder(s, order("p_west", "Embark", { armyId: id, provinceId: IH })), null);
  assert.match(go.why, /across the sea/);
  fleet(s, "east", W, { cog: 3 }, "guard");
  fleet(s, "west", W, { cog: 1 }, "raid"); // a lookout: from the shore it doesn't see that far (D-336)
  assert.ok(!think(s).some((t) => t.type === "Embark"));
  s.fleets = {};
  s.realms.west.resources.gold = rules.data.bots.global.general.landingKeepGold;
  assert.ok(!think(s).some((t) => t.type === "Embark"), "it keeps some gold");
});

test("a seafaring plunderer robs a coast it can't take, stays beside another's siege, and sails home with the loot", () => {
  const careful = structuredClone(rules);
  careful.data.bots.global.general.maxCampaignLossPct = -1; // it takes nothing
  const sea = createEngine(careful, { world: { ...world, realms: { ...world.realms, west: { ...world.realms.west, culture: rules.sea.transport.seafarers.cultures[0], botPersonality: "raider" } } } });
  const plan = (s) => createBots(sea, { behaviours: [general] }).think(s, "p_west");
  const s = game();
  s.provinces[IH].fortLevel = 4; // its garrison stays behind the walls
  const id = army(s, "west", WM, { men_at_arms: 5 });
  const raid = plan(s);
  assert.ok(raid.some((t) => t.type === "Pillage"));
  assert.match(raid.find((t) => t.type === "Embark").why, /Raid the coast/);
  s.provinces[IH].fortLevel = 0;
  s.provinces[IH].owner = Object.keys(s.realms).concat(Object.keys(world.realms)).find((r) => world.realms[r]?.minor && r.startsWith("minor"));
  s.armies[id].units = { men_at_arms: 4 };
  careful.data.bots.global.general.minorGarrison = 9;
  assert.ok(!plan(s).some((t) => t.type === "Pillage"), "not against independents who may be stronger in the open");
  s.provinces[IH].owner = "east";
  // There: another realm besieges the town, and the raid goes on until it is robbed bare.
  Object.assign(s.provinces[IH], { fortLevel: 4, occupation: { realm: "north", since: s.time } });
  Object.assign(s.armies[id], { location: IH, raiding: true });
  assert.ok(!plan(s).some((t) => t.payload.armyId === id && /Embark|Move/.test(t.type)));
  s.provinces[IH].raid = { realm: "west", since: s.time - rules.data.bots.global.general.raidHours * 3_600_000, loot: {}, moraleSteps: 0, strikes: 0 };
  assert.match(plan(s).find((t) => t.type === "Embark" && t.payload.armyId === id).why, /robbed bare.*by ship/);
});
