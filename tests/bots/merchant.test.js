// How bots trade with their allies (M11, D-155).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, days, dealFairness, fairValues, hours, matchEnd } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { merchant } from "../../bots/merchant.js";
import { tradePerHour } from "../../bots/intel.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const T = rules.data.bots.global.trade;

/** West and north are allies next to each other, without armies or upkeep worth naming. */
function make(personality = {}) {
  const scenario = structuredClone(files.scenario);
  const [west, east] = scenario.realms;
  delete east.moraleOverrides;
  scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" });
  for (const r of scenario.realms) r.botPersonality = personality[r.id] ?? "default";
  scenario.provinces.prov_greenwood = { owner: "north", fortLevel: 1, capital: true };
  scenario.startingWars = [];
  scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [] };
  return createEngine(rules, { world: buildWorld(rules, files.map, scenario) });
}
const engine = make();
const values = fairValues(rules, engine.world);
const LOTS = { gold: 2000, grain: 2000, timber: 2000, iron: 1500, horses: 300, manpower: 0 };

function game(west = {}, north = {}, e = engine) {
  const s = structuredClone(e.createGame({ gameSeed: 5, players: [] }));
  s.armies = {};
  ally(s, "west", "north");
  s.realms.west.resources = { ...LOTS, ...west };
  s.realms.north.resources = { ...LOTS, ...north };
  return s;
}
const think = (s, realm = "west", e = engine) => createBots(e, { behaviours: [merchant] }).think(s, `bot_${realm}`);
const send = (s, realm, type, payload, e = engine) => { const r = e.applyOrder(s, order(`bot_${realm}`, type, payload, s.time), s.time); assert.ok(r.ok, `${type}: ${r.reason}`); return structuredClone(r.state); };
/** All thoughts of a type over a day, hour by hour, the state left as it is. */
const inADay = (s, type, realm = "west", e = engine) => Array.from({ length: 24 }, (_, h) => think({ ...s, time: s.time + hours(h) }, realm, e)).flat().filter((t) => t.type === type);
/** What north, whose land has most of it, could sell: any resource passes sellsFrom on this small map or not. */
const sold = ["timber", "iron", "gold", "grain", "horses"].filter((r) => inADay(game({ [r]: 0 }), "ProposeTrade").some((t) => t.payload.get[r]));

test("a bot offers once a day what it has plenty of for what it lacks, at the fair rate", () => {
  assert.ok(sold.length >= 1, "north's land gives more than the average of something");
  const [lack] = sold;
  const offers = inADay(game({ [lack]: 0 }), "ProposeTrade");
  assert.equal(offers.length, 1);
  const { payload, why } = offers[0];
  assert.equal(payload.realmId, "north");
  assert.equal(payload.days, T.days);
  assert.deepEqual(Object.keys(payload.get), [lack]);
  assert.ok(!payload.give[lack]);
  assert.match(why, new RegExp(`We lack ${lack} and have .* to spare: offer Northern Realm`));
  assert.ok(Math.abs(dealFairness(values, payload) - 1) < 0.02);
  assert.deepEqual(inADay(game(), "ProposeTrade"), [], "nothing is lacking");
  const poor = Object.fromEntries(Object.keys(LOTS).map((r) => [r, 0]));
  assert.deepEqual(inADay(game(poor), "ProposeTrade"), [], "nothing to pay with");
  const alone = game({ [lack]: 0 });
  alone.alliances = {};
  assert.deepEqual(inADay(alone, "ProposeTrade"), []);
});

test("an eager trader pays more, a refused deal isn't offered again for days", () => {
  const [lack] = sold;
  const eager = make({ west: "merchant_turtle" });
  const [offer] = inADay(game({ [lack]: 0 }, {}, eager), "ProposeTrade", "west", eager);
  assert.ok(dealFairness(values, offer.payload) < 0.95, "for the one who offers it is a little dear");
  let s = game({ [lack]: 0 });
  const [first] = inADay(s, "ProposeTrade");
  s = send(s, "west", "ProposeTrade", first.payload);
  s = send(s, "north", "DeclineProposal", { proposalId: Object.keys(s.proposals)[0] });
  for (const t of inADay(s, "ProposeTrade")) assert.notDeepEqual([t.payload.get, t.payload.give].map(Object.keys), [first.payload.get, first.payload.give].map(Object.keys));
  s.time += days(T.againAfterDays + 1);
  assert.deepEqual(inADay(s, "ProposeTrade")[0].payload.get, first.payload.get);
});

