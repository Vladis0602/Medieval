// What bots save for a strong castle (D-338).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { siteCost } from "../../engine/siegeworks.js";
import { createBots } from "../../bots/index.js";
import { sieges } from "../../bots/sieges.js";
import { strongCastle } from "../../bots/siegeTrain.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const CASTLE = "prov_greenwood";
const ram = siteCost(rules, "battering_ram", world.provinces[CASTLE].terrain);

/** East's army marches to West's castle. */
function marching({ fort = 3, gold = 1000, workshop = true } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [] }));
  s.provinces[CASTLE].fortLevel = fort;
  delete s.armies[field(s, "west").id];
  Object.assign(field(s, "east"), { units: { men_at_arms: 6 }, homes: {}, commanderId: null });
  Object.assign(s.realms.east.resources, { gold, grain: 9000, timber: 5000, iron: 2000, manpower: 3000 });
  s.provinces.prov_ironhold.buildings = workshop ? { siege_workshop: 1 } : {};
  const r = engine.applyOrder(s, order("bot_east", "Move", { armyId: field(s, "east").id, provinceId: CASTLE }, s.time), s.time);
  assert.ok(r.ok, r.reason);
  return structuredClone(r.state);
}
/** The gold and timber left for the behaviours after the sieges. */
function leftOver(s) {
  let left;
  createBots(engine, { behaviours: [sieges, (bot) => { left = { gold: bot.purse.left("gold"), timber: bot.purse.left("timber") }; return []; }] }).think(s, "bot_east");
  return left;
}

test("on the march to a strong castle the price of the first engine is put aside", () => {
  assert.deepEqual(leftOver(marching()), { gold: 1000 - ram.gold, timber: 5000 - ram.timber });
  assert.deepEqual(leftOver(marching({ gold: 300 })).gold, 0, "as much as there is");
  assert.deepEqual(leftOver(marching({ fort: 2 })), { gold: 1000, timber: 5000 }, "a small castle falls without engines");
});

test("a small castle and a castle of our own are no strong ones", () => {
  const s = marching(), bot = { rules, state: s, realmId: "east" };
  assert.ok(strongCastle(bot, CASTLE));
  assert.ok(!strongCastle({ ...bot, realmId: "west" }, CASTLE));
  s.provinces[CASTLE].fortLevel = 2;
  assert.ok(!strongCastle(bot, CASTLE));
});

test("at a strong castle the last gold goes into the engine; at a small one a reserve stays", () => {
  const orders = (fort, more = {}) => {
    let s = marching({ fort, gold: 0 });
    const army = field(s, "east");
    Object.assign(army, { move: null, location: CASTLE, units: { men_at_arms: 2, levy_spearmen: 10, ...more } });
    s = structuredClone(engine.advanceTo(s, hours(2)));
    Object.values(s.armies).find((a) => a.role === "garrison" && a.location === CASTLE).units = { levy_spearmen: 5 };
    s.provinces[CASTLE].food = 5;
    s.realms.east.resources.gold = ram.gold + 50;
    return createBots(engine, { behaviours: [sieges] }).think(s, "bot_east").map((t) => t.type);
  };
  assert.ok(orders(3).includes("BuildEngine"));
  assert.ok(!orders(2).includes("BuildEngine"));
  assert.ok(!orders(3, { men_at_arms: 8 }).includes("BuildEngine"), "nor while more gold goes out than comes in");
});
