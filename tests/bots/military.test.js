// How bots train, fortify and lead their armies (M11, D-148).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, FORT_ID } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { barracks } from "../../bots/barracks.js";
import { castles } from "../../bots/castles.js";
import { general } from "../../bots/general.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const G = rules.data.bots.global;
const RICH = { gold: 5000, grain: 3000, timber: 2000, iron: 1000, horses: 200, manpower: 5000 };

/** East is a bot at war with west; its army stands in Ironhold, west's in Westmarch. */
function game({ time = 0, change = () => {} } = {}) {
  const s = structuredClone(engine.advanceTo(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), time));
  Object.assign(s.realms.east.resources, RICH);
  s.realms.east.upkeepUnpaid = false;
  change(s, field(s, "east"), field(s, "west"));
  return s;
}
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const think = (behaviour, s) => createBots(engine, { behaviours: [behaviour] }).think(s, "bot_east");
const moves = (thoughts) => thoughts.filter((t) => t.type === "Move").map((t) => t.payload.provinceId);
function obey(s, thoughts) {
  for (const { type, payload } of thoughts) {
    const r = engine.applyOrder(s, order("bot_east", type, payload, s.time), s.time);
    assert.ok(r.ok, `${type}: ${r.reason}`);
    s = r.state;
  }
  return structuredClone(s);
}
const strong = (s, east) => { east.units = { men_at_arms: 6, crossbowmen: 3 }; };
const peace = (s) => { s.relations = {}; };

test("an army strong enough takes a neighbouring province, with an order to slip away home", () => {
  const thoughts = think(general, game({ change: strong }));
  assert.ok(["prov_fenmoor", "prov_greenwood"].includes(moves(thoughts)[0]));
  assert.match(thoughts.find((t) => t.type === "Move").why, /gains us most for the time/);
  assert.ok(thoughts.some((t) => t.type === "SetStandingOrder" && t.payload.provinceId === "prov_ironhold"));
  assert.deepEqual(moves(think(general, game({ change: (s, e) => { e.units = { men_at_arms: 2 }; } }))), [], "too few companies");
});

test("no more go than the land feeds: the others are split off and stay", () => {
  const s = game({ change: (s, e) => { e.units = { levy_spearmen: 10, men_at_arms: 4 }; } });
  const thoughts = think(general, s);
  const split = thoughts.find((t) => t.type === "Split");
  assert.deepEqual(Object.keys(split.payload.units), ["levy_spearmen"], "levies stay first");
  const after = obey(s, thoughts);
  const mine = Object.values(after.armies).filter((a) => a.owner === "east" && a.role === "field");
  assert.equal(mine.length, 2);
  assert.equal(mine.filter((a) => a.move).length, 1);
});

test("a cautious bot doesn't set out in Winter", () => {
  const thin = (s, e) => { e.units = { men_at_arms: 4, crossbowmen: 1 }; };
  assert.deepEqual(moves(think(general, game({ time: days(21), change: thin }))), []);
});

test("it marches against an invader it beats, and stands in its capital against one it doesn't", () => {
  const at = (mine, theirs) => (s, east, west) => {
    Object.assign(east, { units: mine, location: "prov_highcrag" });
    Object.assign(west, { units: theirs, location: "prov_ironhold" });
    s.realms.east.capital = "prov_ironhold";
  };
  const win = think(general, game({ change: at({ men_at_arms: 8, crossbowmen: 4 }, { levy_spearmen: 2 }) }));
  assert.deepEqual(moves(win), ["prov_ironhold"]);
  assert.match(win[0].why, /the forecast says we beat them/);
  assert.deepEqual(moves(think(general, game({ change: at({ levy_bowmen: 1 }, { men_at_arms: 9 }) }))), []);
  const near = (s, east, west) => {
    Object.assign(s.provinces.prov_fenmoor, { owner: "east" });
    for (const [id, a] of Object.entries(s.armies)) if (a.location === "prov_fenmoor") delete s.armies[id];
    Object.assign(east, { units: { levy_bowmen: 2 }, location: "prov_highcrag" });
    Object.assign(west, { units: { men_at_arms: 9 }, location: "prov_fenmoor" });
  };
  const hide = think(general, game({ change: near }));
  assert.deepEqual(moves(hide), ["prov_ironhold"]);
  assert.match(hide[0].why, /near our capital and too strong/);
});

