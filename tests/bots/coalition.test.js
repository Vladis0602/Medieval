// How bots turn on the side that is winning (M11, D-156).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, days, hours, visibleState } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { coalition, leaderAgainst } from "../../bots/coalition.js";
import { allyScore, diplomat } from "../../bots/diplomat.js";
import { general } from "../../bots/general.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { evenRules, rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const G = rules.data.bots.global;

/** Four realms on five provinces: westmarch (west), greenwood (north), ironhold and fenmoor (east), highcrag (south). */
function make(personality = {}) {
  const scenario = structuredClone(files.scenario);
  const [west, east] = scenario.realms;
  delete east.moraleOverrides;
  scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
  for (const r of scenario.realms) r.botPersonality = personality[r.id] ?? "default";
  scenario.provinces.prov_greenwood = { owner: "north", fortLevel: 1, capital: true };
  scenario.provinces.prov_highcrag = { owner: "south", fortLevel: 0, capital: true };
  scenario.startingWars = [];
  scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [] };
  return createEngine(evenRules, { world: buildWorld(rules, files.map, scenario) });
}
const engine = make();
const { world } = engine;
/** Day 3 of the game; `winner` holds these provinces as well. */
function game(winner = null, lands = [], e = engine) {
  const s = structuredClone(e.advanceTo(structuredClone(e.createGame({ gameSeed: 5, players: [] })), days(3)));
  for (const pid of lands) s.provinces[pid].owner = winner;
  for (const [id, a] of Object.entries(s.armies)) if (lands.includes(a.location) || a.role === "garrison") delete s.armies[id];
  return s;
}
let threshold = null;
/** The same engine, with bots that see a leader from `threshold` on. */
const tuned = (e) => (threshold === null ? e : { ...e, rules: { ...rules, data: { ...rules.data, bots: { ...rules.data.bots, global: { ...G, leaderThresholdShare: threshold } } } } });
const think = (s, realm, behaviour, e = engine) => createBots(tuned(e), { behaviours: [behaviour] }).think(s, `bot_${realm}`);
const ask = (s, realm, fn, e = engine) => { let x; think(s, realm, (bot) => { x = fn(bot); return []; }, e); return x; };
const next = (from) => world.provinces[from].neighbors.map((n) => n.id);

/** The realms of this tiny map all hold a large share: every test says from which share on one leads. */
function withThreshold(share, fn) {
  threshold = share;
  try { return fn(); } finally { threshold = null; }
}

test("the leader is the strongest side above the threshold, alone or allied, and never one's own", () => {
  withThreshold(0.5, () => {
    assert.equal(ask(game(), "west", leaderAgainst), null, "nobody is that strong");
    const s = game();
    ally(s, "east", "south", "north");
    const found = ask(s, "west", leaderAgainst);
    assert.deepEqual(found.realms, ["east", "north", "south"]);
    assert.ok(found.share >= 0.5 && found.share < 1);
    assert.equal(ask(s, "east", leaderAgainst), null);
  });
});

test("against a leader the others want each other as allies more", () => {
  const s = game("east", ["prov_highcrag"]);
  const plain = withThreshold(0.99, () => ask(s, "west", (bot) => allyScore(bot, "north")));
  const now = withThreshold(0.4, () => ask(s, "west", (bot) => allyScore(bot, "north")));
  assert.ok(Math.abs(now.score - plain.score - G.balance.ally * rules.data.bots.defaults.balanceOfPower) < 1e-9);
  assert.ok(now.reasons.some((x) => /we must stand together against/.test(x)));
});

test("a call to arms against the leader is answered far more readily", () => {
  const s = game();
  ally(s, "west", "north");
  s.realms.north.trust = 35; // too little for a war of theirs
  const r = engine.applyOrder(s, order("bot_east", "DeclareWar", { realmId: "north" }, s.time), s.time);
  assert.ok(r.ok, r.reason);
  const reply = (share) => withThreshold(share, () => think(r.state, "west", diplomat).find((t) => t.type === "AnswerCallToArms"));
  assert.equal(reply(0.99).payload.accept, false);
  // East is made the leader by land: west and north together must hold less.
  r.state = structuredClone(r.state);
  r.state.provinces.prov_highcrag.owner = "east";
  const yes = reply(0.3);
  assert.equal(yes.payload.accept, true);
  assert.match(yes.why, /they have grown too powerful/);
});

test("a neighbour declares war on the leader once it isn't alone against it, and says why", () => {
  const alone = game("east", ["prov_highcrag"]);
  alone.provinces.prov_fenmoor.owner = "west";
  Object.values(alone.armies).find((a) => a.owner === "west" && a.role === "field").units = { men_at_arms: 12, crossbowmen: 6 };
  const declare = (x, share = 0.3) => withThreshold(share, () => think(x, "west", coalition)).filter((t) => t.type === "DeclareWar");
  assert.deepEqual(withThreshold(0.3, () => ask(alone, "west", leaderAgainst)).realms, ["east"]);
  assert.deepEqual(declare(alone), [], "as strong as we are: too much for one");
  const r = engine.applyOrder(alone, order("bot_north", "DeclareWar", { realmId: "east" }, alone.time), alone.time);
  assert.ok(r.ok, r.reason);
  const s = r.state;
  const [war] = declare(s);
  assert.equal(war.payload.realmId, "east");
  assert.match(war.why, /before it is too late: we must stop .* holds \d+% of all victory points/);
  const done = engine.applyOrder(s, order("bot_west", war.type, war.payload, s.time), s.time);
  assert.ok(done.ok, done.reason);
  assert.deepEqual(declare(done.state), [], "one war with that side is enough");
  assert.deepEqual(declare(s, 0.99), [], "nobody leads");
  assert.deepEqual(declare({ ...s, time: s.time + hours(1) }), [], "looked at every few hours");
  const broke = structuredClone(s);
  broke.realms.west.upkeepUnpaid = true;
  assert.deepEqual(declare(broke), []);
});

test("while one side leads, a bot starts no other war", () => {
  const e = make({ east: "aggressive_infantry" });
  const s = game(null, [], e);
  s.provinces.prov_fenmoor.owner = "east";
  for (const [id, a] of Object.entries(s.armies)) if (a.owner !== "east") delete s.armies[id];
  Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field").units = { men_at_arms: 12, crossbowmen: 6 };
  const wars = (x, share) => withThreshold(share, () => think(x, "east", general, e)).filter((t) => t.type === "DeclareWar").length;
  assert.equal(wars(s, 0.99), 1);
  const led = structuredClone(s);
  ally(led, "west", "north", "south");
  assert.equal(wars(led, 0.4), 0);
});

test("it works the same against a human: shares and alliances are in every view", () => {
  const s = game();
  ally(s, "east", "south", "north");
  const view = visibleState(rules, world, s, "bot_west");
  assert.deepEqual(Object.keys(Object.values(view.alliances)[0].members).sort(), ["east", "north", "south"]);
});
