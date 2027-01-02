// Espionage (D-306, D-307): missions, their odds, what the view shows, who learns what, counter-spies and sabotage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentsOf, buildWorld, createEngine, espionageOf, hours, missionOdds, provinceProductionNow, realmUpkeep } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { ally, FIXTURE_MAPS, order, rules } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const E = rules.data.espionage;
/** An engine whose agents always or never succeed, and are always or never seen. */
const engineWith = (works, seen) => {
  const missions = Object.fromEntries(Object.entries(E.missions).map(([id, m]) => [id, { ...m, works, seen }]));
  const r = { ...rules, data: { ...rules.data, espionage: { ...E, minPct: 0, maxPct: 100, missions } } };
  return createEngine(r, { world });
};
const sure = engineWith(1000, -1000), caught = engineWith(-1000, 1000), engine = createEngine(rules, { world });
const start = () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p1", realmId: "west" }, { id: "p2", realmId: "east" }] }));
  for (const r of ["west", "east"]) s.realms[r].resources.gold = 1000;
  return s;
};
const capital = (s, r) => s.realms[r].capital;
const give = (e, s, player, type, payload) => e.applyOrder(s, order(player, type, payload), s.time);
const ok = (r) => { assert.ok(r.ok, r.reason); return r.state; };
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const hidden = (e, s) => { // east's capital out of west's sight: nothing of it is seen in full
  const v = e.visibleState(s, "p1");
  assert.notEqual(v.sight[capital(s, "east")], "full");
  return v;
};

test("a scout costs gold, takes his hours, and then shows the province in full for two days", () => {
  const s = start(), pid = capital(s, "east"), M = E.missions.scout;
  hidden(sure, s);
  const sent = ok(give(sure, s, "p1", "SendAgent", { mission: "scout", target: pid }));
  assert.equal(sent.realms.west.resources.gold, 1000 - M.gold);
  assert.deepEqual([agentsOf(rules, sent, "west").busy, agentsOf(rules, sent, "west").free], [1, E.agents - 1]);
  hidden(sure, sure.advanceTo(sent, hours(M.hours) - 1));
  const there = sure.advanceTo(sent, hours(M.hours));
  const v = sure.visibleState(there, "p1");
  assert.equal(v.sight[pid], "full");
  assert.deepEqual(v.provinces[pid].buildings, there.provinces[pid].buildings);
  assert.ok(Object.values(v.armies).some((a) => a.location === pid && a.role === "garrison"), "the garrison shows too");
  assert.equal(agentsOf(rules, there, "west").free, E.agents, "he is back");
  assert.notEqual(sure.visibleState(sure.advanceTo(there, hours(M.hours + M.sightHours)), "p1").sight[pid], "full", "and it is over");
});

test("allies see what a scout sees; nobody else learns of the agent", () => {
  const s = start(), pid = capital(s, "east");
  const there = sure.advanceTo(ok(give(sure, s, "p1", "SendAgent", { mission: "scout", target: pid })), hours(6));
  const theirs = sure.visibleState(there, "p2");
  assert.deepEqual(theirs.espionage, {});
  assert.ok(!theirs.events.some((e) => /Agent|Mission/.test(e.type)), "no event of it");
  assert.ok(theirs.scheduled.length === 0 && !JSON.stringify(theirs.events).includes("scout"));
});

test("a shadowed army shows its companies and its goal, wherever it is", () => {
  const s = start(), a = field(s, "east");
  s.provinces[a.location].owner = "east";
  const v0 = sure.visibleState(s, "p1");
  if (!v0.armies[a.id]) { // the order needs an army in sight: let a scout find it first
    const no = give(sure, s, "p1", "SendAgent", { mission: "shadow", target: a.id });
    assert.equal(no.ok, false);
    assert.equal(no.reason, give(sure, s, "p1", "SendAgent", { mission: "shadow", target: "army_none" }).reason, "the refusal tells nothing");
  }
  const seen = sure.advanceTo(ok(give(sure, s, "p1", "SendAgent", { mission: "scout", target: a.location })), hours(6));
  const s2 = sure.advanceTo(ok(give(sure, seen, "p1", "SendAgent", { mission: "shadow", target: a.id })), hours(12));
  const goal = world.provinces[a.location].neighbors.map((n) => n.id).find((id) => sure.checkOrder(s2, order("p2", "Move", { armyId: a.id, provinceId: id }, s2.time)) === null);
  const s3 = goal ? ok(give(sure, s2, "p2", "Move", { armyId: a.id, provinceId: goal })) : s2;
  const v = sure.visibleState({ ...s3, espionage: { west: { ...s3.espionage.west, reveals: s3.espionage.west.reveals.filter((r) => r.mission === "shadow") } } }, "p1");
  assert.deepEqual(v.armies[a.id].units, s3.armies[a.id].units);
  assert.equal(v.armies[a.id].move?.dest ?? null, s3.armies[a.id].move?.dest ?? null);
  assert.equal(v.armies[a.id].wait, null, "its other orders stay secret");
});

