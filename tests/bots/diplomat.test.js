// How bots choose allies and answer calls to arms (M11, D-154).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { allied, atWar, buildWorld, createEngine, days, hours, realmProfile } from "../../engine/index.js";
import { callForecasts } from "../../bots/calls.js";
import { createBots } from "../../bots/index.js";
import { vpShares } from "../../engine/victory.js";
import { allyScore, complementarity, diplomat } from "../../bots/diplomat.js";
import { general } from "../../bots/general.js";
import { createLocalHost } from "../../host/localHost.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { evenRules, rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const G = rules.data.bots.global;

/** Four realms on the tiny map: west and north in the west, east and south in the east; all at peace. */
function make(affinities = [], personality = {}, own = evenRules) {
  const scenario = structuredClone(files.scenario);
  const [west, east] = scenario.realms;
  delete east.moraleOverrides;
  scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
  for (const r of scenario.realms) r.botPersonality = personality[r.id] ?? "default";
  scenario.provinces.prov_greenwood = { owner: "north", fortLevel: 1, capital: true };
  scenario.provinces.prov_highcrag = { owner: "south", fortLevel: 0, capital: true };
  scenario.startingWars = [];
  scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities };
  return createEngine(own, { world: buildWorld(rules, files.map, scenario) });
}
const start = (engine) => structuredClone(engine.createGame({ gameSeed: 5, players: [] }));
const think = (engine, s, realm, behaviour = diplomat) => createBots(engine, { behaviours: [behaviour] }).think(s, `bot_${realm}`);
const send = (engine, s, realm, type, payload) => { const r = engine.applyOrder(s, order(`bot_${realm}`, type, payload, s.time), s.time); assert.ok(r.ok, `${type}: ${r.reason}`); return structuredClone(r.state); };
const score = (engine, s, realm, other) => { let x; think(engine, s, realm, (bot) => { x = allyScore(bot, other); return []; }); return x; };
const friends = [{ a: "west", b: "north", value: 3, reason: "" }];
const foes = [{ a: "west", b: "north", value: -3, reason: "" }];

