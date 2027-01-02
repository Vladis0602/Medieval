// Build planning, captured provinces and raids (M11, D-151).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, provinceSlots } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { builder } from "../../bots/builder.js";
import { castles } from "../../bots/castles.js";
import { general } from "../../bots/general.js";
import { spoils } from "../../bots/spoils.js";
import { works } from "../../bots/works.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const worldOf = (personality, link = null) => {
  const { map, scenario } = structuredClone(files);
  scenario.realms.find((r) => r.id === "east").botPersonality = personality;
  if (link) for (const p of map.provinces) for (const n of p.neighbors) if ([p.id, n.id].sort().join() === link.sort().join()) n.link = "pass";
  return buildWorld(rules, map, scenario);
};
const G = rules.data.bots.global;

/** East holds what `owns` says; its army and west's stand where told. */
function game({ personality = "balanced_castles", link, time = 0, change = () => {} } = {}) {
  const engine = createEngine(rules, { world: worldOf(personality, link) });
  const s = structuredClone(engine.advanceTo(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }), time));
  Object.assign(s.realms.east.resources, { gold: 5000, grain: 3000, timber: 1000, iron: 500, horses: 50, manpower: 3000 });
  s.realms.east.upkeepUnpaid = false;
  const field = (realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
  change(s, field("east"), field("west"));
  const think = (behaviour, state = s) => createBots(engine, { behaviours: [behaviour] }).think(state, "bot_east");
  const obey = (thoughts, state = s) => {
    for (const { type, payload } of thoughts) {
      const r = engine.applyOrder(state, order("bot_east", type, payload, state.time), state.time);
      assert.ok(r.ok, `${type}: ${r.reason}`);
      state = r.state;
    }
    return structuredClone(state);
  };
  return { engine, s, think, obey };
}

test("goods that pile up are worth little: a full barn stops the building of farms", () => {
  const grain = (n) => {
    const { think, obey, s } = game({ change: (x) => { x.realms.east.resources.grain = n; } });
    let state = s;
    const built = [];
    for (let i = 0; i < 4; i++) { const t = think(builder, state); if (!t.length) break; built.push(t[0].payload.building); state = obey(t, state); }
    return built.filter((b) => b === "farmland").length;
  };
  assert.ok(grain(G.builder.glut.grain + 1000) <= grain(500));
});

test("with few slots left only the kinds of building that earn most there once grown get them", () => {
  const run = (slots) => {
    const g = game({ change: (x) => {
      for (const p of Object.values(x.provinces)) if (p.owner === "east" && p.id !== "prov_highcrag") p.owner = "west";
      x.realms.east.capital = "prov_ironhold"; // Highcrag has no slot of a capital
      const all = provinceSlots(rules.buildings, worldOf("balanced_castles").provinces.prov_highcrag, false);
      x.provinces.prov_highcrag.buildings = Object.fromEntries(["training_grounds", "archery_range", "stables", "siege_workshop"].slice(0, all - slots).map((b) => [b, 1]));
    } });
    let state = g.s;
    const built = new Set();
    for (let i = 0; i < 12; i++) {
      const t = g.think(builder, state);
      if (!t.length) break;
      built.add(t[0].payload.building);
      state = g.obey(t, state);
      state.provinces.prov_highcrag.buildings[t[0].payload.building] = (state.provinces.prov_highcrag.buildings[t[0].payload.building] ?? 0) + 1;
      state.provinces.prov_highcrag.construction = [];
      state.realms.east.resources.gold = 5000;
    }
    built.delete("road");
    return [...built];
  };
  const one = run(1);
  const more = run(3);
  assert.equal(one.length, 1);
  assert.ok(more.length > 1 && more.includes(one[0]), `${one} / ${more}`);
});

test("a captured province: kept whole when safe, robbed when it will be lost, by plunderers sooner", () => {
  const taken = (personality, enemy, mine) => game({ personality, change: (s, east, west) => {
    Object.assign(s.provinces.prov_greenwood, { owner: "east", morale: 70, buildings: { market_town: 2, church: 2, farmland: 1 }, captureChoice: { realm: "east", until: hours(20) } });
    Object.assign(east, { location: "prov_greenwood", units: { men_at_arms: mine }, homes: {} });
    Object.assign(west, { location: "prov_westmarch", units: { men_at_arms: enemy }, homes: {} });
  } });
  const choice = (...a) => taken(...a).think(spoils)[0]?.payload.option ?? "occupy";
  assert.equal(choice("defensive", 1, 12), "occupy");
  assert.notEqual(choice("raider", 12, 2), "occupy");
  const g = taken("raider", 12, 2);
  const [t] = g.think(spoils);
  assert.match(t.why, /Greenwood: we have about a \d+% chance of keeping it/);
  const after = g.obey([t]);
  assert.ok(after.realms.east.resources.gold > g.s.realms.east.resources.gold);
  assert.deepEqual(g.think(spoils, after), []);
});

