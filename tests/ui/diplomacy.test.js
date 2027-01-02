// The Diplomacy and Trade pages (M10, D-145): what they say, and the orders of their buttons. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, hours, visibleState } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { callForecasts } from "../../bots/calls.js";
import { friendlyOrders } from "../../host/friendlyBots.js";
import { alertsInfo } from "../../ui/panels/alerts.js";
import { diplomacyHtml, diplomacyInfo } from "../../ui/panels/diplomacy.js";
import { answersDue, dealHtml, fairnessHtml, waitingInfo } from "../../ui/panels/offers.js";
import { pageTabsHtml, pressRealm, REALM_PAGES } from "../../ui/panels/realmPages.js";
import { newDraft, offerOnTable, tradeHtml, tradeInfo } from "../../ui/panels/trade.js";
import { noticeFor, NOTICE_TYPES } from "../../ui/notifications/rules.js";
import { pickToasts } from "../../ui/notifications/view.js";
import { createSelection } from "../../ui/selection.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const scenario = structuredClone(files.scenario);
const [west, east] = scenario.realms;
delete east.moraleOverrides;
scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern <Realm>" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
scenario.provinces.prov_greenwood = { owner: "north", fortLevel: 1, capital: true };
scenario.provinces.prov_highcrag = { owner: "south", fortLevel: 0, capital: true };
scenario.startingWars = [];
scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [{ a: "west", b: "north", value: 2, reason: "old friends" }] };
const world = buildWorld(rules, files.map, scenario);
const engine = createEngine(rules, { world });

function game(...allies) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: ["west", "east", "north", "south"].map((r) => ({ id: `p_${r}`, realmId: r })) }));
  s.armies = {};
  if (allies.length) ally(s, ...allies);
  for (const r of Object.values(s.realms)) r.resources = { gold: 5000, grain: 5000, timber: 5000, iron: 5000, horses: 5000, manpower: 0 };
  return s;
}
const send = (s, realm, type, payload) => { const r = engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time); assert.ok(r.ok, r.reason); return r.state; };
const ctx = (s, realm = "west") => ({ world, engine, playerId: `p_${realm}`, state: visibleState(rules, world, s, `p_${realm}`) });
const dip = (s, v = {}, realm = "west") => diplomacyHtml(diplomacyInfo(ctx(s, realm)), v);
const trade = (s, draft = newDraft(), v = {}) => tradeHtml(tradeInfo(ctx(s), draft), v);
/** Press a button for real: its order goes to the engine. */
function presser(s, realm = "west") {
  const o = { selection: createSelection(), sent: [], pages: [], get state() { return s; } };
  const orders = { clearNotice() {}, give: (x) => { o.sent.push(x); const r = engine.applyOrder(s, order(`p_${realm}`, x.type, x.payload), s.time); o.why = r.reason; if (r.ok) s = r.state; return Promise.resolve(r.ok); } };
  o.press = (dataset) => pressRealm({ dataset, hasAttribute: () => false }, { selection: o.selection, orders, ctx: () => ctx(s, realm), refresh() {}, openPage: (p) => o.pages.push(p) });
  return o;
}