test("armies in one city merge, small ones march to the biggest", () => {
  const second = (location) => (s, east) => {
    peace(s);
    s.armies.army_x = { ...structuredClone(east), id: "army_x", units: { men_at_arms: 1 }, homes: {}, commanderId: null, location };
  };
  assert.deepEqual(think(general, game({ change: second("prov_ironhold") }))[0].type, "Merge");
  const crowd = think(general, game({ change: (s, east) => {
    second("prov_fenmoor")(s, east);
    Object.assign(east, { units: { men_at_arms: 18 }, location: "prov_fenmoor" }); // abroad: at home the city would have to feed them
    s.armies.army_x.units = { men_at_arms: 3 };
    s.armies.army_y = { ...structuredClone(s.armies.army_x), id: "army_y", units: { men_at_arms: 2 } };
    s.armies.army_z = { ...structuredClone(s.armies.army_x), id: "army_z", units: { men_at_arms: 1 } };
  } })).filter((t) => t.type === "Merge").map((t) => [t.payload.armyId, t.payload.intoArmyId]);
  assert.deepEqual(crowd, [["army_y", "army_2"], ["army_z", "army_x"]], "only what fits (D-269)");
  const join = think(general, game({ change: second("prov_highcrag") })).filter((t) => t.payload.armyId === "army_x");
  assert.deepEqual(moves(join), ["prov_ironhold"]);
});

test("an army abroad goes home when hunger wastes it, but not a day before the castle falls", () => {
  const abroad = (food) => (s, east) => {
    Object.assign(east, { units: { men_at_arms: 14 }, homes: {}, location: "prov_greenwood" });
    Object.assign(s.provinces.prov_greenwood, { food, occupation: { realm: "east", since: 0, stance: "blockade" } });
  };
  const go = think(general, game({ change: abroad(2) }));
  assert.match(go[0].why, /wastes our army/);
  assert.deepEqual(moves(go), ["prov_ironhold"]);
  assert.deepEqual(moves(think(general, game({ change: abroad(0.2) }))), []);
});

test("with nothing in reach it declares war on a weaker neighbour, by aggression, never in Winter", () => {
  const rich = (s, east, west) => {
    peace(s);
    west.location = "prov_greenwood";
    Object.assign(s.provinces.prov_fenmoor, { owner: "east" });
    for (const [id, a] of Object.entries(s.armies)) if (a.location === "prov_fenmoor") delete s.armies[id];
    Object.assign(s.provinces.prov_westmarch, { owner: "east" });
    east.units = { men_at_arms: 8, crossbowmen: 4 };
  };
  const war = (time) => think(general, game({ time, change: rich })).filter((t) => t.type === "DeclareWar");
  assert.deepEqual(war(days(3)).map((t) => t.payload), [{ realmId: "west" }]);
  assert.match(war(days(3))[0].why, /^War on .* times as strong/);
  assert.deepEqual(war(days(1)), [], "too early");
  assert.deepEqual(war(days(21)), [], "winter");
  // Strong enough, but no army could set out for a province there: no war that takes nothing (D-337).
  const apart = (s, east, west) => {
    rich(s, east, west);
    east.units = { men_at_arms: 3 };
    for (let i = 0; i < 4; i++) s.armies[`army_part${i}`] = { ...structuredClone(east), id: `army_part${i}`, commanderId: null };
  };
  assert.deepEqual(think(general, game({ time: days(3), change: apart })).filter((t) => t.type === "DeclareWar"), [], "nobody to send");
});

test("it trains the best addition to its army, within a share of its income, and scouts first", () => {
  const noScout = (s, e) => { s.provinces.prov_ironhold.buildings = { training_grounds: 3, archery_range: 2, stables: 1 }; e.units = { men_at_arms: 6 }; };
  const [scout] = think(barracks, game({ time: days(7), change: (s, e) => { noScout(s, e); e.units = { levy_spearmen: 7 }; } }));
  assert.ok(rules.units[scout.payload.unit].scout, scout.why);
  assert.match(scout.why, /sees beyond/);
  const [t] = think(barracks, game({ time: days(7), change: (s, e) => { noScout(s, e); e.units = { levy_spearmen: 3 }; } }));
  assert.equal(t.type, "Recruit");
  assert.match(t.why, /best addition to our army/);
  assert.deepEqual(think(barracks, game({ time: days(7), change: (s, e) => { noScout(s, e); e.units = { men_at_arms: 40 }; } })), [], "the army costs enough");
});

test("nobody is trained whom the grain in store can't feed, and grain promised by an ally doesn't count", () => {
  const eats = (grain, trades = {}) => think(barracks, game({ time: days(7), change: (s, e) => {
    s.provinces.prov_ironhold.buildings = { training_grounds: 3, archery_range: 2, stables: 1 };
    e.units = { levy_spearmen: 30 };
    s.realms.east.resources.grain = grain;
    s.trades = trades;
  } }));
  assert.equal(eats(50_000)[0].type, "Recruit");
  assert.deepEqual(eats(1000), []);
  const promised = { t: { id: "t", from: "west", to: "east", give: { grain: 500 }, get: { gold: 1 }, suspended: null, route: { loss: 0 } } };
  assert.deepEqual(eats(1000, promised), []);
});