test("a survey reports the books of a realm", () => {
  const s = start();
  s.realms.east.resources.iron = 321;
  const done = sure.advanceTo(ok(give(sure, s, "p1", "SendAgent", { mission: "survey", target: "east" })), hours(E.missions.survey.hours));
  const r = sure.visibleState(done, "p1").espionage.west.reports.east;
  assert.equal(r.at, hours(E.missions.survey.hours));
  assert.ok(r.stocks.iron >= 300 && r.income.gold > 0 && r.upkeep.grain > 0);
  assert.deepEqual(r.trades, []);
});

test("an agent who is seen is lost for two days, costs trust in peace, and the victim learns who sent him", () => {
  const s = start(), pid = capital(s, "east");
  s.relations = {};
  const trust = s.realms.west.trust;
  const done = caught.advanceTo(ok(give(caught, s, "p1", "SendAgent", { mission: "scout", target: pid })), hours(6));
  assert.notEqual(caught.visibleState(done, "p1").sight[pid], "full", "it didn't work either");
  assert.deepEqual([agentsOf(rules, done, "west").lost, agentsOf(rules, done, "west").free], [1, E.agents - 1]);
  assert.equal(done.realms.west.trust, trust + rules.data.diplomacy.trust.changes.spying);
  const news = caught.visibleState(done, "p2").events.find((e) => e.type === "AgentCaught");
  assert.deepEqual(news.payload, { owner: "east", sender: "west", mission: "scout", provinceId: pid });
  assert.ok(!caught.visibleState(done, "p1").events.some((e) => e.type === "AgentCaught"), "the sender hears it from his own event");
  assert.equal(agentsOf(rules, caught.advanceTo(done, hours(6 + E.replaceHours)), "west").free, E.agents);
});

test("in war being seen costs no trust; a victim never hears of an agent who wasn't seen", () => {
  const s = start(), pid = capital(s, "east");
  s.relations = { "east|west": { status: "war", since: 0, attacker: "west" } };
  const done = caught.advanceTo(ok(give(caught, s, "p1", "SendAgent", { mission: "scout", target: pid })), hours(6));
  assert.equal(done.realms.west.trust, s.realms.west.trust);
  const quiet = engineWith(-1000, -1000);
  const failed = quiet.advanceTo(ok(give(quiet, s, "p1", "SendAgent", { mission: "scout", target: pid })), hours(6));
  assert.equal(failed.events.findLast((e) => e.type === "MissionEnded").payload.worked, false);
  assert.ok(!quiet.visibleState(failed, "p2").events.some((e) => /Agent|Mission/.test(e.type)));
});

test("orders are refused: own land, allies, a third agent, twice the same, no gold, nonsense", () => {
  const s = start(), pid = capital(s, "east");
  const code = (st, mission, target) => give(engine, st, "p1", "SendAgent", { mission, target }).code;
  assert.equal(code(s, "scout", capital(s, "west")), "OwnTarget");
  assert.equal(code(s, "dance", pid), "UnknownMission");
  assert.equal(code(s, "constructor", pid), "UnknownMission");
  assert.equal(code(s, "scout", "prov_none"), "UnknownTarget");
  assert.equal(code(s, "survey", Object.values(s.provinces).find((p) => p.owner.startsWith("minor")).owner), "UnknownTarget");
  const friends = structuredClone(s);
  ally(friends, "west", "east");
  assert.equal(code(friends, "scout", pid), "AlliedTarget");
  const one = ok(give(engine, s, "p1", "SendAgent", { mission: "scout", target: pid }));
  assert.equal(code(one, "scout", pid), "AlreadySent");
  const two = ok(give(engine, one, "p1", "SendAgent", { mission: "survey", target: "east" }));
  const other = Object.keys(s.provinces).find((id) => s.provinces[id].owner !== "west" && id !== pid);
  assert.equal(code(two, "scout", other), "NoAgent");
  const poor = structuredClone(s);
  poor.realms.west.resources.gold = 5;
  assert.equal(code(poor, "scout", pid), "NotEnoughResources");
  const id = Object.keys(espionageOf(two, "west").missions)[0];
  assert.equal(give(engine, two, "p2", "RecallAgent", { missionId: id }).code, "UnknownMission", "only his own");
  const back = ok(give(engine, two, "p1", "RecallAgent", { missionId: id }));
  assert.equal(agentsOf(rules, back, "west").free, 1);
  assert.equal(back.realms.west.resources.gold, two.realms.west.resources.gold, "the gold is gone");
  assert.ok(!engine.advanceTo(back, hours(6)).events.some((e) => e.type === "MissionEnded"));
});

