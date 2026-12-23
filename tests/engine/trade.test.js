// Trade between allies (M10, GDD §18a, D-142), on the test map shared by four realms: west in
// Westmarch, north in Greenwood, east in Ironhold, south in Highcrag; Fenmoor is independent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createEngine, buildWorld, hours, tradeRoute, fairValues, fairPrice, dealFairness, greatCircleKm, visibleState } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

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
const T = rules.data.economy.trade;
const REALMS = ["west", "east", "north", "south"];

/** A game with an alliance, plenty of goods and no armies, buildings or production that change them. */
function setup(...allies) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: REALMS.map((r) => ({ id: `p_${r}`, realmId: r })) }));
  s.armies = {};
  if (allies.length) ally(s, ...allies);
  for (const p of Object.values(s.provinces)) p.buildings = {};
  for (const r of REALMS) s.realms[r].resources = { gold: 5000, grain: 5000, timber: 5000, iron: 5000, horses: 5000, manpower: 0 };
  return s;
}
const send = (s, realm, type, payload = {}) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, `${a[0]} ${a[1]}: ${r.code} ${r.reason}`); return r.state; };
const no = (s, code, ...a) => { const r = send(s, ...a); assert.equal(r.ok, false, `${a[0]} ${a[1]} should be refused`); assert.equal(r.code, code, r.reason); };
const later = (s, h) => engine.advanceTo(s, s.time + hours(h));
const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m ?? ""} ${a} ≠ ${b}`);
const stock = (s, realm, r) => s.realms[realm].resources[r];
const deal = (s, a, b, terms) => { s = ok(s, a, "ProposeTrade", { realmId: b, ...terms }); return ok(s, b, "AcceptTrade", { proposalId: Object.values(s.proposals).find((o) => o.kind === "trade").id }); };
const route = (s, a, b) => tradeRoute(rules, world, s, a, b);
const kmBetween = (a, b) => world.provinces[a].neighbors.find((n) => n.id === b).km;
/** The same game without the trade: what the trade itself changed. */
const effect = (traded, base, realm, r) => stock(traded, realm, r) - stock(engine.advanceTo(base, traded.time), realm, r);

test("routes run from capital to capital through own and allied land only", () => {
  const s = setup("west", "north", "east");
  const r = route(s, "west", "north");
  assert.deepEqual([r.path, r.sea, r.km], [[WM, GW], [], kmBetween(WM, GW)]);
  near(r.hours, r.km / T.caravanSpeedKmh);
  near(r.loss, (r.km / 500) * T.carriageLossPer500Km);
  assert.deepEqual(route(s, "west", "east").path, [WM, GW, IH], "round the independent marsh, through the third ally");
  assert.equal(route(setup("west", "east"), "west", "east"), null, "Greenwood and Fenmoor are foreign");
  assert.equal(route(s, "west", "south"), null, "not an ally");
  s.provinces[FM].owner = "west";
  assert.deepEqual(route(s, "west", "east").path, [WM, FM, IH], "the shorter way once it is ours");
  s.provinces[FM].occupation = { realm: "south" };
  assert.deepEqual(route(s, "west", "east").path, [WM, GW, IH], "a besieged province is closed");
  s.provinces[WM].occupation = { realm: "south" };
  assert.equal(route(s, "west", "east"), null);
});

test("sea legs join two Ports; Ports of level 2 and Trading Posts cut the loss, within the limit", () => {
  const s = setup("west", "east");
  s.provinces[WM].buildings.port = 1;
  assert.equal(route(s, "west", "east"), null, "both ends need a Port");
  s.provinces[IH].buildings.port = 1;
  const r = route(s, "west", "east");
  assert.deepEqual([r.path, r.sea], [[WM, IH], [[WM, IH]]]);
  near(r.km, greatCircleKm(world.provinces[WM], world.provinces[IH]) * T.seaRouteDistanceFactor);
  const plain = (r.km / 500) * T.carriageLossPer500Km;
  near(r.loss, plain);
  s.provinces[IH].buildings.port = 2;
  near(route(s, "west", "east").loss, plain * 0.75);
  s.provinces[WM].buildings.trading_post = 1;
  near(route(s, "west", "east").loss, plain * 0.75 * 0.85);
  s.provinces[WM].buildings.trading_post = 2;
  s.provinces[IH].buildings.trading_post = 9;
  near(route(s, "west", "east").loss, plain * 0.75 * (1 - T.tradingPostMaxReduction));
});

test("the loss stops at the cap", () => {
  const far = structuredClone(files.map);
  for (const p of far.provinces) for (const n of p.neighbors) n.km *= 40;
  const w = buildWorld(rules, far, scenario);
  assert.equal(tradeRoute(rules, w, setup("west", "north"), "west", "north").loss, T.carriageLossCap);
});

test("ProposeTrade: only allies, only real goods, and only what one has", () => {
  const terms = { give: { iron: 200 }, get: { gold: 300 } };
  no(setup(), "NotAllied", "west", "ProposeTrade", { realmId: "north", ...terms });
  const s = setup("west", "north");
  no(s, "Independent", "west", "ProposeTrade", { realmId: "minor_fenmoor", ...terms });
  no(s, "OwnRealm", "west", "ProposeTrade", { realmId: "west", ...terms });
  no(s, "BadPayload", "west", "ProposeTrade", { realmId: "north" });
  no(s, "NotTradable", "west", "ProposeTrade", { realmId: "north", give: { manpower: 5 }, get: { gold: 1 } });
  no(s, "NotTradable", "west", "ProposeTrade", { realmId: "north", give: { constructor: 5 } });
  no(s, "SameResource", "west", "ProposeTrade", { realmId: "north", give: { gold: 5 }, get: { gold: 9 } });
  for (const bad of [-5, 0, NaN, Infinity, "9", 1e9]) no(s, "BadPayload", "west", "ProposeTrade", { realmId: "north", give: { iron: bad }, get: { gold: 1 } });
  no(s, "BadPayload", "west", "ProposeTrade", { realmId: "north", ...terms, days: 0 });
  no(s, "BadPayload", "west", "ProposeTrade", { realmId: "north", ...terms, days: 1.5 });
  no(s, "TooLong", "west", "ProposeTrade", { realmId: "north", ...terms, days: T.maxContractDays + 1 });
  no(s, "NotEnoughResources", "west", "ProposeTrade", { realmId: "north", give: { iron: 5001 }, get: { gold: 1 } });
  const o = ok(s, "west", "ProposeTrade", { realmId: "north", ...terms });
  no(o, "AlreadyProposed", "west", "ProposeTrade", { realmId: "north", ...terms });
  const proposalId = Object.keys(o.proposals)[0];
  no(o, "UnknownProposal", "west", "AcceptTrade", { proposalId });
  no(o, "UnknownProposal", "north", "AcceptAlliance", { proposalId });
  no(o, "UnknownTrade", "north", "CancelTrade", { tradeId: "toString" });
  const poor = structuredClone(o);
  poor.realms.north.resources.gold = 10;
  no(poor, "NotEnoughResources", "north", "AcceptTrade", { proposalId });
  poor.realms.north.resources.gold = 5000;
  poor.realms.west.resources.iron = 10;
  no(poor, "TheyLackGoods", "north", "AcceptTrade", { proposalId });
  assert.deepEqual(ok(o, "north", "DeclineProposal", { proposalId }).proposals, {});
  const single = structuredClone(o);
  single.alliances = {};
  no(single, "NotAllied", "north", "AcceptTrade", { proposalId });
});

test("a single deal: goods leave at once, and arrive after the journey less the loss", () => {
  const base = setup("west", "north");
  const { hours: h, loss } = route(base, "west", "north");
  const s = deal(base, "west", "north", { give: { iron: 200 }, get: { gold: 300 } });
  assert.deepEqual([stock(s, "west", "iron"), stock(s, "north", "gold"), stock(s, "west", "gold")], [4800, 4700, 5000]);
  assert.equal(Object.keys(s.shipments).length, 2);
  near(effect(later(s, h - 0.1), base, "west", "gold"), 0, "not there yet");
  const end = later(s, h + 0.1);
  near(effect(end, base, "west", "gold"), 300 * (1 - loss));
  near(effect(end, base, "north", "iron"), 200 * (1 - loss));
  assert.deepEqual([end.shipments, of(end, "ShipmentDelivered").length], [{}, 2]);
});

test("a gift needs no consent", () => {
  const s = ok(setup("west", "north"), "west", "ProposeTrade", { realmId: "north", give: { gold: 100 } });
  assert.deepEqual([s.proposals, Object.keys(s.shipments).length, stock(s, "west", "gold")], [{}, 1, 4900]);
});

test("a contract sends its goods every few hours until all are sent, and a long one kept earns trust", () => {
  const base = setup("west", "north");
  const { loss, hours: h } = route(base, "west", "north");
  const s = deal(base, "west", "north", { give: { iron: 2 }, get: { gold: 3 }, days: 3 });
  assert.equal(Object.values(s.trades)[0].left, 11, "the first of 12 left at once");
  const end = later(s, 72 + h);
  assert.deepEqual([end.trades, end.shipments], [{}, {}]);
  near(effect(end, base, "north", "iron"), 2 * 72 * (1 - loss));
  near(effect(end, base, "west", "gold"), 3 * 72 * (1 - loss));
  assert.deepEqual(of(end, "TradeEnded").map((e) => e.reason), ["completed"]);
  assert.deepEqual(of(end, "TrustChanged").map((e) => [e.realm, e.reason, e.change]), [["west", "contractKept", 3], ["north", "contractKept", 3]]);
  const small = later(deal(deal(base, "west", "north", { give: { iron: 1 }, get: { gold: 1 }, days: 2 }), "north", "west", { give: { grain: 1 }, get: { gold: 1 }, days: 3 }), 80);
  assert.equal(of(small, "TrustChanged").length, 2, "only the long one counts");
  const two = later(deal(deal(base, "west", "north", { give: { iron: 1 }, get: { gold: 1 }, days: 3 }), "west", "north", { give: { iron: 1 }, get: { gold: 1 }, days: 3 }), 80);
  assert.equal(of(two, "TrustChanged").length, 2, "two at a time count once");
  assert.deepEqual(of(later(ok(base, "west", "ProposeTrade", { realmId: "north", give: { iron: 1 }, days: 3 }), 80), "TrustChanged"), [], "gifts don't");
});

test("who can't pay misses the shipment and earns no trust; the other keeps his goods", () => {
  const s = structuredClone(deal(setup("west", "north"), "west", "north", { give: { horses: 2 }, get: { iron: 3 }, days: 3 }));
  s.realms.north.resources.iron = 0;
  const horses = stock(s, "west", "horses");
  const t = later(s, 7);
  assert.deepEqual(of(t, "ShipmentMissed"), [{ tradeId: "trade_1", from: "west", to: "north", short: ["north"] }]);
  assert.ok(stock(t, "west", "horses") >= horses);
  const paid = structuredClone(t);
  paid.realms.north.resources.iron = 5000;
  const end = later(paid, 80);
  assert.equal(of(end, "TradeEnded")[0].missed.north, 1);
  assert.deepEqual(of(end, "TrustChanged").map((e) => e.realm), ["west"]);
});

test("a cut route suspends the contract, its shipments wait, and it goes on by a new route", () => {
  const s = structuredClone(deal(setup("west", "north", "east"), "west", "east", { give: { iron: 2 }, get: { gold: 3 }, days: 2 }));
  const left = Object.values(s.trades)[0].left;
  s.provinces[GW].owner = "minor_fenmoor"; // lost to somebody outside the alliance
  s.realms.north.capital = null;
  const cut = later(s, 20);
  const t = Object.values(cut.trades)[0];
  assert.deepEqual([t.route, t.left, of(cut, "TradeSuspended").length], [null, left, 1]);
  assert.ok(t.suspended > 0 && t.suspended <= hours(1), "at the next tick");
  const open = structuredClone(cut);
  open.provinces[FM].owner = "west";
  const on = later(open, 1);
  assert.deepEqual([Object.values(on.trades)[0].route.path, Object.values(on.trades)[0].left, of(on, "TradeResumed").length], [[WM, FM, IH], left - 1, 1]);
  assert.deepEqual(of(later(on, 60), "TradeEnded").map((e) => e.reason), ["completed"]);
});

test("a contract ends when cancelled by either side, and with the alliance; goods on the way still arrive", () => {
  const base = setup("west", "north");
  const s = deal(base, "west", "north", { give: { iron: 2 }, get: { gold: 3 }, days: 10 });
  no(s, "UnknownTrade", "east", "CancelTrade", { tradeId: "trade_1" });
  const c = ok(later(s, 1), "north", "CancelTrade", { tradeId: "trade_1" });
  assert.deepEqual([c.trades, of(c, "TradeEnded").map((e) => [e.reason, e.realm])], [{}, [["cancelled", "north"]]]);
  assert.ok(effect(later(c, 60), base, "north", "iron") > 11);
  const gone = later(ok(s, "west", "LeaveAlliance"), 24.2);
  assert.deepEqual([gone.trades, of(gone, "TradeEnded").map((e) => e.reason)], [{}, ["allianceOver"]]);
  assert.deepEqual(of(gone, "TrustChanged"), []);
});

test("contracts between two realms are limited", () => {
  let s = setup("west", "north");
  for (let i = 0; i < T.maxContractsPerPair; i++) s = deal(s, "west", "north", { give: { iron: 1 }, get: { gold: 1 }, days: 1 });
  no(s, "TooManyContracts", "north", "ProposeTrade", { realmId: "west", give: { iron: 1 }, get: { gold: 1 }, days: 1 });
  ok(s, "north", "ProposeTrade", { realmId: "west", give: { iron: 1 }, get: { gold: 1 } });
});

test("deals are the two realms' secret", () => {
  const s = deal(setup("west", "north", "east"), "west", "north", { give: { iron: 2 }, get: { gold: 3 }, days: 4 });
  const see = (p) => { const v = visibleState(rules, world, s, p); return [Object.keys(v.trades).length, Object.keys(v.shipments).length, v.events.filter((e) => e.type === "TradeAgreed").length]; };
  assert.deepEqual([see("p_west"), see("p_north"), see("p_east")], [[1, 2, 1], [1, 2, 1], [0, 0, 0]]);
});

test("the fair rate is the map's scarcity, the same numbers as tools/maplib.py", async () => {
  const europe = await loadMapFiles("europe", "1200");
  const values = fairValues(rules, buildWorld(rules, europe.map, europe.scenario));
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import fair_values",
    "print(json.dumps([fair_values(m) for m in json.load(sys.stdin)]))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify([europe.map, files.map]), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const [big, tiny] = JSON.parse(py.stdout);
  assert.deepEqual(Object.keys(values), T.resources);
  for (const r of T.resources) {
    near(values[r], big[r], `europe ${r}`);
    near(fairValues(rules, world)[r], tiny[r], `tiny ${r}`);
  }
  assert.equal(values.gold, 1);
  assert.ok(values.horses > values.iron && values.iron > values.timber && values.timber > values.grain, "scarcer is dearer");
});

test("fair prices and how fair a deal is", () => {
  const v = { gold: 1, grain: 0.5, timber: 2, iron: 4, horses: 10 };
  assert.equal(fairPrice(v, { iron: 200 }, "gold"), 800);
  assert.equal(fairPrice(v, { iron: 5, grain: 40 }, "horses"), 4);
  assert.equal(dealFairness(v, { give: { iron: 10 }, get: { gold: 40 } }), 1);
  assert.equal(dealFairness(v, { give: { iron: 10 }, get: { gold: 20 } }), 0.5);
  assert.equal(dealFairness(v, { give: { iron: 10 }, get: {} }), null);
});

test("any rate may be agreed", () => {
  const s = deal(setup("west", "north"), "west", "north", { give: { horses: 100 }, get: { grain: 1 } });
  assert.equal(Object.keys(s.shipments).length, 2);
});

test("one jump gives the same as many small steps", () => {
  const s = deal(setup("west", "north"), "west", "north", { give: { iron: 2 }, get: { gold: 3 }, days: 3 });
  let steps = s;
  for (let h = 1; h <= 100; h++) steps = engine.advanceTo(steps, hours(h));
  assert.deepEqual(steps, engine.advanceTo(s, hours(100)));
});
