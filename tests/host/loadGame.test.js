// host/loadGame.js: createGame(mapId, scenarioId, seed) reads map/<mapId>/ and starts a match.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, loadMapFiles } from "../../host/loadGame.js";
import { days, MINOR_PREFIX } from "../../engine/index.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

test("createGame loads the test map from a fixture folder", async () => {
  const { engine, world, state } = await createGame("tiny", "duel", 3, { root: FIXTURE_MAPS, rules });
  assert.equal(world.mapId, "tiny");
  assert.equal(engine.world, world);
  assert.equal(state.gameSeed, 3);
  assert.equal(Object.keys(state.provinces).length, 5);
});

test("createGame loads the Europe 1200 scenario", async () => {
  const { engine, world, state } = await createGame("europe", "1200", 1, { rules });
  const scenario = world.scenario;
  assert.equal(state.mapId, "europe");
  assert.equal(state.scenarioId, "1200");
  assert.equal(Object.keys(state.provinces).length, world.provinceIds.length);
  assert.equal(world.provinceIds.length, 88);

  const majors = scenario.realms.map((r) => r.id);
  const minors = Object.keys(state.realms).filter((id) => id.startsWith(MINOR_PREFIX));
  assert.equal(majors.length, 9);
  assert.equal(minors.length, 18);
  assert.equal(Object.keys(state.players).length, majors.length, "one bot per major realm");

  for (const r of scenario.realms) {
    const realm = state.realms[r.id];
    assert.equal(state.provinces[realm.capital].owner, r.id);
    assert.equal(state.characters[realm.rulerId].name, r.ruler.name);
    const commanders = Object.values(state.characters).filter((c) => c.realmId === r.id && c.role === "commander");
    assert.equal(commanders.length, r.commanders.length);
    const field = Object.values(state.armies).filter((a) => a.owner === r.id && a.role === "field");
    assert.equal(field.length, 1);
    assert.equal(field[0].location, realm.capital);
  }
  const garrisons = Object.values(state.armies).filter((a) => a.role === "garrison");
  const independent = Object.values(state.provinces).filter((p) => p.owner.startsWith(MINOR_PREFIX));
  const fortifiedRealmProvinces = Object.values(state.provinces).filter((p) => !p.owner.startsWith(MINOR_PREFIX) && p.fortLevel > 0);
  assert.equal(garrisons.length, independent.length + fortifiedRealmProvinces.length, "a garrison per independent province and per fortified realm province (D-097)");
  assert.equal(Object.keys(state.relations).length, scenario.startingWars.length);
  for (const p of Object.values(state.provinces)) assert.equal(p.owner, scenario.provinces[p.id].owner);

  // And the engine runs it.
  assert.equal(engine.advanceTo(state, days(1)).tick, days(1) / rules.time.economyTickMs);
});

test("map and scenario ids must be plain ids, not paths", async () => {
  await assert.rejects(loadMapFiles("../engine", "data"), /bad map or scenario id/);
  await assert.rejects(loadMapFiles("europe", "1200/../../x"), /bad map or scenario id/);
});

test("a missing scenario is a clear error", async () => {
  await assert.rejects(createGame("tiny", "nope", 1, { root: FIXTURE_MAPS, rules }), /ENOENT|scenario-nope/);
});

test("All Europe starts at peace; the smaller 1200 map keeps its starting wars (D-234)", async () => {
  const wars = async (mapId) => (await loadMapFiles(mapId, "1200")).scenario.startingWars.map((w) => [w.a, w.b].sort().join("-")).sort();
  assert.deepEqual(await wars("europe_full"), []);
  assert.deepEqual(await wars("europe"), ["bulgaria-byzantium", "hre-welf"]);
});
