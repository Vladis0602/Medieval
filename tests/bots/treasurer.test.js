// When a bot raises or lowers its taxes (M12.7, D-176).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { treasurer } from "../../bots/treasurer.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const T = rules.data.bots.global.taxes;
const majors = world.realmIds.filter((r) => !world.realms[r].minor);
const HOUR = Math.floor((majors.indexOf("east") * 24) / majors.length);

function think({ gold = 1000, morale = 70, war = true, unpaid = false, level = "normal", hour = HOUR }) {
  const s = structuredClone(engine.advanceTo(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), hours(hour)));
  s.realms.east.resources.gold = gold;
  s.realms.east.upkeepUnpaid = unpaid;
  s.realms.east.taxes.level = level;
  for (const p of Object.values(s.provinces)) if (p.owner === "east") p.morale = morale;
  if (!war) s.relations = {};
  return createBots(engine, { behaviours: [treasurer] }).think(s, "bot_east").map((t) => [t.payload.level, t.why]);
}

test("high taxes when gold runs out or a war needs it, unless the people are angry", () => {
  assert.equal(think({ unpaid: true, gold: 0, war: false })[0][0], "high");
  assert.match(think({ gold: T.warGold - 100 })[0][1], /war/);
  assert.deepEqual(think({ gold: T.warGold - 100, war: false }), []);
  assert.deepEqual(think({ unpaid: true, gold: 0, morale: T.highFromMorale - 1 }), []);
  assert.equal(think({ unpaid: true, gold: 0, morale: T.highFromMorale - 1, level: "high" })[0][0], "normal");
});

test("low taxes when the people are close to revolt or gold is plenty, and back to normal after", () => {
  assert.equal(think({ morale: T.lowBelowMorale - 1 })[0][0], "low");
  assert.equal(think({ gold: T.richGold + 500 })[0][0], "low");
  assert.equal(think({ level: "low" })[0][0], "normal");
});

test("once a day, and nothing when they are right already", () => {
  assert.deepEqual(think({ unpaid: true, gold: 0, hour: HOUR + 1 }), []);
  assert.deepEqual(think({}), []);
});
