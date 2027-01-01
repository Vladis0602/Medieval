// How bots end wars (M11, D-159).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, days, hours } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { diplomat } from "../../bots/diplomat.js";
import { peace, peaceAgainAt, peaceWish } from "../../bots/peace.js";
import { personalityOf } from "../../bots/personality.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const P = rules.data.bots.global.peace;

/** Four realms on five provinces; west and east are at war. */
function make(personality = {}) {
  const scenario = structuredClone(files.scenario);
  const [west, east] = scenario.realms;
  delete east.moraleOverrides;
  scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
  for (const r of scenario.realms) r.botPersonality = personality[r.id] ?? "default";
  scenario.provinces.prov_greenwood = { owner: "north", fortLevel: 1, capital: true };
  scenario.provinces.prov_highcrag = { owner: "south", fortLevel: 0, capital: true };
  scenario.startingWars = [];
  scenario.minors.garrisons = {};
  scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [] };
  return createEngine(rules, { world: buildWorld(rules, files.map, scenario) });
}
const start = (engine) => { const s = structuredClone(engine.createGame({ gameSeed: 5, players: [] })); war(s, "west", "east"); return s; };
const think = (engine, s, realm, behaviour = peace) => createBots(engine, { behaviours: [behaviour] }).think(s, `bot_${realm}`);
const wish = (engine, s, realm, enemy, o) => { let x; think(engine, s, realm, (bot) => { x = peaceWish(bot, enemy, o); return []; }); return x; };
const send = (engine, s, realm, type, payload) => { const r = engine.applyOrder(s, order(`bot_${realm}`, type, payload, s.time), s.time); assert.ok(r.ok, `${type}: ${r.reason}`); return structuredClone(r.state); };
const war = (s, a, b) => { s.relations[[a, b].sort().join("|")] = { status: "war", since: s.time, attacker: a }; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/** East took fenmoor from west (or the other way round) at the start of the war. */
function taken(s, from, to) {
  s.provinces.prov_fenmoor.owner = to;
  s.events.push({ id: "event_x", time: s.time, type: "ProvinceCaptured", payload: { provinceId: "prov_fenmoor", from, to, armyIds: [] } });
}
/** The hour at which a realm looks at its diplomacy, some days on. */
const at = (s, day, realm) => { s.time = days(day) + hours({ west: 0, east: 6, north: 12, south: 18 }[realm]); return s; };

test("lost land and a stronger enemy make a realm want peace, won land and aggression don't", () => {
  const engine = make();
  const even = wish(engine, start(engine), "west", "east");
  const lost = start(engine); taken(lost, "west", "east");
  const won = start(engine); taken(won, "east", "west");
  const [l, w] = [wish(engine, lost, "west", "east"), wish(engine, won, "west", "east")];
  assert.ok(l.score > even.score && even.score > w.score);
  assert.equal(l.reasons[0], "we have lost 1 province");
  assert.ok(w.against.includes("we are winning land"));
  const old = structuredClone(lost);
  old.relations["east|west"].since = old.time + 1;
  assert.ok(wish(engine, old, "west", "east").score < l.score, "what an earlier war cost doesn't count");
  const bold = make({ west: "aggressive_cavalry" });
  near(even.score - wish(bold, start(bold), "west", "east").score, P.aggression * (0.8 - 0.5));
});

test("a war that leads nowhere, other wars and unpaid men speak for peace; a siege of ours against", () => {
  const engine = make();
  const s = start(engine);
  const score = (change) => { const x = structuredClone(s); change(x); return wish(engine, x, "west", "east").score; };
  const base = score(() => {});
  near(score((x) => { x.time += days(4); }) - base, 4 * P.perQuietDay);
  near(score((x) => { x.time += days(20); }) - base, P.quietDaysMost * P.perQuietDay);
  near(score((x) => war(x, "west", "south")) - base, P.perWar);
  near(score((x) => { x.realms.west.upkeepUnpaid = true; }) - base, P.broke);
  const siege = structuredClone(s);
  const army = Object.values(siege.armies).find((a) => a.owner === "west" && a.role === "field");
  army.location = "prov_ironhold";
  const without = wish(engine, siege, "west", "east").score;
  siege.provinces.prov_ironhold.occupation = { realm: "west", since: 0 };
  near(wish(engine, siege, "west", "east").score - without, -P.siege);
});

test("the loser asks once a day, at his hour, and not again right after a refusal", () => {
  const engine = make();
  const s = at(start(engine), 6, "west"); taken(s, "west", "east");
  s.relations["east|west"].since = 0;
  const [t] = think(engine, s, "west");
  assert.deepEqual([t.type, t.payload], ["ProposePeace", { realmId: "east", alliance: false }]);
  assert.match(t.why, /for peace: we have lost 1 province/);
  assert.deepEqual(think(engine, { ...s, time: s.time + hours(1) }, "west"), []);
  let r = send(engine, s, "west", "ProposePeace", t.payload);
  r = send(engine, r, "east", "DeclineProposal", { proposalId: Object.keys(r.proposals)[0] });
  assert.deepEqual(think(engine, { ...r, time: r.time + days(P.againAfterDays - 1) }, "west"), []);
  assert.equal(think(engine, { ...r, time: r.time + days(P.againAfterDays) }, "west").length, 1);
});

test("each refusal doubles the wait until the next offer, until land changes hands (D-337)", () => {
  const engine = make();
  const s = start(engine);
  const again = () => { let x; think(engine, s, "west", (bot) => { x = peaceAgainAt(bot, "east"); return []; }); return x; };
  const close = (day, reason = "refused") => { s.time = days(day); s.events.push({ id: `event_${day}`, time: s.time, type: "ProposalClosed", payload: { kind: "peace", from: "west", to: "east", reason } }); };
  assert.equal(again(), -Infinity, "never asked");
  const waits = [2, 5, 10].map((day) => { close(day); return again() - s.time; });
  assert.deepEqual(waits, [1, 2, 4].map((n) => days(n * P.againAfterDays)));
  close(11, "withdrawn");
  assert.equal(again(), days(10 + 4 * P.againAfterDays), "taking an offer back is no refusal");
  s.time = days(12);
  taken(s, "west", "east");
  assert.equal(again(), days(10 + P.againAfterDays), "the war has changed");
});

test("an offer is answered at once: no from the winner, yes from one who gained nothing and is worn out, and peace holds", () => {
  const engine = make();
  const s = start(engine); s.time = days(8); taken(s, "west", "east");
  let r = send(engine, s, "west", "ProposePeace", { realmId: "east", alliance: false });
  const [no] = think(engine, r, "east");
  assert.equal(no.type, "DeclineProposal");
  assert.match(no.why, /^No peace with/);
  r.realms.east.upkeepUnpaid = true;
  war(r, "south", "east"); war(r, "north", "east");
  r.events = r.events.filter((e) => e.type !== "ProvinceCaptured");
  const yes = think(engine, r, "east").find((x) => x.type === "AcceptPeace");
  assert.ok(yes, "tired, broke and with two more wars");
  r = send(engine, r, "east", yes.type, yes.payload);
  assert.equal(r.relations["east|west"].status, "truce");
  assert.deepEqual(think(engine, r, "west"), []);
});

test("with allies in the war the offer is for all of them; a separate one is a matter of honour", () => {
  const engine = make({ west: "defensive" });
  const s = at(start(engine), 6, "west"); taken(s, "west", "east");
  s.relations["east|west"].since = 0;
  ally(s, "west", "north");
  assert.equal(think(engine, s, "west")[0].payload.alliance, false, "the ally has no part in this war");
  war(s, "north", "east");
  assert.equal(think(engine, s, "west")[0].payload.alliance, true);
  near(wish(engine, s, "west", "east").score - wish(engine, s, "west", "east", { alliance: false }).score, P.separate * 0.8);
});

test("who wants peace calls no allies into the war", () => {
  const engine = make();
  const s = at(start(engine), 1, "west");
  ally(s, "west", "south");
  s.provinces.prov_highcrag.owner = "south";
  const calls = (x) => think(engine, x, "west", diplomat).filter((t) => t.type === "CallToArms").length;
  assert.equal(calls(s), 1);
  taken(s, "west", "east");
  s.realms.west.upkeepUnpaid = true;
  war(s, "west", "north");
  assert.equal(calls(s), 0);
});

test("without a personality of its own a realm takes its culture's; every culture with names has one", () => {
  const { byCulture, personalities } = rules.data.bots;
  assert.deepEqual(Object.keys(rules.data.names.cultures).filter((c) => !Object.hasOwn(personalities, byCulture[c])), []);
  const id = (realm) => personalityOf(rules, { realms: { x: realm } }, "x").id;
  assert.equal(id({ culture: "nordic", botPersonality: null }), "raider");
  assert.equal(id({ culture: "nordic", botPersonality: "defensive" }), "defensive");
  assert.equal(id({ culture: "nordic", botPersonality: "default" }), "default");
  assert.equal(id({ culture: "unheard_of", botPersonality: null }), "default");
});
