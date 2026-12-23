// Relations between realms and alliances as state (M10, GDD §18a, D-138).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, relationStatus, atWar, allied, allianceOf, alliesOf, pairKey } from "../../engine/index.js";
import { foundAlliance, leaveAlliance } from "../../engine/diplomacy.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
/** The test map with a scenario changed by `edit`. */
function setup(edit = () => {}) {
  const scenario = structuredClone(files.scenario);
  edit(scenario);
  const world = buildWorld(rules, files.map, scenario);
  const engine = createEngine(rules, { world });
  return { world, engine, s: structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] })) };
}
const allies = (sc) => { sc.startingWars = []; sc.diplomacy.startingAlliances = [{ members: ["west", "east"] }]; };
const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);

test("a scenario can start with an alliance", () => {
  const { s } = setup(allies);
  const member = { since: 0, leavesAt: null, scheduleId: null, expelVotes: {} };
  assert.deepEqual(s.alliances, { alliance_1: { id: "alliance_1", foundedAt: 0, members: { east: member, west: member } } });
  assert.deepEqual(of(s, "AllianceFormed"), [{ allianceId: "alliance_1", members: ["east", "west"], cause: "scenario" }]);
  assert.equal(relationStatus(s, "west", "east"), "alliance");
  assert.ok(allied(s, "east", "west") && !atWar(s, "west", "east"));
  assert.deepEqual([alliesOf(s, "west"), allianceOf(s, "minor_fenmoor"), alliesOf(s, "minor_fenmoor")], [["east"], null, []]);
  assert.equal(allied(s, "west", "west"), false, "a realm is not its own ally");
});

test("without one, nobody is allied", () => {
  const { s } = setup();
  assert.deepEqual(s.alliances, {});
  assert.equal(relationStatus(s, "west", "east"), "war");
  assert.equal(allied(s, "west", "east"), false);
});

test("the alliance limit comes from the scenario, else a third of the realms but at least 2", () => {
  assert.equal(setup().world.maxAllianceSize, 2);
  assert.equal(setup((sc) => { sc.diplomacy.maxAllianceSize = 3; }).world.maxAllianceSize, 3);
  assert.equal(setup((sc) => { delete sc.diplomacy; }).world.maxAllianceSize, 2);
});

test("a truce holds until its end, then it is peace like any other", () => {
  const { engine, s } = setup();
  s.relations[pairKey("west", "east")] = { status: "truce", since: 0, until: hours(72) };
  assert.equal(relationStatus(s, "east", "west"), "truce");
  assert.equal(atWar(s, "east", "west"), false);
  assert.equal(relationStatus(engine.advanceTo(s, hours(72) - 1), "east", "west"), "truce");
  assert.equal(relationStatus(engine.advanceTo(s, hours(72)), "east", "west"), "peace");
});

test("an alliance outlives a leaver only while two are left", () => {
  const { s } = setup((sc) => { sc.startingWars = []; });
  foundAlliance(s, ["west", "north", "east"], "agreed");
  leaveAlliance(s, "north", "eliminated");
  assert.deepEqual(Object.keys(s.alliances.alliance_1.members), ["east", "west"]);
  assert.deepEqual(of(s, "AllianceEnded"), []);
  leaveAlliance(s, "east", "eliminated");
  assert.deepEqual(s.alliances, {});
  assert.deepEqual(of(s, "AllianceLeft").map((p) => [p.realm, p.members]), [["north", ["east", "west"]], ["east", ["west"]]]);
  assert.deepEqual(of(s, "AllianceEnded"), [{ allianceId: "alliance_1", members: ["west"] }]);
  const n = s.events.length;
  leaveAlliance(s, "west", "eliminated");
  assert.equal(s.events.length, n, "nothing to leave");
});

test("everyone knows who is at war or allied", () => {
  const { engine, s } = setup();
  ally(s, "north", "south");
  s.events.push({ id: "evt_x", time: 0, type: "AllianceFormed", payload: { allianceId: "alliance_test", members: ["north", "south"], cause: "agreed" } });
  const v = engine.visibleState(s, "p");
  assert.deepEqual([v.alliances, v.relations], [s.alliances, s.relations]);
  assert.ok(allied(v, "north", "south"));
  assert.deepEqual(of(v, "AllianceFormed")[0].members, ["north", "south"]);
  assert.equal(of(v, "WarDeclared").length, 1);
});