test("offers are judged by price, by what the realm can spare and by what it can use", () => {
  const reply = (west, deal) => {
    const s = send(game(west), "north", "ProposeTrade", { realmId: "west", ...deal });
    const [t] = think(s);
    if (t.type === "AcceptTrade") send(s, "west", t.type, t.payload);
    return t;
  };
  const iron = (gold) => ({ give: { gold }, get: { iron: 100 } });
  const fair = 100 * values.iron;
  const yes = reply({}, iron(fair));
  assert.equal(yes.type, "AcceptTrade");
  assert.match(yes.why, /Trade with Northern Realm: our 100 iron for/);
  assert.equal(reply({}, iron(fair * 0.97)).type, "AcceptTrade", "near the fair rate is good enough");
  assert.match(reply({}, iron(fair * 0.7)).why, /30% below the fair rate/);
  assert.match(reply({ iron: 200 }, iron(fair)).why, /can't spare the iron/);
  assert.match(reply({ gold: T.target.gold * (T.glut + 1) }, iron(fair)).why, /plenty of gold/);
  assert.match(reply({ iron: 700 }, { give: { gold: values.iron * 10 }, get: { iron: 10 }, days: 4 }).why, /can't spare the iron/, "a contract counts for the days ahead");
});

test("goods under contract count as sent and received, and the next shipment is put aside", () => {
  let s = send(game(), "west", "ProposeTrade", { realmId: "north", give: { gold: 10 }, get: { iron: 3 }, days: 4 });
  s = send(s, "north", "AcceptTrade", { proposalId: Object.keys(s.proposals)[0] });
  const { loss } = Object.values(s.trades)[0].route;
  assert.equal(tradePerHour(s, "west", "gold"), -10);
  assert.equal(tradePerHour(s, "west", "iron"), 3 * (1 - loss));
  assert.equal(tradePerHour(s, "north", "iron"), -3);
  let left;
  createBots(engine, { behaviours: [merchant, (bot) => { left = bot.purse.left("gold"); return []; }] }).think(s, "bot_west");
  assert.equal(left, s.realms.west.resources.gold - 10 * rules.data.economy.trade.shipmentHours);
});

test("a contract it can't keep is cancelled, and one whose road stays cut", () => {
  let s = send(game(), "west", "ProposeTrade", { realmId: "north", give: { grain: 5 }, get: { gold: 4 }, days: 10 });
  s = send(s, "north", "AcceptTrade", { proposalId: Object.keys(s.proposals)[0] });
  const [id] = Object.keys(s.trades);
  assert.ok(!think(s).some((t) => t.type === "CancelTrade"));
  const cut = structuredClone(s);
  cut.time = days(T.cutDays);
  Object.assign(cut.trades[id], { suspended: hours(1), route: null });
  assert.ok(!think(cut).some((t) => t.type === "CancelTrade"), "it waits for a while");
  cut.time += hours(2);
  const [end] = think(cut).filter((t) => t.type === "CancelTrade");
  assert.deepEqual(end.payload, { tradeId: id });
  assert.match(end.why, /road has been cut/);
  const broke = structuredClone(s);
  Object.assign(broke.trades[id], { short: true, missed: { west: T.missed, north: 0 } });
  assert.match(think(broke).find((t) => t.type === "CancelTrade").why, /can't deliver/);
  assert.ok(!think(broke, "north").some((t) => t.type === "CancelTrade"));
});

test("the bots on All Europe trade within five days, build Ports for allies overseas, and nothing is refused", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const e = createEngine(r, { world });
  const bots = createBots(e);
  let ms = 0;
  // A match in which allies overseas have no Port yet: about half of all matches since D-205.
  const host = createLocalHost({ engine: e, state: e.createGame({ gameSeed: 2, players: [] }), speed: 1000, now: () => ms, bots });
  ms = days(6) / 1000;
  const s = host.update();
  assert.ok(s.events.filter((x) => x.type === "TradeAgreed").length >= 2);
  const all = bots.ids(s).flatMap((id) => host.thoughts(id));
  assert.deepEqual(all.filter((t) => !t.ok), []);
  assert.ok(all.some((t) => t.type === "Build" && /only by sea/.test(t.why)));
});

test("a bot doesn't trade with an ally whose goods would come too late", () => {
  const [lack] = sold;
  const s = game({ [lack]: 0 });
  assert.equal(inADay(s, "ProposeTrade").length, 1);
  assert.deepEqual(inADay({ ...s, time: matchEnd(rules, engine.world) - hours(1) }, "ProposeTrade"), [], "they would arrive after the match");
});
