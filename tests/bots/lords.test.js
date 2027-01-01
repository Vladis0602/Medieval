// The bots' lords (M8, D-131): taking command, asking and paying ransoms, through the host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, defaultRansom } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { lords } from "../../bots/lords.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }] }));
const think = (state, realmId) => createBots(engine, { behaviours: [lords] }).think(state, Object.values(state.players).find((p) => p.realmId === realmId).id);
/** What the behaviour orders, without the reasons. */
const lordOrders = (state, realmId) => think(state, realmId).map(({ why, ...o }) => { assert.ok(why); return o; });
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

/** West's army grows to `n` Men-at-Arms and stands in Greenwood; its lords are where `change` puts them. */
function leaderless({ n = 8, gold = 5000, change = () => {} } = {}) {
  const s = fresh();
  Object.assign(s.armies.army_1, { units: { men_at_arms: n }, homes: {}, location: "prov_greenwood", commanderId: null });
  s.realms.west.resources.gold = gold;
  for (const c of Object.values(s.characters)) if (c.realmId === "west") Object.assign(c, { armyId: null, location: "prov_westmarch" });
  change(s);
  return s;
}
const gone = (s) => { for (const c of Object.values(s.characters)) if (c.realmId === "west" && c.role === "commander") c.status = "dead"; };
const captive = (s) => { for (const c of Object.values(s.characters)) if (c.realmId === "west" && c.role === "commander") hold(s, c.id, "east", null); };

test("a lord rides to a big army without a commander, one at a time; not to a handful", () => {
  const s = leaderless();
  const [t, ...more] = think(s, "west");
  assert.equal(t.type, "AssignCommander");
  assert.match(t.why, /8 companies in Greenwood have no commander: .* can be there in \d+ h/);
  assert.equal(more.length, 0);
  const r = engine.applyOrder(s, { orderId: "o1", playerId: "p_west", issuedAt: s.time, type: t.type, payload: t.payload }, s.time);
  assert.ok(r.ok, r.reason);
  assert.deepEqual(think(r.state, "west"), [], "he is on his way");
  assert.deepEqual(think(leaderless({ n: 2 }), "west"), []);
});

test("a lone lord rides to the siege of a strong castle before a bigger army (D-338)", () => {
  const s = leaderless({ change: (x) => {
    for (const c of Object.values(x.characters).filter((y) => y.realmId === "west" && y.role === "commander").slice(1)) c.status = "dead";
    x.armies.army_9 = { ...structuredClone(x.armies.army_1), id: "army_9", units: { men_at_arms: 5 }, location: "prov_ironhold" };
  } });
  const to = (fort) => { s.provinces.prov_ironhold.fortLevel = fort; return think(s, "west").find((t) => t.type === "AssignCommander")?.payload.armyId; };
  assert.equal(to(2), "army_1");
  assert.equal(to(3), "army_9");
});

test("with nobody left it appoints a new commander, if the army is worth it and gold is left", () => {
  const s = leaderless({ change: gone });
  const [t] = think(s, "west");
  assert.equal(t.type, "AppointCommander");
  const r = engine.applyOrder(s, { orderId: "o1", playerId: "p_west", issuedAt: s.time, type: t.type, payload: t.payload }, s.time);
  assert.ok(r.ok, r.reason);
  assert.equal(think(r.state, "west")[0].type, "AssignCommander", "and sends him to the army");
  const price = rules.data.traits.appointment.cost.gold + rules.data.bots.global.lords.keepGold;
  assert.equal(think(leaderless({ gold: price, change: gone }), "west").length, 1);
  assert.deepEqual(think(leaderless({ gold: price - 1, change: gone }), "west"), []);
  assert.deepEqual(think(leaderless({ n: 3, change: gone }), "west"), [], "too small an army");
  assert.deepEqual(think(leaderless({ change: (x) => { gone(x); x.realms.west.upkeepUnpaid = true; } }), "west"), []);
});

test("with every place taken it raises a Training Grounds until there is one more", () => {
  const full = (level) => leaderless({ change: (x) => { captive(x); x.realms.west.resources.timber = 2000; if (level) x.provinces.prov_westmarch.buildings.training_grounds = level; else delete x.provinces.prov_westmarch.buildings.training_grounds; } });
  assert.deepEqual(think(full(0), "west"), []);
  const [t] = think(full(2), "west");
  assert.deepEqual(t.payload, { provinceId: "prov_westmarch", building: "training_grounds" });
  assert.match(t.why, /a place for one more commander/);
  assert.equal(think(full(3), "west")[0].type, "AppointCommander");
});
