// The bots' drive to win (GDD §18, D-235).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { behind, driveToWin, withDrive } from "../../bots/ambition.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const scenario = structuredClone(files.scenario);
scenario.victory.matchYears = 1;
const world = buildWorld(rules, files.map, scenario);
const engine = createEngine(rules, { world });
const A = rules.data.bots.global.ambition;

/** The duel at a time of a one-year match (28 days). change: what is different. */
function bot(time, realmId = "east", change = () => {}) {
  const state = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }));
  state.time = days(time);
  change(state);
  return { rules, world, state, realmId };
}
const give = (realm, ...ids) => (s) => { for (const id of ids) s.provinces[id].owner = realm; };

test("the drive grows as the match goes on, and is there from the middle in full", () => {
  assert.equal(driveToWin(bot(2)), 0);
  const [early, middle, late] = [6, 14, 25].map((d) => driveToWin(bot(d)));
  assert.ok(early > 0 && early < middle, `${early} < ${middle}`);
  assert.equal(middle, late);
});

test("the side that leads keeps only the base; one behind is driven harder", () => {
  const change = give("west", "prov_highcrag");
  const [west, east] = ["west", "east"].map((r) => bot(20, r, change));
  assert.equal(behind(world, west.state, "west"), 0);
  assert.ok(behind(world, east.state, "east") > 0);
  assert.equal(driveToWin(west), A.base, "Fenmoor is still free next to it");
  assert.ok(driveToWin(east) > A.base);
});

test("no free land left at its borders drives it further", () => {
  assert.ok(Math.abs(driveToWin(bot(20, "west", give("west", "prov_fenmoor"))) - A.base - A.noLand) < 1e-9);
});

test("it raises aggression towards 1, never past it, and nothing else", () => {
  const b = bot(20);
  const w = withDrive(b, { aggression: 0.4, honor: 0.7 });
  assert.ok(w.aggression > 0.4 && w.aggression <= 1);
  assert.equal(w.honor, 0.7);
  assert.equal(withDrive(b, { aggression: 1 }).aggression, 1);
});

test("a bot thinks with it; the steward of a player keeps to his nature", () => {
  const seen = {};
  const bots = createBots(engine, { behaviours: [(b) => { seen[b.realmId] = b.weights; return []; }] });
  const { state } = bot(20);
  bots.think(state, "bot_east");
  const nature = rules.data.bots.personalities[world.realms.east.botPersonality]?.weights;
  if (nature) assert.ok(seen.east.aggression > nature.aggression);
  const early = seen.east.aggression;
  state.players.bot_east.steward = true;
  bots.think(state, "bot_east");
  assert.ok(seen.east.aggression < early);
});