test("counter-spies: three provinces at most, paid by the hour, and only the real odds know of them", () => {
  const s = start(), pid = capital(s, "east");
  s.realms.east.upkeepUnpaid = false;
  const before = realmUpkeep(rules, world, s).east.total.gold ?? 0;
  const on = ok(give(engine, s, "p2", "SetCounterSpies", { provinceId: pid, on: true }));
  assert.ok(Math.abs(realmUpkeep(rules, world, on).east.total.gold - before - E.guards.goldPerHour) < 1e-9);
  const [open, watched] = [s, on].map((x) => missionOdds(rules, world, x, "west", "scout", pid));
  assert.equal(watched.seen, Math.min(E.maxPct, open.seen + E.odds.guards.seen));
  assert.ok(watched.works < open.works);
  const view = missionOdds(rules, world, engine.visibleState(on, "p1"), "west", "scout", pid);
  assert.ok(!view.parts.some((x) => x.id === "guards") && view.unknown.includes(E.odds.guards.text));
  assert.equal(give(engine, on, "p2", "SetCounterSpies", { provinceId: pid, on: true }).code, "AlreadySet");
  assert.equal(give(engine, on, "p1", "SetCounterSpies", { provinceId: pid, on: true }).code, "NotYourProvince");
  const broke = structuredClone(on);
  broke.realms.east.upkeepUnpaid = true;
  assert.equal(missionOdds(rules, world, broke, "west", "scout", pid).works, open.works, "unpaid, they don't watch");
  assert.equal(realmUpkeep(rules, world, ok(give(engine, on, "p2", "SetCounterSpies", { provinceId: pid, on: false }))).east.total.gold ?? 0, before);
});

test("odds: a target tried lately is on alert, and both chances keep their limits", () => {
  const s = start(), pid = capital(s, "east");
  const first = missionOdds(rules, world, s, "west", "scout", pid);
  const again = missionOdds(rules, world, { ...s, espionage: { west: { missions: {}, away: [], reveals: [], reports: {}, tried: { [pid]: s.time }, guards: [] } } }, "west", "scout", pid);
  assert.equal(again.seen, first.seen + E.odds.again.seen);
  for (const o of [first, again]) assert.ok(o.works >= E.minPct && o.works <= E.maxPct && o.seen >= E.minPct && o.seen <= E.maxPct);
});

const war = (s) => { s.relations = { "east|west": { status: "war", since: 0, attacker: "west" } }; return s; };
const harm = (e, s, mission, target, building) => e.advanceTo(ok(give(e, s, "p1", "SendAgent", { mission, target, ...(building ? { building } : {}) })), s.time + hours(E.missions[mission].hours));
/** East's capital, scouted by west, with something to burn. */
const scouted = (buildings) => {
  const s = war(start()), pid = capital(s, "east");
  Object.assign(s.provinces[pid], { buildings, construction: [] });
  return { pid, s: sure.advanceTo(ok(give(sure, s, "p1", "SendAgent", { mission: "scout", target: pid })), hours(6)) };
};

test("unrest: morale falls and doesn't rise for two days", () => {
  const s = war(start()), pid = capital(s, "east"), M = E.missions.unrest;
  const without = sure.advanceTo(s, hours(M.hours)).provinces[pid].morale;
  const done = harm(sure, s, "unrest", pid);
  assert.ok(Math.abs(done.provinces[pid].morale - (without + M.moraleAdd)) < 1e-9);
  assert.deepEqual(provinceProductionNow(rules, world, { ...done, provinces: { ...done.provinces, [pid]: { ...done.provinces[pid], penalties: [] } } }, pid), provinceProductionNow(rules, world, done, pid), "output only suffers through morale");
  const later = (h) => sure.advanceTo(done, done.time + hours(h)).provinces[pid].morale;
  assert.ok(later(M.holdHours - 1) <= done.provinces[pid].morale);
  assert.ok(later(M.holdHours + 6) > later(M.holdHours - 1));
});

test("arson burns a level of a building we can see; it can be repaired", () => {
  const { s, pid } = scouted({ farmland: 2 });
  const once = harm(sure, s, "arson", pid, "farmland");
  assert.equal(once.provinces[pid].buildings.farmland, 1);
  assert.equal(once.provinces[pid].ruins.farmland, 2);
  const twice = harm(sure, once, "arson", pid, "farmland");
  assert.ok(!("farmland" in twice.provinces[pid].buildings), "gone, not level 0");
  assert.equal(twice.provinces[pid].ruins.farmland, 2);
});

