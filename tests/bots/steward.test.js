// Vacation mode: a player leaves his realm to a bot and takes it back (M11, D-158).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, days, hours } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { personalityOf } from "../../bots/personality.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { createLocalHost } from "../../host/localHost.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] });
const send = (s, type, payload = {}, player = "p") => engine.applyOrder(s, order(player, type, payload, s.time), s.time);
const did = (s, type, payload) => { const r = send(s, type, payload); assert.ok(r.ok, `${type}: ${r.reason}`); return r.state; };
const away = (s = fresh()) => did(s, "HandOver", { personality: "defensive" });

test("handing over and taking back: who may, and when", () => {
  const no = (s, code, type, payload, player) => assert.equal(send(s, type, payload, player).code, code);
  no(fresh(), "NoSteward", "TakeBack");
  no(fresh(), "UnknownPersonality", "HandOver", { personality: "constructor" });
  no(fresh(), "BotPlayer", "HandOver", { personality: "defensive" }, "bot_east");
  const s = away();
  assert.equal(s.players.p.steward.personality, "defensive");
  no(s, "AlreadySteward", "HandOver", { personality: "defensive" });
  const bold = did(s, "HandOver", { personality: "aggressive_infantry" });
  assert.deepEqual(bold.players.p.steward, { ...s.players.p.steward, personality: "aggressive_infantry" }, "only his nature changes");
  assert.equal(did(bold, "TakeBack").players.p.steward, null);
  const fallen = structuredClone(fresh());
  fallen.realms.west.status = "eliminated";
  no(fallen, "RealmFallen", "HandOver", { personality: "defensive" });
});

test("the steward is a bot with the chosen personality, and only while he rules", () => {
  const seen = [];
  const bots = createBots(engine, { behaviours: [(bot) => { seen.push([bot.playerId, bot.weights.castleFocus]); return []; }] });
  assert.deepEqual(bots.ids(fresh()), ["bot_east"]);
  const s = away();
  assert.deepEqual(bots.ids(s), ["p", "bot_east"]);
  bots.think(s, "p");
  assert.deepEqual(seen, [["p", rules.data.bots.personalities.defensive.castleFocus]]);
  assert.equal(personalityOf(rules, world, "west", s.players.p).id, "defensive");
  assert.deepEqual(bots.ids(did(s, "TakeBack")), ["bot_east"]);
  for (const k of rules.data.bots.stewards) assert.ok(send(fresh(), "HandOver", { personality: k.personality }).ok, k.id);
});

test("taken back: his offers go, the player's own stay; armies get their old orders back; marches go on", () => {
  const start = structuredClone(fresh());
  start.relations = {};
  const army = Object.values(start.armies).find((a) => a.owner === "west" && a.role === "field");
  const old = { type: "RetreatIfStronger", provinceId: "prov_westmarch" };
  army.standing = old;
  const s = structuredClone(away(start));
  const a = s.armies[army.id];
  Object.assign(a, { standing: { type: "RetreatIfStronger", provinceId: "prov_greenwood" }, raiding: true });
  s.armies.army_new = { ...structuredClone(a), id: "army_new" };
  let r = did(s, "ProposeAlliance", { realmId: "east" });
  const [offer] = Object.values(r.proposals);
  r = did(r, "TakeBack");
  assert.deepEqual(r.proposals, {});
  assert.ok(!r.scheduled.some((x) => x.payload.proposalId === offer.id), "its lapse is cancelled too");
  assert.deepEqual([r.armies[army.id].standing, r.armies[army.id].raiding], [old, false]);
  assert.deepEqual([r.armies.army_new.standing, r.armies.army_new.raiding], [null, false]);
  assert.equal(r.events.findLast((e) => e.type === "ProposalClosed").payload.reason, "withdrawn");
  assert.equal(r.events.at(-1).payload.offersWithdrawn, 1);
  // The player's own offer, made before he left, outlives the steward; so does a march.
  let own = did(start, "ProposeAlliance", { realmId: "east" });
  own = did(away(own), "Move", { armyId: army.id, provinceId: "prov_greenwood" });
  own = did(own, "TakeBack");
  assert.equal(Object.keys(own.proposals).length, 1);
  assert.ok(own.armies[army.id].move);
});

test("while the steward rules the player's own orders wait; nobody else sees he is away", () => {
  const clock = { ms: 0 };
  const host = createPlayerHost({ engine, state: fresh(), playerId: "p", now: () => clock.ms });
  const give = (type, payload) => host.submit(host.makeOrder("p", type, payload));
  assert.ok(give("HandOver", { personality: "defensive" }).ok);
  const r = give("Build", { provinceId: "prov_westmarch", building: "farm" });
  assert.deepEqual([r.ok, r.code], [false, "StewardRules"]);
  assert.equal(r.state.viewer, "west");
  assert.ok(host.getState().players.p.steward);
  const s = away();
  assert.equal(engine.visibleState(s, "bot_east").players.p.steward, null);
  assert.ok(!engine.visibleState(s, "bot_east").events.some((e) => e.type === "RealmHandedOver"));
  assert.ok(give("TakeBack").ok);
  assert.notEqual(give("Build", { provinceId: "prov_westmarch", building: "farm" }).code, "StewardRules");
});

test("All Europe: a steward runs a realm for a week, hands it back, and then gives no more orders", async () => {
  const { rules: r, world: w } = await loadWorld("europe_full", "1200");
  const e = createEngine(r, { world: w });
  let ms = 0;
  const bots = createBots(e);
  const realm = w.realmIds.find((id) => w.realms[id].playable);
  const host = createLocalHost({ engine: e, state: e.createGame({ gameSeed: 1, players: [{ id: "p", realmId: realm }] }), speed: 1000, now: () => ms, bots });
  assert.ok(host.submit(host.makeOrder("p", "HandOver", { personality: "aggressive_infantry" })).ok);
  ms = days(7) / 1000;
  host.update();
  const mine = () => host.journal.filter((j) => j.order.playerId === "p" && j.order.orderId.startsWith("bot_")).length;
  assert.ok(mine() > 20);
  assert.deepEqual(host.thoughts("p").filter((t) => !t.ok), []);
  assert.ok(host.submit(host.makeOrder("p", "TakeBack")).ok);
  const n = mine();
  ms += days(1) / 1000;
  const s = host.update();
  assert.equal(mine(), n);
  assert.ok(Object.values(s.armies).every((a) => a.owner !== realm || (a.standing === null && !a.raiding)));
  assert.ok(s.time > days(7) + hours(1));
});
