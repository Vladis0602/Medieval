// The advisor (X5, D-258): what a bot would do in the player's place, in plain words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { ADVICE_MAX, adviceList } from "../../ui/advice.js";
import { roundedDown } from "../../ui/format.js";
import { alertsHtml, alertsInfo } from "../../ui/panels/alerts.js";
import { advisorHtml } from "../../ui/panels/advisor.js";
import { rules } from "../helpers.js";

const files = await loadMapFiles("europe_full", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const newGame = (realmId = "hungary") => engine.createGame({ gameSeed: 5, players: [{ id: "p", realmId }] });
const ctxOf = (state) => ({ world, engine, state: engine.visibleState(state, "p"), playerId: "p" });
const say = (type, payload, why, state = newGame()) => adviceList([{ type, payload, why }], [], ctxOf(state))[0];

test("a new match: a few different things, each with a reason and a way there", () => {
  const host = createPlayerHost({ engine, state: newGame(), playerId: "p", now: () => 0 });
  const thoughts = host.advise(), ctx = ctxOf(newGame());
  const list = adviceList(thoughts, alertsInfo(ctx, () => false), ctx);
  assert.equal(list.length, ADVICE_MAX);
  assert.deepEqual(list.map((a) => a.go.kind), ["army", "army", "build"]);
  assert.match(list[0].title, /^Give the Army of Esztergom a commander$/);
  assert.match(list[1].title, /^Send the Army of Esztergom to Bosnia$/);
  for (const a of list) assert.match(a.text, /^[A-Z].*\.$/);
  assert.deepEqual(host.advise(), thoughts, "asking changes nothing");
});

test("the player's bot orders nothing: only advise() asks it", () => {
  const host = createPlayerHost({ engine, state: newGame(), playerId: "p", now: () => 0 });
  const before = host.getState();
  host.advise();
  assert.equal(host.getState(), before);
});

test("no advice while a steward rules or when the match is over", () => {
  for (const change of [(s) => { s.players.p.steward = { personality: "default" }; }, (s) => { s.result = { reason: "yearEnd", winners: ["france"] }; }]) {
    const s = structuredClone(newGame());
    change(s);
    assert.deepEqual(createPlayerHost({ engine, state: s, playerId: "p", now: () => 0 }).advise(), []);
  }
});

test("a bot's shorthand becomes plain words", () => {
  const build = say("Build", { provinceId: "prov_esztergom", building: "archery_range" }, "Archery Range 2 in Esztergom: needed for Crossbowmen");
  assert.deepEqual([build.title, build.text], ["Improve Archery Range in Esztergom to level 2", "Needed for Crossbowmen."]);
  assert.equal(say("Build", { provinceId: "prov_great_plain", building: "church" }, "Church 1 in Great Plain repays its cost in about 80 h, the soonest of 23 we can afford").text,
    "It earns its cost back in about 3 days, sooner than anything else we can afford.");
  assert.equal(say("ProposeAlliance", { realmId: "scotland" }, "Kingdom of Scotland would suit us best as an ally: our rulers get on well, we both border Kingdom of England").text, "Our rulers get on well, we both border England.");
  assert.equal(say("ProposeTrade", { realmId: "france", give: { iron: 0.39 }, get: { gold: 1.23 }, days: 4 }, "…").text, "We lack gold and have iron to spare. A fair offer: our 0.4 iron for 1.2 gold an hour, for 4 days.");
  assert.equal(say("Assault", { armyId: "army_6" }, "Storm Gotland: it costs us about 3% of our strength, against 1 more hours of siege").text, "It costs us about 3% of our strength, against 1 more hour of siege.");
  assert.equal(say("Disband", { armyId: "army_6" }, "It is autumn and no enemy is in our land: the levies go home to work the land").text, "It is autumn and no enemy is in our land.");
  assert.equal(say("Build", { provinceId: "prov_nyitra", building: "fortifications" }, "Motte-and-Bailey in Nyitra: it holds the way in from Lombard League").text, "It holds the way in from the Lombard League.");
  assert.match(say("AcceptAlliance", { proposalId: "gone" }, "Alliance with Kingdom of France: we are old friends").title, /another realm/, "an offer that is gone doesn't break it");
});

test("what presses comes first, one of a kind before a second one", () => {
  const ctx = ctxOf(newGame());
  const b = (pid) => ({ type: "Build", payload: { provinceId: pid, building: "church" }, why: `Church 1 in ${world.provinces[pid].name}: good` });
  const attacked = { id: "attacked", glyph: "swords", urgent: true, title: "Your land is under attack", cases: [{ kind: "overview", id: "prov_nyitra", name: "Nyitra" }] };
  const list = adviceList([b("prov_nyitra"), b("prov_esztergom"), { type: "SetTaxes", payload: { level: "high" }, why: "High taxes: the war needs gold" }], [attacked], ctx);
  assert.deepEqual(list.map((a) => a.title), ["Your land is under attack", "Build Church in Nyitra", "Set taxes to high"]);
  assert.match(list[0].text, /^Nyitra\. Look who is coming/);
  assert.equal(adviceList([b("prov_nyitra"), b("prov_esztergom")], [], ctx).length, 2);
  assert.deepEqual(adviceList([{ type: "SetStandingOrder", payload: {}, why: "x" }], [], ctx), [], "small steps stay unsaid");
});

test("a hungry army is told to move on, but not while it marches or starves out a fort", () => {
  const s = structuredClone(ctxOf(newGame()).state), id = Object.keys(s.armies).find((a) => s.armies[a].owner === "hungary" && s.armies[a].role === "field");
  const alert = { id: "hungry", glyph: "granary", urgent: false, title: "Armies short of supplies", cases: [{ kind: "army", id, name: "Army" }] };
  const told = (change) => { const c = structuredClone(s); change(c); return adviceList([], [alert], { world, engine, state: c, playerId: "p" }).length; };
  assert.equal(told(() => {}), 1);
  assert.equal(told((c) => { c.armies[id].move = { path: [] }; }), 0);
  assert.equal(told((c) => { c.armies[id].location = "prov_bosnia"; Object.assign(c.provinces.prov_bosnia, { food: 1, occupation: { realm: "hungary", since: 0, holdSince: null } }); }), 0);
});

test("every order a bot can give has a title, for every realm", () => {
  const bots = createBots(engine);
  for (const realmId of world.realmIds.filter((id) => !world.realms[id].minor)) {
    const s = newGame(realmId), list = adviceList(bots.think(s, "p"), [], ctxOf(s));
    assert.ok(list.length > 0, realmId);
    for (const a of list) assert.doesNotMatch(`${a.title} ${a.text}`, /undefined|NaN|\bh\b|prov_|army_/);
  }
});

test("the window and its button", () => {
  assert.match(advisorHtml(null), /thinking/);
  assert.match(advisorHtml([]), /Nothing better to do/);
  assert.match(advisorHtml([{ id: "a", icon: "build", title: "Build <b>", text: "Good.", go: { kind: "build", id: "x" } }]), /Build &lt;b&gt;[\s\S]*data-advice="0"/);
  assert.match(alertsHtml([], true), /data-ask/);
  assert.equal(alertsHtml([]), "");
});

test("a remainder of rounding below nothing reads 0, not -1", () => {
  assert.equal(roundedDown(-2.2e-16), "0");
  assert.equal(roundedDown(3.9), "3");
  assert.equal(roundedDown(-0.5), "-1");
});

test("gold nobody uses: the advisor says so and what it buys (D-316)", () => {
  const s = newGame();
  const gold = (state) => adviceList([], [], ctxOf(state)).find((a) => a.id === "gold");
  assert.equal(gold(s), undefined, "what every realm begins with is no hoard");
  s.realms.hungary.resources.gold = 9000;
  const a = gold(s);
  assert.match(a.text, /^You have 9,000 gold, and it grows by \d+ an hour\. /);
  assert.equal(a.go.kind, "works");
  for (const p of Object.values(s.provinces)) if (p.owner === "hungary") p.buildings = {};
  assert.match(gold(s).text, /build .+ \d first\.$/);
  assert.match(gold(s).go.id, /^recruit:/);
});

test("the hint of the moment leads, and the advisor doesn't say the same otherwise (D-321)", () => {
  const ctx = ctxOf(newGame()), march = { id: "march", title: "Take new land", text: "Cumania is independent.", go: { kind: "army", id: "army_1" } };
  const thoughts = [{ type: "Move", payload: { armyId: "army_1", provinceId: "prov_bosnia" }, why: "x: y" }, { type: "SetTaxes", payload: { level: "high" }, why: "High taxes: the war needs gold" }];
  const attacked = { id: "attacked", glyph: "swords", urgent: true, title: "Your land is under attack", cases: [{ kind: "overview", id: "prov_nyitra", name: "Nyitra" }] };
  assert.deepEqual(adviceList(thoughts, [attacked], ctx, march).map((a) => a.title), ["Your land is under attack", "Take new land", "Set taxes to high"]);
  const build = { type: "Build", payload: { provinceId: "prov_nyitra", building: "church" }, why: "Church 1 in Nyitra: good" }, general = { id: "build", title: "Build something", text: "Open the Build tab.", go: { kind: "build", id: "prov_esztergom" } };
  assert.equal(adviceList([...thoughts, build], [], ctx, general)[0].title, "Build Church in Nyitra", "a general hint gives way to one that names the place");
  assert.equal(adviceList(thoughts, [], ctx, general)[0].title, "Build something");
  assert.equal(adviceList(thoughts, [], ctx, { id: "start", title: "Your first realm", text: "", go: null }).length, 2, "a hint that asks for nothing stays on its card");
});