test("every other realm is listed with status and trust; names are escaped", () => {
  const html = dip(game());
  assert.equal(html.match(/class="realm-row"/g).length, 3);
  assert.match(html, /Northern &lt;Realm&gt;<\/strong><\/span><span class="row-trust[^>]*>.*?Trust <\/span>60</, "old friends trust more");
  assert.match(html, /None\. Up to 3 realms can ally[\s\S]*data-hint="Allies share sight and supply/);
  const open = dip(game(), { realm: "north" });
  assert.match(open, /60 with you: an old friendship/);
  assert.match(open, /data-dip="ProposeAlliance:north">/);
  assert.match(open, /data-dip="ask:DeclareWar:north">/);
});

test("war needs a second press, which says who will be called", () => {
  const p = presser(game("north", "east"));
  p.press({ dip: "open:north" });
  p.press({ dip: "DeclareWar:north" }); // without having been asked: nothing
  assert.equal(p.sent.length, 0);
  p.press({ dip: "ask:DeclareWar:north" });
  assert.match(dip(p.state, p.selection), /Declare war on Northern &lt;Realm&gt;\? It starts at once\.[^<]*will be called to its defence/);
  p.press({ dip: "DeclareWar:north" });
  assert.deepEqual(p.sent, [{ type: "DeclareWar", payload: { realmId: "north" }, section: "diplomacy" }]);
  assert.match(dip(p.state, p.selection), /At war[\s\S]*data-dip="ProposePeace:north" data-hint="Peace brings a truce of \d+ hours[^"]*">Offer peace</);
});

test("an offer waits with both; accepting it makes the alliance", () => {
  const p = presser(game());
  p.press({ dip: "ProposeAlliance:north" });
  assert.match(dip(p.state), /An alliance<\/strong> offered to Northern[\s\S]*Take it back/);
  const n = ctx(p.state, "north");
  assert.equal(answersDue(waitingInfo(n)), 1);
  assert.match(pageTabsHtml(REALM_PAGES, "court", n), /tab-count" aria-label="1 waiting">1</);
  assert.ok(alertsInfo(n, () => false).some((a) => a.id === "offers"));
  const q = presser(p.state, "north");
  q.press({ dip: dip(p.state, {}, "north").match(/data-dip="(AcceptAlliance:[^"]+)"/)[1] });
  assert.match(dip(q.state), /Your alliance <span class="muted">2 of 3/);
  assert.equal(waitingInfo(ctx(q.state)).offers.length, 0);
});

test("an offer of alliance says who else is in it and whom they fight (D-316)", () => {
  const s = send(send(game("north", "south"), "east", "DeclareWar", { realmId: "south" }), "north", "ProposeAlliance", { realmId: "west" });
  assert.match(dip(s), /You would be allied with Southern Realm too\. They fight [^.]+/);
  const [o] = waitingInfo(ctx(s)).offers;
  assert.equal(o.ties.foes.length, 1);
  assert.match(dip(send(game(), "north", "ProposeAlliance", { realmId: "west" })), /At war with nobody\./);
  assert.equal(waitingInfo(ctx(s, "north")).offers[0].ties, null, "the one who offers knows");
});

test("alliances of faraway realms get no card, only a line in the news (D-316)", () => {
  const w = structuredClone(world);
  const formed = (members, s = game(), type = "AllianceFormed", extra = {}) => noticeFor({ id: "e", type, time: 0, payload: { members, ...extra } }, { world: w, rules, realmId: "west", state: s });
  for (const p of Object.values(w.provinces)) p.neighbors = [];
  assert.equal(formed(["east", "south"]).quiet, true);
  assert.equal(formed(["west", "south"]).quiet, undefined, "one's own");
  assert.equal(formed(["north", "south"], game("west", "north"), "AllianceJoined", { realm: "south" }).quiet, undefined, "one's ally's");
  assert.deepEqual(pickToasts([formed(["east", "south"])]), []);
  assert.equal(noticeFor({ id: "e", type: "AllianceFormed", time: 0, payload: { members: ["north", "south"] } }, { world, rules, realmId: "west", state: game() }).quiet, undefined, "a neighbour");
});

test("a call to arms: what each answer means, and joining", () => {
  const s = send(game("west", "north"), "east", "DeclareWar", { realmId: "north" });
  const html = dip(s);
  assert.match(html, /Call to arms[\s\S]*has attacked your ally Northern &lt;Realm&gt;[\s\S]*\+10 trust[\s\S]*−15 trust/);
  assert.equal(alertsInfo(ctx(s), () => false).find((a) => a.id === "calls").urgent, true);
  const p = presser(s);
  p.press({ dip: html.match(/data-dip="(AnswerCallToArms:[^"]+:yes)"/)[1] });
  assert.deepEqual(p.sent[0].payload.accept, true);
  assert.equal(waitingInfo(ctx(p.state)).calls.length, 0);
  assert.match(dip(p.state, { realm: "east" }), /class="btn "[^>]*>Offer peace for all allies[\s\S]*class="btn btn-secondary"[^>]*>Offer peace, only you[\s\S]*costs 10 trust/);
});

test("calling an ally into a war of one's own", () => {
  const p = presser(send(game("west", "north"), "west", "DeclareWar", { realmId: "east" }));
  assert.match(dip(p.state, { realm: "east" }), /data-dip="CallToArms:north:east">Call Northern/);
  p.press({ dip: "CallToArms:north:east" });
  assert.match(dip(p.state), /is called to arms against/);
});

test("before a call to arms it says whether a bot ally will come, and why (D-337)", () => {
  const told = (s) => { const c = ctx(s); return diplomacyHtml(diplomacyInfo({ ...c, state: { ...c.state, callForecasts: callForecasts({ rules, world, state: c.state, realmId: "west" }) } }), { realm: "east" }); };
  const s = send(game("west", "north"), "west", "DeclareWar", { realmId: "east" });
  assert.doesNotMatch(told(s), /call-forecast/, "an ally no bot runs");
  for (const p of Object.values(s.players)) if (p.realmId !== "west") p.kind = "bot";
  assert.match(told(s), /<p class="call-forecast (good|muted|warn)">Northern[^<]* (will probably come|may or may not come|will probably stay out): [^<]+\.<\/p>/);
  const busy = structuredClone(s);
  for (const foe of ["south"]) busy.relations[["north", foe].sort().join("|")] = { status: "war", since: 0, attacker: foe };
  assert.match(told(busy), /will probably stay out: it has a war of its own/);
});

test("leaving warns, and warns louder when it breaks an oath", () => {
  const s = game("west", "north");
  assert.doesNotMatch(dip(s, { confirm: "LeaveAlliance" }), /breaks your oath/);
  assert.match(dip(send(s, "east", "DeclareWar", { realmId: "north" }), { confirm: "LeaveAlliance" }), /breaks your oath and costs 30 trust/);
});

test("no allies: no trade, but the way to find one", () => {
  assert.match(trade(game()), /Only allies trade[\s\S]*data-dip="page:diplomacy"/);
  assert.equal(offerOnTable(ctx(game()), newDraft()), null);
});

test("the builder starts with a fair swap, shows route and losses, and sends what it shows", () => {
  const p = presser(game("west", "north"));
  p.press({ dip: "trade:north" });
  assert.deepEqual(p.pages, ["trade"]);
  const t = offerOnTable(ctx(p.state), p.selection.trade);
  assert.notEqual(t.give, t.get);
  assert.match(fairnessHtml(t.fairness), /A fair deal/);
  assert.match(trade(p.state, p.selection.trade), /\d+ km · <strong>[\d.]+% lost<\/strong>[\s\S]*data-hint="By land/);
  for (const x of ["give:gold", "get:iron", "giveN:100", "giveN:10"]) p.press({ trade: x });
  p.press({ trade: "send" });
  assert.equal(p.why, undefined);
  assert.deepEqual(p.sent.at(-1).payload.give, { gold: 210 });
  assert.match(trade(p.state, p.selection.trade), /A trade<\/strong> offered to[\s\S]*You give [\s\S]*210<span class="sr-only"> gold<\/span>[\s\S]*, get [\s\S]*\d+<span class="sr-only"> iron/);
});

test("the same goods never go both ways, amounts stay above zero, and a gift asks nothing", () => {
  const p = presser(game("west", "north"));
  const now = () => offerOnTable(ctx(p.state), p.selection.trade);
  p.press({ trade: "give:iron" });
  p.press({ trade: "get:iron" });
  assert.equal(now().get, "iron");
  assert.notEqual(now().give, "iron");
  p.press({ trade: "give:iron" });
  assert.notEqual(now().get, "iron");
  p.press({ trade: "giveN:-100" });
  p.press({ trade: "giveN:-100" });
  assert.equal(now().giveN, 1);
  p.press({ trade: "get:" });
  p.press({ trade: "give:gold" });
  assert.deepEqual([now().get, now().payload], ["", { realmId: "north", give: { gold: 100 } }]);
  p.press({ trade: "send" });
  assert.match(trade(p.state, p.selection.trade), /On the way[\s\S]*\d+<span class="sr-only"> gold<\/span><\/span> to Northern/);
});

test("the Trade page names what is in the way: a town under siege (D-346)", () => {
  const p = presser(game("west", "north"));
  p.press({ trade: "kind:contract" });
  p.press({ trade: "send" });
  const s = structuredClone(send(p.state, "north", "AcceptTrade", { proposalId: Object.keys(p.state.proposals)[0] }));
  const capital = s.realms.north.capital, name = world.provinces[capital].name;
  s.provinces[capital].occupation = { realm: "south", since: s.time, holdSince: null };
  Object.values(s.trades)[0].suspended = s.time;
  const html = trade(s, p.selection.trade);
  assert.match(html, new RegExp(`No open route to [^<:]+: ${name} is under siege`));
  assert.match(html, new RegExp(`Suspended: no open route: ${name} is under siege`));
});

test("contracts: days, what is running, suspended when the route is cut, and ending one", () => {
  const p = presser(game("west", "north"));
  p.press({ trade: "kind:contract" });
  p.press({ trade: "days:1" });
  assert.match(trade(p.state, p.selection.trade), /<strong>5 days<\/strong>[\s\S]*Goods leave every 6 hours[\s\S]*earns you both 3 trust/);
  p.press({ trade: "send" });
  assert.equal(p.why, undefined);
  let s = send(p.state, "north", "AcceptTrade", { proposalId: Object.keys(p.state.proposals)[0] });
  assert.match(trade(s), /Contracts<\/h3>[\s\S]* to go<\/span>[\s\S]*You give [\s\S]*\/h/);
  s = structuredClone(s);
  s.realms.west.capital = null; // no way without a capital
  s = engine.advanceTo(s, s.time + hours(7));
  assert.equal(Object.values(s.trades)[0].suspended !== null, true);
  assert.match(trade(s), /Suspended: no open route/);
  assert.ok(alertsInfo(ctx(s), () => false).some((a) => a.id === "cut"));
  const q = presser(s);
  q.press({ trade: trade(s).match(/data-trade="(CancelTrade:[^"]+)"/)[1] });
  assert.equal(Object.keys(q.state.trades).length, 0);
});

test("an incoming trade offer under fog: worded from the player's side; a partner without the goods is found out on accepting", () => {
  let s = send(game("west", "north"), "north", "ProposeTrade", { realmId: "west", give: { iron: 100 }, get: { gold: 900 } });
  assert.match(trade(s), /offers a trade[\s\S]*You give [\s\S]*900<span class="sr-only"> gold[\s\S]*100<span class="sr-only"> iron[\s\S]*Bad for you[\s\S]*data-dip="AcceptTrade:[^"]+">Accept/);
  s = structuredClone(s);
  s.realms.north.resources.iron = 0;
  const p = presser(s);
  p.press({ dip: trade(s).match(/data-dip="(AcceptTrade:[^"]+)"/)[1] });
  assert.match(p.why, /doesn't have the goods/);
  s.realms.west.resources.gold = 0;
  assert.match(trade(s), /Not enough gold[\s\S]*AcceptTrade:[^"]+" disabled/);
});

test("deals in words", () => {
  assert.match(dealHtml({ give: { gold: 1200 }, get: { iron: 3.5 }, days: 1 }), /^You give .*1,200<span class="sr-only"> gold<\/span><\/span>\/h, get .*3\.5<span class="sr-only"> iron<\/span><\/span>\/h <span class="muted">for 1 day</);
  assert.match(dealHtml({ give: {}, get: { grain: 10 }, days: 0 }), /^A gift: you get .*10<span class="sr-only"> grain</);
  assert.match(fairnessHtml(1.2), /Good for you: 20% above/);
  assert.match(fairnessHtml(0.5), /Bad for you: 50% below/);
  assert.equal(fairnessHtml(null), "");
});

test("notices: war on you stops the clock, others' wars don't; offers open their page", () => {
  const see = (type, payload) => noticeFor({ id: "e", type, time: 0, payload }, { world, rules, realmId: "west" });
  const war = see("WarDeclared", { a: "east", b: "west", cause: "declared" });
  assert.deepEqual([war.level, war.pause, war.go], ["urgent", true, "diplomacy"]);
  assert.equal(see("WarDeclared", { a: "east", b: "south", cause: "declared" }).pause, false);
  assert.equal(see("CalledToArms", { from: "north", to: "west", enemy: "east", defensive: true }).pause, true);
  assert.equal(see("ProposalMade", { kind: "trade", from: "north", to: "west" }).go, "trade");
  assert.equal(see("ProposalMade", { kind: "trade", from: "west", to: "north" }), null);
  assert.equal(see("TradeSuspended", { from: "north", to: "south" }), null);
  assert.ok(NOTICE_TYPES.includes("TradeEnded"));
});

test("friendly bots (debug) say yes to everything sent to them, and only to that", () => {
  let s = send(game(), "west", "ProposeAlliance", { realmId: "north" });
  assert.deepEqual(friendlyOrders(s, "p_north").map((o) => o.type), ["AcceptAlliance"]);
  assert.deepEqual(friendlyOrders(s, "p_east"), []);
  s = send(game(), "north", "ProposeAlliance", { realmId: "west" });
  assert.deepEqual(friendlyOrders(s, "p_north"), [], "not to its own offer");
});