test("complementarity is the same as in tools/maplib.py on All Europe", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const out = spawnSync("python3", ["-c", [
    "import sys, json; sys.path.insert(0, 'tools')",
    "from maplib import load_json, realm_profiles",
    "p = realm_profiles(load_json('map/europe_full/map.json'), load_json('map/europe_full/scenario-1200.json'))",
    "print(json.dumps({r: v['complementarity'] for r, v in p.items()}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const s = createEngine(r, { world }).createGame({ gameSeed: 1, players: [] });
  for (const [a, row] of Object.entries(JSON.parse(out.stdout))) {
    for (const [b, want] of Object.entries(row)) {
      const got = complementarity(realmProfile(r, world, s, a), realmProfile(r, world, s, b));
      // Python adds up the rounded shares.
      assert.ok(Math.abs(got - want) <= 0.06, `${a} ${b}: ${got} vs ${want}`);
    }
  }
});

test("friendship, trust, a common enemy raise the score; grudges and a winning side lower it", () => {
  const plain = make();
  const s = start(plain);
  const base = score(plain, s, "west", "north").score;
  assert.ok(score(make(friends), start(make(friends)), "west", "north").score > base);
  const grudge = score(make(foes), start(make(foes)), "west", "north");
  assert.ok(grudge.score < base);
  assert.ok(grudge.against.includes("we bear them an old grudge"));
  s.realms.north.trust = 90;
  assert.ok(score(plain, s, "west", "north").score > base);
  s.realms.north.trust = 50;
  for (const r of ["west", "north"]) s.relations[[r, "east"].sort().join("|")] = { status: "war", since: 0, attacker: "east" };
  const common = score(plain, s, "west", "north");
  assert.ok(common.score > base);
  assert.ok(common.reasons.some((x) => /both fight/.test(x)));
  const big = start(plain);
  for (const p of Object.values(big.provinces)) if (p.id !== "prov_westmarch") p.owner = "north";
  assert.ok(score(plain, big, "west", "north").against.includes("they are too powerful already"));
});

test("a realm with more victory points than most is a less welcome ally (D-205)", () => {
  const { alliance } = evenRules.data.bots.global;
  const without = { ...evenRules, data: { ...evenRules.data, bots: { ...evenRules.data.bots, global: { ...evenRules.data.bots.global, alliance: { ...alliance, strong: 0 } } } } };
  const [plain, old] = [make(), make([], {}, without)];
  const s = start(plain);
  const shares = vpShares(plain.world, s);
  const realms = ["west", "north", "east", "south"].sort((a, b) => shares[b] - shares[a]);
  const mean = realms.reduce((n, r) => n + shares[r], 0) / 4;
  const [big, small] = [realms[0], realms[3]];
  assert.ok(shares[big] > mean);
  const less = (bot, other) => score(old, s, bot, other).score - score(plain, s, bot, other).score;
  assert.ok(Math.abs(less(small, big) - alliance.strong * rules.data.bots.defaults.balanceOfPower * (shares[big] / mean - 1)) < 1e-9);
  assert.ok(score(plain, s, small, big).against.includes("they are stronger than most and would lead us"));
  assert.equal(less(big, small), 0, "a small one isn't feared");
});

test("once a day a bot asks the best match; a refused offer isn't made again for days", () => {
  const engine = make(friends);
  let s = start(engine);
  const asks = (from, to) => {
    const out = [];
    for (let t = from; t < to; t += hours(1)) { s = structuredClone(engine.advanceTo(s, t)); const o = think(engine, s, "west").filter((x) => x.type === "ProposeAlliance"); if (o.length) { out.push(o[0]); s = send(engine, s, "west", o[0].type, o[0].payload); } }
    return out;
  };
  assert.deepEqual(asks(hours(1), days(G.alliance.fromDay)), [], "not on the first day");
  const [first, ...more] = asks(days(G.alliance.fromDay), days(G.alliance.fromDay + 1));
  assert.equal(more.length, 0);
  assert.equal(first.payload.realmId, "north");
  assert.match(first.why, /would suit us best as an ally: .*old friends/);
  s = send(engine, s, "north", "DeclineProposal", { proposalId: Object.keys(s.proposals)[0] });
  assert.ok(!asks(s.time + hours(1), s.time + days(G.alliance.againAfterDays - 1)).some((o) => o.payload.realmId === "north"));
});

test("a good offer is accepted, a poor one refused with a reason; only one at a time", () => {
  for (const [aff, type] of [[friends, "AcceptAlliance"], [foes, "DeclineProposal"]]) {
    const engine = make(aff);
    let s = send(engine, start(engine), "north", "ProposeAlliance", { realmId: "west" });
    const [t] = think(engine, s, "west");
    assert.equal(t.type, type);
    assert.match(t.why, type === "AcceptAlliance" ? /old friends/ : /^No alliance with Northern Realm: we /);
    s = send(engine, s, "west", t.type, t.payload);
    assert.equal(allied(s, "west", "north"), type === "AcceptAlliance");
  }
  const both = make([...friends, { a: "west", b: "south", value: 3, reason: "" }]);
  let s = send(both, start(both), "north", "ProposeAlliance", { realmId: "west" });
  s = send(both, s, "south", "ProposeAlliance", { realmId: "west" });
  assert.equal(think(both, s, "west").filter((t) => t.type === "AcceptAlliance").length, 1);
});

test("a call to defence is a matter of honour and trust; wars of its own hold a bot back", () => {
  const called = (personality, change = () => {}, aff = []) => {
    const engine = make(aff, { west: personality ?? null });
    const s = start(engine);
    ally(s, "west", "north");
    change(s);
    const now = send(engine, s, "east", "DeclareWar", { realmId: "north" });
    return { engine, s: now, t: think(engine, now, "west").find((x) => x.type === "AnswerCallToArms") };
  };
  const yes = called("defensive");
  assert.equal(yes.t.payload.accept, true);
  assert.match(yes.t.why, /We join Northern Realm's defence against .*: we keep our word/);
  const after = send(yes.engine, yes.s, "west", yes.t.type, yes.t.payload);
  assert.ok(atWar(after, "west", "east"));
  assert.ok(after.realms.west.trust > yes.s.realms.west.trust);
  assert.equal(called("defensive", (s) => { s.realms.north.trust = 5; }).t.payload.accept, false, "an ally without honour");
  const busy = called("raider", (s) => { s.relations["south|west"] = { status: "war", since: 0, attacker: "south" }; });
  assert.equal(busy.t.payload.accept, false);
  assert.match(busy.t.why, /We stay out of .*: we have a war of our own/);
});

test("allies who border the enemy are called into a war, and asked again only days after a no", () => {
  const engine = make();
  let s = start(engine);
  ally(s, "west", "north");
  s.relations["east|west"] = { status: "war", since: 0, attacker: "west" };
  const calls = (from, to) => {
    let n = 0;
    for (let t = from; t < to; t += hours(1)) {
      s = structuredClone(engine.advanceTo(s, t));
      for (const o of think(engine, s, "west").filter((x) => x.type === "CallToArms")) { n += 1; assert.deepEqual(o.payload, { allyId: "north", enemyId: "east" }); s = send(engine, s, "west", o.type, o.payload); }
    }
    return n;
  };
  assert.equal(calls(hours(1), hours(25)), 1);
  s = send(engine, s, "north", "AnswerCallToArms", { callId: Object.keys(s.calls)[0], accept: false });
  assert.equal(calls(s.time + hours(1), s.time + days(G.calls.againAfterDays - 1)), 0);
});

test("the player is told beforehand what an ally would answer, by the ally's own rule (D-337)", () => {
  const told = (personality, change = () => {}) => {
    const engine = make([], { north: personality });
    const s = start(engine);
    ally(s, "west", "north");
    s.relations["east|west"] = { status: "war", since: 0, attacker: "west" };
    change(s);
    const forecast = callForecasts({ rules, world: engine.world, state: engine.visibleState(s, "bot_west"), realmId: "west" })["north|east"];
    const called = send(engine, s, "west", "CallToArms", { allyId: "north", enemyId: "east" });
    const { payload } = think(engine, called, "north").find((t) => t.type === "AnswerCallToArms");
    return { ...forecast, comes: payload.accept };
  };
  const bold = told("raider", (s) => { s.realms.west.trust = 90; });
  assert.deepEqual([bold.chance, bold.comes], ["likely", true]);
  const busy = told("defensive", (s) => { s.relations["north|south"] = { status: "war", since: 0, attacker: "south" }; });
  assert.deepEqual([busy.chance, busy.reason, busy.comes], ["unlikely", "ownWar", false]);
  const engine = make(), s = start(engine);
  ally(s, "west", "north");
  s.relations["east|west"] = { status: "war", since: 0, attacker: "west" };
  const all = () => Object.keys(callForecasts({ rules, world: engine.world, state: s, realmId: "west" }));
  assert.deepEqual(all(), ["north|east"]);
  Object.values(s.players).find((p) => p.realmId === "north").kind = "human";
  assert.deepEqual(all(), [], "nobody knows a player's mind");
});

test("the game tells the player as soon as his wars and allies change (D-337)", () => {
  const engine = make(friends), state = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "p", realmId: "west" }] }));
  ally(state, "west", "north");
  const host = createPlayerHost({ engine, state, playerId: "p", now: () => 0 });
  assert.deepEqual(host.getState().callForecasts, {});
  const r = host.submit(host.makeOrder("p", "DeclareWar", { realmId: "east" }));
  assert.ok(r.ok, r.reason);
  assert.deepEqual(Object.keys(r.state.callForecasts), ["north|east"]);
});

