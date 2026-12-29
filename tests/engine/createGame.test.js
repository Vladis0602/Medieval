// createGame: the initial state of a match from map + scenario (M3), on the 5-province test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, createGame, atWar, relationStatus, days, SCHEMA_VERSION } from "../../engine/index.js";
import { fortHp } from "../../engine/combat.js";
import { fingerprint } from "../../host/headless.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const HUMAN = [{ id: "player_1", realmId: "west" }];
const fresh = (opts = {}) => engine.createGame({ gameSeed: 7, players: HUMAN, ...opts });

test("the state records the map and scenario and is plain JSON", () => {
  const s = fresh();
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.equal(s.mapId, "tiny");
  assert.equal(s.scenarioId, "duel");
  assert.equal(s.time, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

test("every province gets its owner, fort, fort HP, start buildings and morale", () => {
  const p = fresh().provinces;
  assert.deepEqual(Object.keys(p), world.provinceIds);
  assert.deepEqual(p.prov_westmarch, {
    id: "prov_westmarch", owner: "west", fortLevel: 3, fortHp: fortHp(rules, 3, "plains"), food: 4,
    buildings: { market_town: 1, training_grounds: 1 }, construction: [], recruitment: [], slipway: [], morale: 70,
    occupation: null, penalties: [], captureChoice: null, conquest: null, raid: null,
    levyPool: rules.terrain.levyPool.plains * 70 / 100, muster: [], foraged: {}, ruins: {}, borderForts: {}, garrisonDue: null, // full at the start (D-114)
  });
  assert.deepEqual(p.prov_ironhold.buildings, { market_town: 1, training_grounds: 1 });
  assert.deepEqual(p.prov_greenwood.buildings, {});
  assert.equal(p.prov_fenmoor.owner, "minor_fenmoor");
  assert.equal(p.prov_highcrag.fortLevel, 0);
  assert.equal(p.prov_highcrag.fortHp, 0);
  // Hill forts are tougher (terrain.json forts.hpMultiplier), so the same level has more HP.
  assert.ok(p.prov_ironhold.fortHp > p.prov_westmarch.fortHp);
  // Morale: realm override > realm start morale > scenario default.
  assert.deepEqual(world.provinceIds.map((id) => p[id].morale), [70, 70, 70, 65, 50]);
});

test("a realm's own start buildings join the default ones, in its capital only (D-219)", () => {
  const scenario = structuredClone(files.scenario);
  scenario.realms.find((r) => r.id === "west").startBuildings = { capital: { market_town: 2, granary: 1 } };
  const p = createEngine(rules, { world: buildWorld(rules, files.map, scenario) }).createGame({ gameSeed: 7, players: HUMAN }).provinces;
  assert.deepEqual(p.prov_westmarch.buildings, { market_town: 2, training_grounds: 1, granary: 1 });
  assert.deepEqual(p.prov_ironhold.buildings, { market_town: 1, training_grounds: 1 });
  assert.deepEqual(p.prov_greenwood.buildings, {});
});

test("realms get their capital, ruler and treasury; minors are realms without an economy", () => {
  const s = fresh();
  assert.deepEqual(Object.keys(s.realms), ["west", "east", "minor_fenmoor"]);
  assert.deepEqual(s.realms.west, {
    id: "west", status: "active", capital: "prov_westmarch", rulerId: "char_1",
    resources: { gold: 1200, grain: 300, timber: 200, iron: 100, horses: 20 }, upkeepUnpaid: false, deeds: [], leftAlliance: null, trust: 50, taxes: { level: "normal", since: null },
  });
  assert.equal(s.realms.east.capital, "prov_ironhold");
  assert.equal(s.realms.east.rulerId, "char_4");
  assert.deepEqual(s.realms.east.resources, files.scenario.defaults.startResources);
  assert.deepEqual(s.realms.minor_fenmoor, { id: "minor_fenmoor", status: "active", capital: null, rulerId: null, resources: {}, deeds: [], leftAlliance: null, trust: null, taxes: null });
});

test("rulers and commanders become characters at their capital", () => {
  const c = fresh().characters;
  assert.deepEqual(Object.keys(c), ["char_1", "char_2", "char_3", "char_4", "char_5"]);
  assert.deepEqual(c.char_1, {
    id: "char_1", realmId: "west", role: "ruler", name: "Aldric the Fair", age: 40, martial: 6, traits: ["just"],
    status: "free", location: "prov_westmarch", armyId: null, travel: null, captivity: null, wins: 0,
  });
  assert.deepEqual([c.char_2.role, c.char_2.name, c.char_2.traits], ["commander", "Sir Bertram", ["brave", "cavalry_master"]]);
  // Generated commanders keep the scenario's martial; name, age and traits are rolled (D-128).
  assert.deepEqual(c.char_3, {
    id: "char_3", realmId: "west", role: "commander", name: "Hugues de Nesle", age: 38, martial: 5, traits: ["cautious"],
    status: "free", location: "prov_westmarch", armyId: null, travel: null, captivity: null, wins: 0, generated: true,
  });
  assert.deepEqual([c.char_4.role, c.char_4.realmId, c.char_5.name], ["ruler", "east", "Margrave Ulrich"]);
});

test("realms start with their army at the capital and a free garrison per fortified province; minors with their garrison", () => {
  const a = fresh().armies;
  const base = { commanderId: null, move: null, wait: null, road: null, raiding: false, forced: false, pack: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  assert.deepEqual(a, {
    army_1: { id: "army_1", owner: "west", location: "prov_westmarch", units: { levy_spearmen: 3, levy_bowmen: 1, knights: 1 }, ...base, role: "field" },
    army_2: { id: "army_2", owner: "east", location: "prov_ironhold", units: { levy_spearmen: 2, levy_bowmen: 1, crossbowmen: 1 }, ...base, role: "field" },
    army_3: { id: "army_3", owner: "minor_fenmoor", location: "prov_fenmoor", units: { levy_spearmen: 2, crossbowmen: 1 }, ...base, role: "garrison" },
    // Realms' free garrisons (D-097): fortifications.garrisonLevies of the fort level (Highcrag has no fort).
    army_4: { id: "army_4", owner: "west", location: "prov_westmarch", units: { levy_spearmen: 3 }, ...base, role: "garrison" },
    army_5: { id: "army_5", owner: "west", location: "prov_greenwood", units: { levy_spearmen: 1 }, ...base, role: "garrison" },
    army_6: { id: "army_6", owner: "east", location: "prov_ironhold", units: { levy_spearmen: 3 }, ...base, role: "garrison" },
  });
});

test("a minor without its own garrison list gets the default one", () => {
  const w = buildWorld(rules, files.map, { ...structuredClone(files.scenario), minors: { garrisons: { default: [{ unit: "levy_bowmen", count: 2 }] } } });
  const s = createGame(rules, w, { gameSeed: 1 });
  assert.deepEqual(s.armies.army_3.units, { levy_bowmen: 2 });
});

test("starting wars are set and logged", () => {
  const s = fresh();
  assert.deepEqual(s.relations, { "east|west": { status: "war", since: 0, attacker: null } });
  assert.equal(atWar(s, "west", "east"), true);
  assert.equal(atWar(s, "east", "west"), true);
  assert.equal(relationStatus(s, "west", "minor_fenmoor"), "peace");
  assert.deepEqual(s.events.map((e) => [e.type, e.payload]), [
    ["GameStarted", { mapId: "tiny", scenarioId: "duel" }],
    ["WarDeclared", { a: "west", b: "east", cause: "scenario" }],
  ]);
});

test("players: humans as given, a bot for every other major realm, none for minors", () => {
  assert.deepEqual(fresh().players, {
    player_1: { id: "player_1", realmId: "west", kind: "human", status: "active", difficulty: "normal", steward: null, realmOrders: [] },
    bot_east: { id: "bot_east", realmId: "east", kind: "bot", status: "active", difficulty: null, steward: null, realmOrders: [] },
  });
  const allBots = engine.createGame({ gameSeed: 7 });
  assert.deepEqual(Object.keys(allBots.players), ["bot_west", "bot_east"]);
});

test("createGame rejects bad player setups", () => {
  assert.throws(() => fresh({ players: [{ id: "p", realmId: "north" }] }), /needs a major realm/);
  assert.throws(() => fresh({ players: [{ id: "p", realmId: "minor_fenmoor" }] }), /needs a major realm/);
  assert.throws(() => fresh({ players: [{ id: "p", realmId: "west" }, { id: "q", realmId: "west" }] }), /more than one player/);
  assert.throws(() => fresh({ players: [{ id: "bot_east", realmId: "west" }] }), /duplicate player id/);
  assert.throws(() => fresh({ gameSeed: undefined }), /gameSeed/);
});

test("createGame is deterministic and does not touch the world", () => {
  assert.equal(fingerprint(fresh()), fingerprint(fresh()));
  const before = JSON.stringify(world);
  const s = fresh();
  s.provinces.prov_westmarch.buildings.market_town = 5;
  s.characters.char_1.traits.push("brave");
  assert.equal(JSON.stringify(world), before);
  assert.deepEqual(fresh().provinces.prov_westmarch.buildings, { market_town: 1, training_grounds: 1 });
});

test("the engine runs the new game, and refuses a state from another map", () => {
  const later = engine.advanceTo(fresh(), days(2));
  assert.equal(later.tick, (days(2) / rules.time.economyTickMs));
  const noMorale = (provs) => Object.fromEntries(Object.entries(provs).map(([id, { morale, levyPool, ...rest }]) => [id, rest]));
  assert.deepEqual(noMorale(later.provinces), noMorale(fresh().provinces), "only morale and the levy pools drift (M4, M6)");

  const other = createEngine(rules).createState({
    gameSeed: 1, mapId: "elsewhere", scenarioId: "duel", realms: [{ id: "west" }], players: [],
  });
  assert.throws(() => engine.advanceTo(other, 0), /state is for elsewhere\/duel/);
  assert.throws(() => createEngine(rules).createGame({ gameSeed: 1 }), /needs an engine created with a world/);
});

test("difficulty changes the player's own start and nothing else (D-163)", () => {
  const start = (difficulty) => fresh({ players: [{ id: "player_1", realmId: "west", difficulty }] });
  const normal = start(undefined);
  assert.equal(normal.players.player_1.difficulty, "normal");
  assert.equal(normal.players.bot_east.difficulty, null);
  for (const id of ["easy", "hard"]) {
    const { startResourcesPct, startMoraleAdd } = rules.data.difficulty.levels[id];
    const s = start(id);
    for (const [r, n] of Object.entries(normal.realms.west.resources)) assert.equal(s.realms.west.resources[r], Math.round((n * startResourcesPct) / 100));
    for (const pid of world.provinceIds) {
      if (normal.provinces[pid].owner !== "west") { assert.deepEqual(s.provinces[pid], normal.provinces[pid]); continue; }
      const morale = normal.provinces[pid].morale + startMoraleAdd;
      assert.equal(s.provinces[pid].morale, morale);
      assert.ok(Math.abs(s.provinces[pid].levyPool - rules.terrain.levyPool[world.provinces[pid].terrain] * morale / 100) < 1e-9, "the pool is still full");
    }
    const rest = (g) => ({ ...g, players: null, provinces: null, realms: { ...g.realms, west: { ...g.realms.west, resources: null } } });
    assert.deepEqual(rest(s), rest(normal));
  }
  assert.throws(() => start("godlike"), /unknown difficulty/);
  assert.throws(() => start("constructor"), /unknown difficulty/);
  assert.throws(() => fresh({ players: [{ id: "b", realmId: "west", kind: "bot", difficulty: "easy" }] }), /can't have a difficulty/);
});
