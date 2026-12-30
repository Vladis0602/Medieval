// Which soldiers a bot sends where, and when (M11, D-153).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours } from "../../engine/index.js";
import { armyLosses } from "../../engine/supply.js";
import { createBots } from "../../bots/index.js";
import { barracks } from "../../bots/barracks.js";
import { general } from "../../bots/general.js";
import { hoursToTake, lossBetween, marchTo, nextSeason } from "../../bots/campaign.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const make = (edit = () => {}, using = rules) => {
  const { map, scenario } = structuredClone(files);
  edit(map);
  return createEngine(using, { world: buildWorld(using, map, scenario) });
};
const engine = make();
const terrainOf = (pid, terrain) => (map) => { map.provinces.find((p) => p.id === pid).terrain = terrain; };
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");

/** East is a bot at war with west; its army stands in Ironhold, west's in Westmarch. */
function game({ time = 0, change = () => {}, on = engine } = {}) {
  const s = structuredClone(on.advanceTo(on.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), time));
  Object.assign(s.realms.east.resources, { gold: 5000, grain: 3000, timber: 2000, iron: 1000, horses: 200, manpower: 5000 });
  s.realms.east.upkeepUnpaid = false;
  change(s, field(s, "east"), field(s, "west"));
  return s;
}
const think = (behaviour, s, on = engine) => createBots(on, { behaviours: [behaviour] }).think(s, "bot_east");
/** What the bot itself is given, to ask the helpers. */
function botOf(s, on = engine) {
  let bot;
  createBots(on, { behaviours: [(b) => { bot = b; return []; }] }).think(s, "bot_east");
  return bot;
}
const moves = (thoughts) => thoughts.filter((t) => t.type === "Move").map((t) => t.payload.provinceId);

test("a march over a pass in Winter is known as one, costs more, and is never chosen for an attack", () => {
  const ready = (s, east, west) => {
    Object.assign(east, { units: { men_at_arms: 4 }, homes: {} });
    west.units = { levy_spearmen: 1 };
    s.provinces.prov_greenwood.fortLevel = 0;
  };
  const way = (time) => { const s = game({ time, change: ready }); return marchTo(botOf(s), field(s, "east"), "prov_greenwood"); };
  assert.equal(way(days(8)).winterPass, false);
  assert.equal(way(days(20)).winterPass, true, "Winter begins on the way");
  assert.ok(way(days(20)).lossPct > way(days(8)).lossPct);
  assert.ok(!moves(think(general, game({ time: days(20), change: ready }))).includes("prov_greenwood"));
});

test("the losses of a campaign are counted season by season, Winter for more by a cautious bot", () => {
  const s = game({ time: days(20) });
  const bot = botOf(s);
  const army = { ...field(s, "east"), units: { men_at_arms: 2 } };
  const per = (season) => armyLosses(rules, bot.world, bot.state, army, "prov_fenmoor", season).pctPerHour;
  assert.equal(nextSeason(bot, "winter"), days(21));
  assert.equal(nextSeason(bot, "autumn"), days(20), "now");
  const want = 24 * per("autumn") + 24 * per("winter") * (1 + bot.weights.winterCaution);
  assert.ok(Math.abs(lossBetween(bot, army, "prov_fenmoor", days(20), days(22)) - want) < 1e-9);
  assert.ok(hoursToTake(bot, "prov_westmarch") > hoursToTake({ ...bot, state: { provinces: { prov_westmarch: { fortLevel: 0 } } } }, "prov_westmarch"));
});

test("no knights into the forest: they stay home if enough others go", () => {
  const on = make((map) => { for (const p of ["prov_fenmoor", "prov_westmarch"]) terrainOf(p, "forest")(map); });
  const units = { men_at_arms: 5, knights: 1 };
  const send = (army) => think(general, game({ on, time: days(7), change: (s, east, west) => {
    Object.assign(east, { units: army, homes: {} });
    s.provinces.prov_greenwood.owner = "east";
    west.units = { levy_spearmen: 1 };
  } }), on);
  const split = send(units).find((t) => t.type === "Split");
  assert.deepEqual(split.payload.units, { knights: 1 });
  assert.match(split.why, /fight badly in/);
});

