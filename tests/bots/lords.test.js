// The bots' lords (M8, D-131): taking command, asking and paying ransoms, through the host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, defaultRansom } from "../../engine/index.js";
import { createBots, createPurse } from "../../bots/index.js";
import { lords } from "../../bots/lords.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }] }));
/** What the behaviour orders, without the reasons. */
const lordOrders = (state, realmId) => lords({ rules, state, realmId, purse: createPurse(state.realms[realmId].resources) }).map(({ why, ...o }) => { assert.ok(why); return o; });
const hold = (s, id, by, ransom) => Object.assign(s.characters[id], { status: "captured", captivity: { realm: by, since: 0, ransom } });

test("a standing army without a commander gets the best one there, not the ruler", () => {
  const s = fresh();
  assert.deepEqual(lordOrders(s, "west"), [{ type: "AssignCommander", payload: { characterId: "char_2", armyId: "army_1" } }]);
  s.armies.army_1.commanderId = "char_3";
  assert.deepEqual(lordOrders(s, "west"), []);
});

test("it asks the usual ransom, and pays one it can afford and finds fair", () => {
  const s = fresh();
  hold(s, "char_2", "east", null);
  const usual = defaultRansom(rules, s.characters.char_2);
  const paid = (gold, ransom) => { s.realms.west.resources.gold = gold; s.characters.char_2.captivity.ransom = ransom; return lordOrders(s, "west").some((o) => o.type === "Ransom"); };
  assert.deepEqual(lordOrders(s, "east")[0], { type: "Ransom", payload: { characterId: "char_2", gold: usual } });
  const B = rules.data.bots.global.lords;
  assert.ok(paid(usual + B.keepGold, usual) && !paid(usual + B.keepGold - 1, usual) && !paid(1e6, null));
  assert.ok(paid(1e6, usual * B.maxRansomMultiple) && !paid(1e6, usual * B.maxRansomMultiple + 1));
});

test("the host asks the bots every game hour, the same whatever the frame rate, and the journal replays it", () => {
  const run = (frames) => {
    const s = fresh();
    hold(s, "char_5", "west", 500);
    s.realms.east.resources.gold = 5000;
    const clock = { ms: 0 };
    const host = createLocalHost({ engine, state: s, speed: 1000, now: () => clock.ms, bots: createBots(engine, { behaviours: [lords] }) });
    for (let i = 1; i <= frames; i++) { clock.ms = (hours(5) / 1000) * (i / frames); host.update(); }
    return { host, start: s };
  };
  const a = run(1), b = run(37);
  assert.deepEqual(a.host.getState(), b.host.getState());
  const end = a.host.getState();
  assert.equal(end.characters.char_5.status, "free");
  assert.equal(end.armies.army_2.commanderId, "char_5");
  assert.deepEqual(a.host.journal.map((j) => j.time), [hours(1), hours(2)]);
  let replay = a.start;
  for (const j of a.host.journal) replay = engine.applyOrder(engine.advanceTo(replay, j.time), j.order, j.time).state;
  assert.deepEqual(engine.advanceTo(replay, end.time), end);
});
