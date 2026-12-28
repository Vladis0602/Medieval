// The bot framework (M11, D-146): personalities, the fog, whose turn it is, and the thought log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildRules, buildWorld, hours, provinceSlots, usedSlots } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { personalityOf } from "../../bots/personality.js";
import { createLocalHost } from "../../host/localHost.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { mindHtml } from "../../ui/panels/realmOverview.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const eu = await loadWorld("europe_full", "1200");
const euEngine = createEngine(eu.rules, { world: eu.world });

test("a personality is the defaults with what it sets; unknown ones are refused", () => {
  const { defaults, personalities } = rules.data.bots;
  const west = personalityOf(rules, world, "west");
  assert.equal(west.id, "aggressive_cavalry");
  assert.deepEqual(west.weights, { ...defaults, ...personalities.aggressive_cavalry });
  assert.deepEqual(personalityOf(rules, { realms: { x: { botPersonality: null } } }, "x"), { id: "default", weights: { ...defaults } });
  const bad = structuredClone(files.scenario);
  bad.realms[0].botPersonality = "hothead";
  assert.throws(() => buildWorld(rules, files.map, bad), /unknown botPersonality hothead/);
  for (const [k, v] of [["aggression", 1.2], ["bravery", 0.5]]) {
    const data = structuredClone(rules.data);
    data.bots.personalities.raider[k] = v;
    assert.throws(() => buildRules(data), new RegExp(`raider\\.${k}`));
  }
});

test("a bot sees only its own view, and a fallen realm thinks no more", () => {
  const seen = [];
  const bots = createBots(engine, { behaviours: [(b) => { seen.push(b); return []; }] });
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }));
  assert.deepEqual(bots.ids(s), ["bot_east"], "only bots");
  bots.think(s, "bot_east");
  assert.deepEqual([seen[0].state.viewer, seen[0].state.gameSeed, seen[0].state.realms.west.resources, seen[0].realmId], ["east", null, null, "east"]);
  assert.equal(seen[0].weights.castleFocus, rules.data.bots.personalities.balanced_castles.castleFocus);
  s.realms.east.status = "eliminated";
  bots.think(s, "bot_east");
  assert.equal(seen.length, 1);
});

test("bots take turns spread over the hour, whatever the frame rate", () => {
  const run = (frames) => {
    const turns = [];
    const bots = createBots(euEngine, { behaviours: [(b) => { turns.push([b.realmId, b.state.time]); return []; }] });
    const clock = { ms: 0 };
    const state = euEngine.createGame({ gameSeed: 1, players: [{ id: "p", realmId: "france" }] });
    const host = createLocalHost({ engine: euEngine, state, speed: 1000, now: () => clock.ms, bots });
    for (let i = 1; i <= frames; i++) { clock.ms = (hours(2) / 1000) * (i / frames); host.update(); }
    return turns;
  };
  const turns = run(1);
  assert.deepEqual(turns, run(29));
  const first = turns.filter(([, t]) => t >= hours(1) && t < hours(2));
  const n = eu.world.realmIds.filter((r) => !eu.world.realms[r].minor).length - 1; // all but the player's
  assert.equal(new Set(first.map(([r]) => r)).size, n);
  assert.deepEqual(first.map(([, t]) => t - hours(1)), Array.from({ length: n }, (_, i) => Math.floor((hours(1) * i) / n)));
});

test("the log keeps each order with its reason, a refusal too, and counts repeats", () => {
  const clock = { ms: 0 };
  const wish = () => [{ type: "DeclareWar", payload: { realmId: "nowhere" }, why: "Because" }];
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), speed: 1000, now: () => clock.ms, bots: createBots(engine, { behaviours: [wish] }) });
  clock.ms = hours(3) / 1000;
  host.update();
  const [t, ...more] = host.thoughts("bot_east");
  assert.deepEqual([t.type, t.why, t.ok, t.times, more.length], ["DeclareWar", "Because", false, 3, 0]);
  assert.ok(t.reason);
  assert.match(mindHtml({ id: "raider", weights: { balanceOfPower: 0.7 }, thoughts: [{ ...t, why: "<b>" }] }), /Bot: Raider[\s\S]*Balance of power 0\.7[\s\S]*×3[\s\S]*&lt;b&gt;[\s\S]*Refused:/);
});

test("the thought log is a debug tool: the game screen has no way to it otherwise", () => {
  const make = (debug) => createPlayerHost({ engine, state: engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), playerId: "p", debug, now: () => 0 });
  assert.ok(!("botMind" in make(false)));
  assert.equal(make(true).botMind("east").id, "balanced_castles");
  assert.deepEqual(Object.keys(make(true).botMind("east").self.fit).length, 7);
  assert.equal(make(true).botMind("west"), null, "a human's realm");
});

test("two behaviours never count on the same last building slot in one think (D-160)", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [] }));
  const B = rules.buildings;
  const prov = s.provinces.prov_westmarch;
  const build = (bot) => {
    const id = Object.keys(B.buildings).find((b) => !prov.buildings[b] && !B.slots.exempt.includes(b) && !B.slots.exempt.includes(B.buildings[b].category) && bot.allowed("Build", { provinceId: prov.id, building: b }));
    return id ? [{ type: "Build", payload: { provinceId: prov.id, building: id }, why: "" }] : [];
  };
  const ordered = () => createBots(engine, { behaviours: [build, build] }).think(s, "bot_west").length;
  const free = () => provinceSlots(B, world.provinces[prov.id], true) - usedSlots(B, prov);
  assert.ok(free() >= 2);
  assert.equal(ordered(), 2);
  for (const b of Object.keys(B.buildings).filter((x) => !prov.buildings[x] && !B.slots.exempt.includes(x) && !["market_town", "church"].includes(x))) if (free() > 1) prov.buildings[b] = 1;
  assert.equal(free(), 1);
  assert.equal(ordered(), 1);
});

test("an order overtaken by the bot's own order before it is dropped; one wrong from the start is kept as refused (D-161)", () => {
  const start = engine.createGame({ gameSeed: 7, players: [] });
  const army = Object.values(start.armies).find((a) => a.owner === "west" && a.role === "field");
  const move = { type: "Move", payload: { armyId: army.id, provinceId: "prov_greenwood" }, why: "go" };
  const halt = { type: "Halt", payload: { armyId: army.id }, why: "wrong: it stands still" };
  const run = (list) => {
    let ms = 0;
    let done = false;
    const think = (_s, id) => { if (id !== "bot_west" || done) return []; done = true; return list; };
    const host = createLocalHost({ engine, state: start, speed: 1000, now: () => ms, bots: { ids: () => ["bot_west", "bot_east"], think } });
    ms = hours(2) / 1000;
    host.update();
    return host;
  };
  const twice = run([move, { ...move, why: "again" }]);
  assert.deepEqual([twice.refused, twice.thoughts("bot_west").map((t) => t.why)], [[], ["go"]]);
  const wrong = run([halt]);
  assert.equal(wrong.refused.length, 1);
  assert.equal(wrong.thoughts("bot_west")[0].ok, false);
});