test("levies the harvest would call back stay home", () => {
  const start = (time) => think(general, game({ time, change: (s, east, west) => {
    Object.assign(east, { units: { levy_spearmen: 3, men_at_arms: 5 }, homes: { prov_ironhold: 3 } });
    west.units = { levy_spearmen: 1 };
  } }));
  const late = start(days(12)).find((t) => t.type === "Split");
  assert.equal(late?.payload.units.levy_spearmen, 3);
  assert.match(late.why, /harvest would call the levies back/);
  assert.ok(!start(days(1)).some((t) => /harvest/.test(t.why)));
});

test("an army abroad goes home before Winter catches it, unless the castle falls first", () => {
  const siege = (time, food) => {
    const on = make(terrainOf("prov_greenwood", "mountains"));
    return think(general, game({ on, time, change: (s, east) => {
      Object.assign(east, { units: { men_at_arms: 2 }, homes: {}, location: "prov_greenwood" });
      Object.assign(s.provinces.prov_greenwood, { food, fortLevel: 2, occupation: { realm: "east", since: 0, holdSince: null, stance: "blockade" } });
    } }), on);
  };
  assert.match(siege(days(20) + hours(18), 5)[0].why, /Winter would catch us/);
  assert.deepEqual(moves(siege(days(20) + hours(18), 0.1)), [], "nearly starved");
  assert.ok(!siege(days(9), 5).some((t) => /Winter/.test(t.why)), "still time");
});

test("an army its city can't feed spreads out over our land, without marching to and fro", () => {
  // The cities of the little map lie far apart. No war of its own choice: this is about hunger at home.
  const { bots } = rules.data;
  const far = { ...rules, data: { ...rules.data, bots: { ...bots, global: { ...bots.global, general: { ...bots.global.general, maxQuartersHours: 240 }, war: { ...bots.global.war, maxWars: 0 } } } } };
  const on = make(undefined, far);
  let s = game({ on, time: days(14), change: (x, east) => {
    x.relations = {};
    Object.assign(east, { units: { men_at_arms: 6, crossbowmen: 1 }, homes: {} });
    Object.assign(x.provinces.prov_fenmoor, { owner: "east" });
    for (const [id, a] of Object.entries(x.armies)) if (a.location === "prov_fenmoor") delete x.armies[id];
  } });
  const bot = botOf(s, on);
  const loss = (st) => Object.values(st.armies).filter((a) => a.owner === "east" && a.role === "field").reduce((sum, a) => sum + armyLosses(rules, bot.world, st, a, a.location, "autumn").pctPerHour, 0);
  const before = loss(s);
  const said = [];
  for (let h = 0; h < 120; h++) {
    for (const { type, payload, why } of think(general, s, on)) {
      const r = on.applyOrder(s, order("bot_east", type, payload, s.time), s.time);
      assert.ok(r.ok, `${type}: ${r.reason}`);
      s = r.state;
      said.push(why);
    }
    s = structuredClone(on.advanceTo(s, s.time + hours(1)));
  }
  assert.ok(said.some((w) => /quarter in/.test(w)), said.join("\n"));
  assert.ok(new Set(said.filter((w) => /quarter in/.test(w))).size >= 2, "to two cities");
  assert.ok(loss(s) < before);
  assert.ok(said.length < 12, `${said.length} orders`);
});

test("soldiers are picked for the land where the bot expects to fight", () => {
  const pick = (terrain) => {
    const on = make((map) => { for (const p of map.provinces) if (["prov_greenwood", "prov_fenmoor"].includes(p.id)) p.terrain = terrain; });
    return think(barracks, game({ on, time: days(7), change: (s, east) => {
      s.provinces.prov_ironhold.buildings = { training_grounds: 3, archery_range: 3, stables: 3 };
      east.units = { levy_spearmen: 3, light_cavalry: 0.6 };
    } }), on)[0];
  };
  const picks = ["steppe", "forest", "hills"].map(pick);
  assert.match(picks[1].why, /forest/i);
  assert.ok(new Set(picks.map((t) => t.payload.unit)).size > 1, picks.map((t) => t.payload.unit).join());
  for (const t of picks) assert.equal(t.type, "Recruit");
});