test("a victim's allies count when a bot thinks of war", () => {
  // One war at a time, to see which ones count.
  const one = { ...evenRules, data: { ...evenRules.data, bots: { ...evenRules.data.bots, global: { ...evenRules.data.bots.global, war: { ...evenRules.data.bots.global.war, maxWars: 1 } } } } };
  const engine = make([], { east: "aggressive_infantry" }, one);
  const wars = (change) => {
    const s = structuredClone(engine.advanceTo(start(engine), days(3)));
    // East holds Fenmoor and south's land is its ally's: only west and north are left to attack.
    ally(s, "east", "south");
    s.provinces.prov_fenmoor.owner = "east";
    for (const [id, a] of Object.entries(s.armies)) if (a.location === "prov_fenmoor" || a.owner !== "east") delete s.armies[id];
    Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field").units = { men_at_arms: 8, crossbowmen: 4 };
    change(s);
    return think(engine, s, "east", general).filter((t) => t.type === "DeclareWar");
  };
  const alone = wars(() => {});
  assert.equal(alone.length, 1);
  const odds = (t) => Number(/about ([\d.]+) times/.exec(t.why)[1]);
  const helped = wars((s) => { s.alliances.alliance_x = { id: "alliance_x", foundedAt: 0, members: Object.fromEntries(["west", "north"].map((r) => [r, { since: 0, leavesAt: null, scheduleId: null, expelVotes: {} }])) }; });
  assert.ok(!helped.length || odds(helped[0]) < odds(alone[0]));
  // An old war with a realm that has fallen keeps no bot busy, one that goes on does (D-289).
  const old = (status) => wars((s) => { s.relations[["east", "south"].sort().join("|")] = { status: "war", since: 0, attacker: "south" }; s.realms.south.status = status; for (const p of Object.values(s.provinces)) if (p.owner === "south") p.owner = "east"; });
  assert.deepEqual([old("eliminated").length, old("active").length], [1, 0]);
});

test("with 'bots accept every offer' on, that answer is the only one", () => {
  const engine = make(foes);
  let ms = 0;
  const host = createPlayerHost({ engine, state: engine.createGame({ gameSeed: 5, players: [{ id: "p", realmId: "north" }] }), playerId: "p", debug: true, speed: 1000, now: () => ms });
  host.setFriendlyBots(true);
  assert.ok(host.submit(host.makeOrder("p", "ProposeAlliance", { realmId: "west" })).ok);
  ms = hours(2) / 1000;
  assert.ok(allied(host.update(), "west", "north"));
  assert.deepEqual(host.botMind("west").thoughts.filter((t) => !t.ok), []);
});

