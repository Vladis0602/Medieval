// What bots take along against a strong castle, and what they save for it (D-338).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { siteCost } from "../../engine/siegeworks.js";
import { createBots } from "../../bots/index.js";
import { barracks } from "../../bots/barracks.js";
import { sieges } from "../../bots/sieges.js";
import { engineers, strongCastle } from "../../bots/siegeTrain.js";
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

test("a small castle and a castle of our own are no strong ones, and a commander needs no Men-at-Arms", () => {
  const s = marching(), bot = { rules, state: s, realmId: "east" };
  assert.ok(strongCastle(bot, CASTLE));
  assert.ok(!strongCastle({ ...bot, realmId: "west" }, CASTLE));
  const army = { ...field(s, "east"), units: { men_at_arms: 5, levy_bowmen: 3 } };
  assert.deepEqual(engineers(bot, army, CASTLE), { men_at_arms: rules.terrain.siegeOnSite.crewCompanies });
  assert.deepEqual(engineers(bot, { ...army, commanderId: "char_1" }, CASTLE), {});
  assert.deepEqual(engineers(bot, { ...army, units: { men_at_arms: 1, levy_bowmen: 3 } }, CASTLE), {}, "one alone is of no use");
  s.provinces[CASTLE].fortLevel = 2;
  assert.deepEqual(engineers(bot, army, CASTLE), {});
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

test("at war next to a strong castle it trains somebody to build engines, if its army has no commander", () => {
  const pick = (fort, change = () => {}) => {
    const s = marching({ fort, gold: 9000 });
    Object.assign(field(s, "east"), { units: { levy_bowmen: 3 } });
    for (const p of Object.values(s.provinces)) if (p.owner === "east") p.buildings = { training_grounds: 2, archery_range: 1, stables: 1 };
    change(s);
    s.time = hours(24 * 12);
    return createBots(engine, { behaviours: [barracks] }).think(s, "bot_east").find((t) => t.type === "Recruit");
  };
  const t = pick(3);
  assert.equal(t.payload.unit, "men_at_arms");
  assert.match(t.why, /build engines at a strong castle/);
  assert.doesNotMatch(pick(2)?.why ?? "", /build engines/);
  assert.doesNotMatch(pick(3, (s) => { field(s, "east").commanderId = Object.values(s.characters).find((c) => c.realmId === "east").id; })?.why ?? "", /build engines/);
  assert.doesNotMatch(pick(3, (s) => { field(s, "east").units.men_at_arms = 2; })?.why ?? "", /build engines/);
});
