// A match of bots, looked at every few hours: the state stays consistent with itself (tests/consistent.js).
import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, days } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadWorld } from "../../host/loadGame.js";
import { inconsistencies } from "../consistent.js";

const SPEED = 5000;
const { rules, world } = await loadWorld("europe_full", "1200");
const engine = createEngine(rules, { world });

test("ten days of bots leave no loose ends", () => {
  let real = 0;
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed: 11, pace: "swift", players: [] }), speed: SPEED, now: () => real, bots: createBots(engine) });
  for (let h = 3; h <= 240; h += 3) {
    real = days(h / 24) / SPEED;
    assert.deepEqual(inconsistencies(host.update()), []);
  }
  assert.ok(host.getState().events.some((e) => e.type === "BattleResolved"), "there was fighting");
});

test("the check sees loose ends", () => {
  const s = engine.createGame({ gameSeed: 1, players: [] });
  assert.deepEqual(inconsistencies(s), []);
  const [army] = Object.values(s.armies);
  s.embarks.army_gone = {};
  s.battles.battle_1 = { id: "battle_1", sides: { a: { armies: ["army_gone"] }, b: { armies: [army.id, army.id] } } };
  army.units.men_at_arms = NaN;
  Object.values(s.realms)[0].resources.gold = -5;
  assert.equal(inconsistencies(s).length, 5);
});