test("the bots on All Europe find allies within four days, and no order is refused", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const engine = createEngine(r, { world });
  const bots = createBots(engine);
  let ms = 0;
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed: 2, players: [] }), speed: 1000, now: () => ms, bots });
  ms = days(4) / 1000;
  const s = host.update();
  assert.ok(Object.keys(s.alliances).length >= 2);
  for (const id of bots.ids(s)) assert.deepEqual(host.thoughts(id).filter((t) => !t.ok), [], id);
});

test("how well two rulers get on is drawn once per match: the same for both, all match long, different between matches (D-161)", () => {
  const engine = make([], {}, rules);
  const { rapport } = rules.data.bots.global.alliance;
  const luck = (s, realm, other) => { let x; think(engine, s, realm, (bot) => { x = 2 * bot.chance(`rapport/${[realm, other].sort().join("|")}`) - 1; return []; }); return x; };
  const plain = make();
  const drawn = new Set();
  for (let gameSeed = 1; gameSeed <= 20; gameSeed++) {
    const s = structuredClone(engine.createGame({ gameSeed, players: [] }));
    const x = luck(s, "west", "north");
    assert.equal(luck(s, "north", "west"), x);
    assert.equal(luck({ ...s, time: days(9) }, "west", "north"), x);
    const change = score(engine, s, "west", "north").score - score(plain, s, "west", "north").score;
    assert.ok(Math.abs(change - rapport * x) < 1e-9 && Math.abs(change) <= rapport);
    drawn.add(x);
  }
  assert.equal(drawn.size, 20);
  assert.ok([...drawn].some((x) => x > 0.3) && [...drawn].some((x) => x < -0.3));
});

test("a bot never gets the match's secret seed, only what is drawn from it", () => {
  const engine = make();
  const s = structuredClone(engine.createGame({ gameSeed: 987654321, players: [] }));
  let seen;
  think(engine, s, "west", (bot) => { seen = bot; return []; });
  assert.equal(seen.state.gameSeed, null);
  assert.ok(!JSON.stringify(seen.state).includes("987654321"));
});

test("a realm with little honour leaves an ally who is outnumbered in a war, now and then (D-332)", () => {
  // Every roll comes true; who betrays is then a question of the rules alone.
  const sure = { ...evenRules, data: { ...evenRules.data, bots: { ...evenRules.data.bots, global: { ...G, betrayal: { ...G.betrayal, share: 99 } } } } };
  const engine = make([], { west: "raider", north: "defensive" }, sure);
  const plan = (edit = () => {}, realm = "west", e = engine) => {
    const s = start(e);
    ally(s, "west", "north");
    for (const a of Object.values(s.alliances)) for (const m of Object.values(a.members)) m.since = 0;
    s.years = 2;
    s.relations["east|north"] = { status: "war", since: 0, attacker: "east" };
    for (const pid of ["prov_ironhold", "prov_fenmoor", "prov_highcrag"]) s.provinces[pid].owner = "east"; // the other side leads, and is the stronger
    edit(s);
    for (let h = 0; h < 24; h++) {
      const x = structuredClone(s);
      x.time = (x.time || days(10)) + hours(h);
      const t = think(e, x, realm).find((y) => y.type === "LeaveAlliance");
      if (t) return { ...t, s: x };
    }
    return null;
  };
  const t = plan();
  assert.match(t?.why ?? "", /Northern Realm is outnumbered in its war, and its land lies next to ours/);
  const gone = structuredClone(engine.advanceTo(send(engine, t.s, "west", "LeaveAlliance", {}), t.s.time + hours(25)));
  assert.ok(!allied(gone, "west", "north"));
  for (let h = 0; h < 24; h++) assert.ok(!think(engine, { ...gone, time: gone.time + days(3) + hours(h) }, "west").some((x) => x.type === "ProposeAlliance" && x.payload.realmId === "north"), "it doesn't crawl back");
  assert.equal(plan(() => {}, "north"), null, "an honourable realm keeps its word");
  assert.equal(plan((s) => { s.relations = {}; }), null, "nobody is in trouble");
  assert.equal(plan((s) => { for (const p of Object.values(s.provinces)) if (p.id !== "prov_ironhold" && p.owner === "east") p.owner = "west"; }), null, "not while its side leads");
  assert.equal(plan((s) => { s.time = days(50); }), null, "too late to gain by it");
  assert.equal(plan((s) => { s.players.bot_west.kind = "human"; }), null, "neither a steward nor the advisor betrays in a player's name");
  assert.ok(!Object.values(G.betrayal).includes(99));
});
