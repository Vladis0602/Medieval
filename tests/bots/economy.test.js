// What bots build, and when they raise their levies and send them home (M11, D-147).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, raisedLevies, provinceSlots, usedSlots } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { builder } from "../../bots/builder.js";
import { levies } from "../../bots/levies.js";
import { realmIncome } from "../../engine/economy.js";
import { realmUpkeep } from "../../engine/upkeep.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const G = rules.data.bots.global;
const AT = { spring: 0, autumn: days(14), winter: days(21) };

/**
 * East is a bot and holds Fenmoor. West's army stands in Westmarch, just across the border on the road
 * to Fenmoor and in sight of its walls ("near"); in Greenwood it is out of sight ("away"); Ironhold is east's own land.
 */
const ROAD = { prov_westmarch: { a: "prov_westmarch", b: "prov_fenmoor", f: 0.49 } };
const stand = (army, at) => Object.assign(army, { location: at, road: ROAD[at] ?? null });
function game({ season = "spring", enemyAt = "prov_greenwood", change = () => {} } = {}) {
  const s = structuredClone(engine.advanceTo(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), AT[season]));
  Object.assign(s.realms.east.resources, { gold: 3000, grain: 3000, timber: 1000, iron: 500, horses: 50 });
  Object.assign(s.provinces.prov_fenmoor, { owner: "east", levyPool: 3 });
  for (const [id, a] of Object.entries(s.armies)) if (a.location === "prov_fenmoor") delete s.armies[id];
  stand(Object.values(s.armies).find((a) => a.owner === "west" && a.role === "field"), enemyAt);
  change(s);
  return s;
}
const peace = (s) => { s.relations = {}; };
const think = (behaviour, s) => createBots(engine, { behaviours: [behaviour] }).think(s, "bot_east");
/** Gives the bot's orders to the engine: all must be accepted. */
function obey(s, thoughts) {
  for (const { type, payload } of thoughts) {
    const r = engine.applyOrder(s, order("bot_east", type, payload, s.time), s.time);
    assert.ok(r.ok, `${type}: ${r.reason}`);
    s = r.state;
  }
  return structuredClone(s);
}
const called = (s) => Object.values(raisedLevies(s)).reduce((a, b) => a + b, 0);

test("it builds one thing at a time per think: the one that repays soonest, with a reason", () => {
  const [t, ...more] = think(builder, game());
  assert.equal(more.length, 0);
  assert.equal(t.type, "Build");
  assert.match(t.why, /repays its cost in about \d+ h/);
  const next = obey(game(), [t]);
  assert.notEqual(think(builder, next)[0]?.payload.provinceId, t.payload.provinceId, "never two works in one province");
});

test("with Market Town and Church built, it builds a Trading Post if the land is rich enough, and never a Port (D-330)", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const e = createEngine(r, { world });
  const B = r.buildings.buildings;
  const s = structuredClone(e.createGame({ gameSeed: 1, players: [] }));
  for (const realm of Object.values(s.realms)) for (const g of Object.keys(realm.resources)) realm.resources[g] = 20000;
  for (const p of Object.values(s.provinces)) for (const id of ["market_town", "church"]) p.buildings[id] = B[id].maxLevel;
  const bots = createBots(e, { behaviours: [builder] });
  const built = bots.ids(s).flatMap((id) => bots.think(s, id)).map((t) => t.payload.building);
  assert.ok(built.includes("trading_post"), `built: ${built}`);
  assert.ok(!built.includes("port"));
});

test("it keeps a reserve, and a warlike bot a larger one", () => {
  const at = (gold) => think(builder, game({ change: (s) => { s.realms.east.resources.gold = gold; } })).length;
  const chest = G.builder.keep.gold + G.builder.warChest * rules.data.bots.personalities.balanced_castles.aggression;
  assert.equal(at(chest + 10), 0);
  assert.equal(at(chest + 300), 1);
});

test("an enemy at the border calls up levies in Spring; in Autumn only one inside the land does", () => {
  const near = think(levies, game({ enemyAt: "prov_westmarch" }));
  assert.ok(near.length && near.every((t) => t.type === "RaiseLevies"));
  assert.match(near[0].why, /companies of Kingdom of the West are in Westmarch: call up \d+/);
  assert.ok(called(obey(game({ enemyAt: "prov_westmarch" }), near)) > 0);
  assert.deepEqual(think(levies, game({ change: peace })).filter((t) => t.type === "RaiseLevies"), [], "nobody near");
  const campaign = think(levies, game());
  assert.ok(campaign.length === 1 && /We are at war and the season is good/.test(campaign[0].why), "at war some join its own campaign");
  assert.deepEqual(think(levies, game({ season: "autumn", enemyAt: "prov_westmarch" })), []);
  const inside = think(levies, game({ season: "autumn", enemyAt: "prov_ironhold" }));
  assert.ok(inside.length && inside.every((t) => t.type === "RaiseLevies" && t.payload.provinceId !== "prov_ironhold"));
});