test("a realm that can't feed a garrison builds no walls, except next to an enemy", () => {
  const food = (grain, calm) => think(castles, game({ time: days(7), change: (s, e) => { if (calm) peace(s); e.units = { levy_spearmen: 60 }; s.realms.east.resources.grain = grain; } }));
  assert.equal(food(50_000, true)[0]?.type, "Build");
  assert.deepEqual(food(100, true), []);
  assert.equal(food(100, false)[0]?.type, "Build");
});

test("a unit without the building gets the building; the price is kept from the other behaviours", () => {
  const bare = (s, east) => { s.provinces.prov_ironhold.buildings = {}; east.units = { levy_spearmen: 3 }; };
  const [t] = think(barracks, game({ time: days(7), change: bare }));
  assert.equal(t.type, "Build");
  assert.match(t.why, /needed for/);
  assert.deepEqual(think(barracks, game({ time: days(7), change: (s, e) => { bare(s, e); s.realms.east.resources.gold = 10; } })), []);
});

test("it answers what its scouts have seen: cavalry brings out other soldiers than archers do", () => {
  const met = (units) => (s, east, west) => {
    s.provinces.prov_ironhold.buildings = { training_grounds: 3, archery_range: 3, stables: 3 };
    east.units = { levy_spearmen: 2, light_cavalry: 0.5 };
    Object.assign(west, { units, location: "prov_ironhold" });
  };
  const pick = (units) => think(barracks, game({ time: days(7), change: met(units) }))[0]?.payload.unit;
  const [a, b] = [pick({ levy_bowmen: 8 }), pick({ men_at_arms: 8 })];
  assert.ok(a && b);
  assert.notEqual(a, b);
});

test("forts rise where the land faces another realm, as high as the personality asks, one at a time", () => {
  const low = { change: (s) => { s.provinces.prov_ironhold.fortLevel = 1; } };
  const [t, ...more] = think(castles, game(low));
  assert.equal(more.length, 0);
  assert.equal(t.payload.building, FORT_ID);
  assert.match(t.why, /faces|guards|holds the way in/);
  assert.deepEqual(think(castles, obey(game(low), [t])), []);
  assert.deepEqual(think(castles, game({ change: (s) => { low.change(s); s.realms.east.resources.gold = G.castles.keepGold; } })), []);
});

test("the bots play a fortnight on All Europe: provinces change hands, nothing is refused, no debts but for realms that lost land", async () => {
  const { rules: r, world } = await loadWorld("europe_full", "1200");
  const e = createEngine(r, { world });
  const bots = createBots(e);
  let ms = 0;
  const host = createLocalHost({ engine: e, state: e.createGame({ gameSeed: 3, players: [] }), speed: 1000, now: () => ms, bots });
  ms = days(14) / 1000;
  const s = host.update();
  for (const id of bots.ids(s)) {
    assert.deepEqual(host.thoughts(id).filter((t) => !t.ok), [], id);
    const { realmId } = s.players[id];
    if (!s.events.some((x) => x.type === "ProvinceCaptured" && x.payload.from === realmId)) assert.equal(s.realms[realmId].upkeepUnpaid, false, id);
  }
  const taken = s.events.filter((x) => x.type === "ProvinceCaptured");
  assert.ok(taken.length >= 5, `${taken.length} captures`);
  assert.ok(taken.some((x) => x.time < days(7) + hours(1)), "the first within a week");
});

test("the bots' guesses about armies are in today's prices (D-213)", () => {
  // A change of the prices in units.json must bring these numbers along, or bots misjudge every army they can't count.
  const { intel, barracks, lords, spoils } = rules.data.bots.global;
  const usual = Object.entries(barracks.expected);
  const company = usual.reduce((s, [u, n]) => s + rules.units[u].value * n, 0) / usual.reduce((s, [, n]) => s + n, 0);
  const near = (value, companies, what) => assert.ok(Math.abs(value / (companies * company) - 1) < 0.15, `${what}: ${value} for ${companies} companies of ${company.toFixed(0)}`);
  near(intel.companyValue, 1, "intel.companyValue");
  near(barracks.investValue, 3.6, "barracks.investValue");
  near(lords.appointFrom, 5.4, "lords.appointFrom");
  near(spoils.unseenPower, 1.8, "spoils.unseenPower");
});