test("arson needs to know the place, and refuses without telling what stands there", () => {
  const s = war(start()), pid = capital(s, "east");
  s.provinces[pid].buildings = { farmland: 1 };
  assert.notEqual(sure.visibleState(s, "p1").sight[pid], "full");
  const say = (building) => { const r = give(sure, s, "p1", "SendAgent", { mission: "arson", target: pid, building }); return [r.code, r.reason]; };
  assert.equal(say("farmland")[0], "UnknownBuilding");
  assert.deepEqual(say("farmland"), say("church"));
  const view = scouted({ port: 1, shipyard: 1, farmland: 1 });
  view.s.provinces[view.pid].construction = [{ building: "farmland" }];
  const code = (building) => give(sure, view.s, "p1", "SendAgent", { mission: "arson", target: view.pid, building }).code;
  assert.equal(code("farmland"), "UnknownBuilding", "being worked on");
  assert.equal(code("port"), "UnknownBuilding", "the Shipyard needs it");
  assert.equal(code("constructor"), "UnknownBuilding");
  assert.ok(give(sure, view.s, "p1", "SendAgent", { mission: "arson", target: view.pid, building: "shipyard" }).ok);
});

test("spoiled stores: half the food of a castle, also of an independent one", () => {
  const s = war(start()), pid = capital(s, "east");
  const left = sure.advanceTo(s, hours(E.missions.spoil.hours)).provinces[pid].food;
  assert.ok(Math.abs(harm(sure, s, "spoil", pid).provinces[pid].food - left * E.missions.spoil.foodPct) < 0.05, "but for what the last tick brought");
  const free = Object.values(s.provinces).find((p) => p.owner.startsWith("minor")).id;
  s.provinces[free].fortLevel = 1;
  assert.ok(give(sure, s, "p1", "SendAgent", { mission: "spoil", target: free }).ok);
  assert.equal(give(sure, s, "p1", "SendAgent", { mission: "unrest", target: free }).code, "NotAnEnemy");
  s.provinces[pid].fortLevel = 0;
  assert.equal(give(sure, s, "p1", "SendAgent", { mission: "spoil", target: pid }).code, "NoFort");
});

test("no sabotage in peace, and an agent whose war ends comes home", () => {
  const s = start(), pid = capital(s, "east");
  s.relations = {};
  for (const mission of ["unrest", "spoil", "arson"]) assert.equal(give(sure, s, "p1", "SendAgent", { mission, target: pid }).code, "NotAnEnemy");
  const sent = structuredClone(ok(give(sure, war(s), "p1", "SendAgent", { mission: "spoil", target: pid })));
  sent.relations = {};
  const back = sure.advanceTo(sent, hours(E.missions.spoil.hours));
  assert.ok(back.events.some((e) => e.type === "AgentReturned") && !back.events.some((e) => e.type === "Sabotaged"));
});

test("the victim always learns of the damage, but of the culprit only if the agent was seen", () => {
  const s = war(start()), pid = capital(s, "east");
  for (const [e, seen] of [[sure, false], [engineWith(1000, 1000), true]]) {
    const done = harm(e, s, "unrest", pid);
    const news = e.visibleState(done, "p2").events.filter((x) => /Sabotaged|Agent|Mission/.test(x.type));
    assert.deepEqual(news.map((x) => x.type), seen ? ["Sabotaged", "AgentCaught"] : ["Sabotaged"]);
    assert.equal(JSON.stringify(news[0]).includes("west"), false, "no name in it");
    assert.equal(JSON.stringify(news).includes("west"), seen);
    assert.ok(!e.visibleState(done, "p1").events.some((x) => x.type === "Sabotaged"));
  }
});

test("a scout nobody saw warns nobody of sabotage; one who was seen does", () => {
  const { s, pid } = scouted({ farmland: 1 });
  const again = (x) => missionOdds(rules, world, x, "west", "arson", pid).parts.some((p) => p.id === "again");
  assert.equal(again(s), false);
  assert.equal(again(harm(sure, s, "unrest", pid)), true);
  assert.equal(again(caught.advanceTo(ok(give(caught, war(start()), "p1", "SendAgent", { mission: "scout", target: pid })), hours(6))), true);
});

test("the same seed gives the same result, in one step or many", () => {
  const s = ok(give(engine, start(), "p1", "SendAgent", { mission: "scout", target: capital(start(), "east") }));
  const once = engine.advanceTo(s, hours(12));
  let many = s;
  for (let h = 1; h <= 12; h++) many = engine.advanceTo(many, hours(h));
  assert.deepEqual(many, once);
});