test("without gold, or with little grain, it calls fewer", () => {
  const broke = (s) => { s.realms.east.resources.gold = 0; for (const p of Object.values(s.provinces)) if (p.owner === "east") p.morale = 1; };
  assert.deepEqual(think(levies, game({ enemyAt: "prov_westmarch", change: broke })), []);
  const n = (grain) => think(levies, game({ enemyAt: "prov_westmarch", change: (s) => { s.realms.east.resources.grain = grain; } })).reduce((a, t) => a + Object.values(t.payload.units).reduce((x, y) => x + y, 0), 0);
  // The grain has to last reserveHours after what the realm is losing already.
  const s = game({ enemyAt: "prov_westmarch" });
  const loss = Math.max(0, realmUpkeep(rules, engine.world, s).east.total.grain - realmIncome(rules, engine.world, s).east.grain);
  assert.equal(n(Math.ceil(G.levies.reserveHours * (loss + rules.data.units.economy.upkeep.levyGrainPerHour))), 1);
  assert.equal(n(G.levies.reserveHours * loss), 0);
  assert.ok(n(3000) > 1);
});

test("hungry realms call no more levies, and send theirs home even with the enemy near", () => {
  const starving = (s) => { s.realms.east.resources.grain = 0; };
  assert.deepEqual(think(levies, game({ enemyAt: "prov_ironhold", change: starving })), []);
  let s = game({ enemyAt: "prov_westmarch" });
  s = structuredClone(engine.advanceTo(obey(s, think(levies, s)), days(1)));
  assert.ok(called(s) > 0);
  starving(s);
  s.realms.east.upkeepUnpaid = true;
  for (const a of Object.values(s.armies)) if (a.owner === "east" && a.role === "field") a.units.men_at_arms = (a.units.men_at_arms ?? 0) + 30;
  const home = think(levies, s);
  assert.ok(home.some((t) => ["Disband", "Split"].includes(t.type)));
  assert.ok(home.every((t) => t.type === "Split" || /can't feed our levies/.test(t.why)));
});

test("levies go home once a day when it is calm, and at harvest even with an enemy at the border", () => {
  let s = game({ enemyAt: "prov_westmarch" });
  s = structuredClone(engine.advanceTo(obey(s, think(levies, s)), hours(3)));
  const before = called(s);
  assert.ok(before > 0);
  const later = (day, enemyAt) => {
    const x = structuredClone(s);
    if (enemyAt === "prov_greenwood") peace(x);
    stand(Object.values(x.armies).find((a) => a.owner === "west" && a.role === "field"), enemyAt);
    return structuredClone(engine.advanceTo(x, day));
  };
  assert.deepEqual(think(levies, later(hours(12), "prov_greenwood")), [], "not at noon");
  assert.ok(!think(levies, later(days(1), "prov_westmarch")).some((t) => t.type === "Disband"), "the enemy is still near");
  for (const [day, at, why] of [[1, "prov_greenwood", /No enemy is near/], [14, "prov_westmarch", /autumn/]]) {
    let x = later(days(day), at);
    x = structuredClone(engine.advanceTo(obey(x, think(levies, x)), days(day) + hours(1)));
    const second = think(levies, x);
    for (const t of second) assert.match(t.why, why);
    x = obey(x, second);
    assert.equal(called(x), 0);
    const army = Object.values(x.armies).find((a) => a.owner === "east" && a.role === "field");
    assert.ok(army, "those without a home still serve");
  }
});

test("the bots play a week on All Europe: nothing refused, land built up, hardly any debts", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const e = createEngine(r, { world });
  const bots = createBots(e);
  let ms = 0;
  const host = createLocalHost({ engine: e, state: e.createGame({ gameSeed: 1, players: [] }), speed: 1000, now: () => ms, bots });
  // Every evening of the week, not only the last: which hour a debt falls in is chance (D-222).
  const broke = [];
  let s;
  for (let d = 1; d <= 7; d++) {
    ms = days(d) / 1000;
    s = host.update();
    for (const id of bots.ids(s)) if (s.realms[s.players[id].realmId].upkeepUnpaid) broke.push(`${s.players[id].realmId} on day ${d}`);
  }
  assert.ok(broke.length <= 5, `an invaded realm may be short for a day or two, not more: ${broke}`);
  for (const id of bots.ids(s)) {
    assert.deepEqual(host.thoughts(id).filter((t) => !t.ok), [], id);
    const { realmId } = s.players[id];
    const own = world.provinceIds.filter((p) => s.provinces[p].owner === realmId);
    const slots = own.reduce((n, p) => n + provinceSlots(r.buildings, world.provinces[p], s.realms[realmId].capital === p), 0);
    const used = own.reduce((n, p) => n + usedSlots(r.buildings, s.provinces[p]), 0);
    // Dearer buildings since D-211: the largest realm has filled 30% of its slots after a week.
    assert.ok(used / slots > 0.25 && used / slots < 0.9, `${realmId} ${used}/${slots}`);
  }
});