test("a castle at war gets a Granary, and roads shorten the way to the border; not in the first days", () => {
  const at = (time, change) => game({ time, change: (s) => { s.provinces.prov_fenmoor.owner = "east"; change?.(s); } }).think(works);
  assert.deepEqual(at(hours(24)), []);
  const [t] = at(days(G.works.fromDay), (s) => { s.provinces.prov_fenmoor.fortLevel = 3; delete s.provinces.prov_fenmoor.buildings.granary; });
  assert.equal(t.type, "Build");
  assert.match(t.why, /must hold out longer|saves our marches/);
  assert.deepEqual(at(days(G.works.fromDay) + hours(1)), [], "once a day");
  assert.deepEqual(at(days(G.works.fromDay), (s) => { s.realms.east.resources.gold = 100; }), []);
});

test("a castle that holds a pass into another realm is built one level higher", () => {
  const level = (link) => {
    const { think } = game({ link, change: (s) => { Object.assign(s.provinces.prov_fenmoor, { owner: "east", fortLevel: 3 }); s.provinces.prov_ironhold.fortLevel = 4; s.provinces.prov_highcrag.fortLevel = 4; } });
    return think(castles)[0];
  };
  assert.equal(level(null), undefined);
  const t = level(["prov_fenmoor", "prov_westmarch"]) ?? level(["prov_fenmoor", "prov_greenwood"]);
  assert.equal(t.payload.provinceId, "prov_fenmoor");
  assert.match(t.why, /holds the way in from/);
});

test("a plunderer with nothing to take raids, goes home with the loot and stops there", () => {
  const start = (personality) => game({ personality, change: (s, east, west) => {
    Object.assign(east, { units: { men_at_arms: 1, light_cavalry: 3 }, homes: {} });
    Object.assign(west, { units: { men_at_arms: 30 }, location: "prov_fenmoor", road: { a: "prov_fenmoor", b: "prov_ironhold", f: 0.49 } }); // in sight, and too strong to go conquering beside it
  } });
  assert.ok(!start("balanced_castles").think(general).some((t) => t.type === "Pillage"));
  const g = start("raider");
  const thoughts = g.think(general);
  const types = thoughts.map((t) => t.type);
  assert.ok(types.indexOf("Pillage") >= 0 && types.indexOf("Pillage") < types.indexOf("Move"), types.join());
  const s = g.obey(thoughts);
  const army = Object.values(s.armies).find((a) => a.owner === "east" && a.raiding);
  const there = structuredClone(s);
  Object.assign(there.armies[army.id], { location: army.move.dest, move: null });
  there.provinces[army.move.dest].raid = { realm: "east", since: there.time - hours(G.general.raidHours), loot: {}, moraleSteps: 0, strikes: 0 };
  assert.match(g.think(general, there).find((t) => t.type === "Move").why, /bring the loot home/);
  const back = structuredClone(s);
  Object.assign(back.armies[army.id], { location: "prov_ironhold", move: null });
  assert.equal(g.think(general, back)[0].type, "StopPillage");
});

test("a bot knows its own realm, and anew when the borders change", () => {
  const seen = [];
  const { think, s } = game();
  const look = (bot) => { seen.push(bot.self); return []; };
  think(look);
  s.provinces.prov_fenmoor.owner = "east";
  think(look, s);
  const [before, after] = seen;
  assert.deepEqual(before.chokepoints.map((c) => `${c.pid} ${c.to} ${c.link}`).sort(), ["prov_highcrag prov_fenmoor strait", "prov_ironhold prov_greenwood pass"]);
  assert.deepEqual(after.chokepoints.map((c) => c.to), ["prov_greenwood"]);
  assert.notDeepEqual(before.fit, after.fit);
  for (const p of Object.values(s.provinces)) if (p.owner === "east") p.owner = "west";
  think(look, s);
  assert.equal(seen[2], null);
});
