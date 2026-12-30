// Fog of war (M9, GDD §5a, §19, D-135): what visibleState shows and what it hides.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, provinceSight, armySize } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", F = "prov_fenmoor", I = "prov_ironhold", H = "prov_highcrag";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
const see = (s, realm = "west") => engine.visibleState(s, `p_${realm}`);
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const guard = (s, pid) => Object.values(s.armies).find((a) => a.location === pid && a.role === "garrison");
/** The game with a realm's field army somewhere, made of these units. */
function placed(realm, pid, units, s = fresh()) {
  Object.assign(field(s, realm), { location: pid, units, homes: {} });
  return s;
}

test("sight: own land, its neighbours roughly, nothing beyond", () => {
  assert.deepEqual(provinceSight(rules, world, fresh(), "west"), { [W]: "own", [G]: "own", [F]: "rough", [I]: "rough", [H]: "none" });
});

test("a fort on high ground sees one province further, without the fort it doesn't", () => {
  const s = fresh();
  assert.equal(provinceSight(rules, world, s, "east")[W], "rough"); // Ironhold, hills: over Greenwood and Fenmoor
  s.provinces[I].fortLevel = 0;
  assert.equal(provinceSight(rules, world, s, "east")[W], "none");
});

test("an army sees fully where it stands; only scouts see the provinces around it", () => {
  assert.equal(see(placed("west", I, { men_at_arms: 2 })).sight[I], "full");
  assert.equal(see(placed("west", I, { men_at_arms: 2 })).sight[H], "none");
  assert.equal(see(placed("west", I, { men_at_arms: 2, light_cavalry: 0.4 })).sight[H], "full");
  assert.equal(see(placed("west", I, { men_at_arms: 2, light_cavalry: 0 })).sight[H], "none");
});

test("armies: unseen out of sight, only their size from the border, everything to scouts", () => {
  const far = placed("east", H, { men_at_arms: 6 });
  const id = field(far, "east").id;
  assert.equal(see(far).armies[id], undefined);

  const near = placed("east", I, { men_at_arms: 6 });
  Object.assign(field(near, "east"), { standing: { type: "RetreatIfStronger", provinceId: H }, siegeOrder: "assault" });
  const rough = see(near).armies[id];
  assert.deepEqual([rough.units, rough.size, rough.commanderId, rough.owner, rough.location], [null, "medium", null, "east", I]);

  const { units, size, standing, siegeOrder } = see(placed("west", G, { light_cavalry: 1 }, near)).armies[id];
  assert.deepEqual([units, size, standing, siegeOrder], [{ men_at_arms: 6 }, undefined, null, null]); // its orders stay secret
});

test("the sizes follow the data", () => {
  const { armySizes } = rules.terrain.vision;
  assert.equal(armySize(rules, { men_at_arms: armySizes[0].max }), "small");
  assert.equal(armySize(rules, { men_at_arms: armySizes[0].max, knights: 0.1 }), "medium");
  assert.equal(armySize(rules, { men_at_arms: armySizes[1].max + 1 }), "large");
});

test("forest and marsh hide armies from the border, not from scouts, armies there or the owner", () => {
  const s = placed("east", F, { men_at_arms: 3 });
  const id = field(s, "east").id;
  assert.equal(see(s).sight[F], "rough");
  assert.equal(see(s).armies[id], undefined);
  assert.ok(see(placed("west", W, { light_cavalry: 1 }, structuredClone(s))).armies[id].units);
  assert.ok(see(placed("west", F, { men_at_arms: 1 }, structuredClone(s))).armies[id].units);
  assert.ok(see(placed("east", G, { men_at_arms: 3 })).armies[id].units); // Greenwood is west's own forest
});

test("a province: owner and fort level always, the rest only to who looks closely", () => {
  const s = fresh();
  s.provinces[I].buildings = { market_town: 2 };
  const p = see(s).provinces[I];
  assert.deepEqual([p.owner, p.fortLevel], ["east", s.provinces[I].fortLevel]);
  for (const k of ["buildings", "construction", "morale", "food", "fortHp", "penalties", "raid", "recruitment", "muster", "levyPool"]) assert.equal(p[k], null, k);
  assert.equal(see(s).armies[guard(s, I).id], undefined, "garrison");

  const close = see(placed("west", G, { light_cavalry: 1 }, s));
  assert.deepEqual(close.provinces[I].buildings, { market_town: 2 });
  assert.equal(close.provinces[I].morale, s.provinces[I].morale);
  assert.ok(close.armies[guard(s, I).id].units);
  assert.deepEqual([close.provinces[I].recruitment, close.provinces[I].levyPool], [null, null]); // plans of its realm
});

test("a siege is seen from the border, its details aren't; one's own province and siege are known in full", () => {
  let s = placed("east", F, { men_at_arms: 8 });
  s.relations["east|minor_fenmoor"] = { status: "war", since: 0 };
  s = engine.advanceTo(s, hours(2));
  assert.equal(s.provinces[F].occupation.realm, "east");
  assert.deepEqual(see(s).provinces[F].occupation, { realm: "east", since: s.provinces[F].occupation.since });
  assert.equal(see(s, "east").provinces[F].occupation, s.provinces[F].occupation);
  assert.equal(see(s, "east").provinces[F].food, s.provinces[F].food);
  assert.equal(see(s).provinces[W], s.provinces[W]);
});

test("a marching army shows only the road it is on, and is seen where it is", () => {
  let s = placed("east", H, { men_at_arms: 3 });
  const id = field(s, "east").id;
  const r = engine.applyOrder(s, order("p_east", "Move", { armyId: id, provinceId: G }), 0);
  assert.ok(r.ok, r.reason);
  s = r.state;
  const { move } = s.armies[id];
  const { leg } = move;
  assert.ok(move.path.length >= 1);
  assert.equal(see(s).armies[id], undefined); // still at Highcrag
  s.provinces[F].owner = s.provinces[I].owner = "west"; // now everything on its way is west's
  s = { ...s, time: leg.endAt - 1 };
  const seen = see(s).armies[id];
  assert.deepEqual(seen.move, { dest: leg.b, path: [], point: null, leg, scheduleId: null });
  assert.equal(see(s, "east").armies[id], s.armies[id]);
});

test("a battle: in full to who fights or stands there, from the border only who fights", () => {
  let s = placed("east", G, { men_at_arms: 3 }, placed("west", G, { men_at_arms: 3 }));
  s.provinces[G].owner = "minor_fenmoor";
  delete s.armies[guard(s, G).id];
  Object.assign(field(s, "east"), { location: I });
  s = engine.applyOrder(s, order("p_east", "Move", { armyId: field(s, "east").id, provinceId: G }), 0).state;
  s = engine.advanceTo(s, s.armies[field(s, "east").id].move.leg.endAt);
  const [b] = Object.values(s.battles);
  assert.ok(b);
  assert.equal(see(s).battles[b.id], b);
  assert.ok(see(s).armies[field(s, "east").id].units);
  const other = structuredClone(s); // the same battle, but west's side now belongs to somebody else
  field(other, "west").owner = "minor_fenmoor";
  other.provinces[G].owner = "minor_fenmoor"; // west had taken it meanwhile
  assert.equal(see(other).battles[b.id], undefined, "forest");
  other.provinces[G].owner = "west"; // and fought in the hills beside west's land
  other.battles[b.id].provinceId = I;
  assert.equal(see(other).battles[b.id].combat, null);
});

test("lords: everybody knows who they are, not where they are", () => {
  const s = fresh();
  const duke = s.characters[s.realms.east.rulerId];
  const seen = see(s).characters[duke.id];
  assert.deepEqual([seen.name, seen.martial, seen.location, seen.armyId], [duke.name, duke.martial, null, null]);
  assert.equal(see(placed("west", G, { light_cavalry: 1 })).characters[duke.id].location, I);
  Object.assign(duke, { status: "captured", captivity: { realm: "west", since: 0, ransom: null } });
  assert.equal(see(s).characters[duke.id], duke);
});

test("secrets of the realms and of the game stay hidden", () => {
  const s = engine.advanceTo(fresh(), hours(30));
  const v = see(s);
  assert.deepEqual([v.gameSeed, v.scheduled, v.nextIds, v.viewer], [null, [], {}, "west"]);
  assert.deepEqual([v.realms.east.resources, v.realms.east.upkeepUnpaid], [null, null]);
  assert.equal(v.realms.west, s.realms.west);
  assert.throws(() => see(s, "nobody"), /unknown player/);
});

test("events: what a realm takes part in, and news of the world without its details", () => {
  const s = fresh();
  s.events = [
    { id: "evt_1", type: "RecruitmentStarted", time: 0, payload: { realm: "east", provinceId: I } },
    { id: "evt_2", type: "RecruitmentStarted", time: 0, payload: { realm: "west", provinceId: W } },
    { id: "evt_3", type: "ProvinceCaptured", time: 0, payload: { provinceId: F, from: "minor_fenmoor", to: "east", armyIds: ["army_2"], loot: { gold: 5 } } },
    { id: "evt_4", type: "BattleStarted", time: 0, payload: { attacker: { realm: "east", armies: [] }, defender: { realm: "west", armies: [] } } },
    { id: "evt_5", type: "BattleStarted", time: 0, payload: { attacker: { realm: "east", armies: [] }, defender: { realm: "minor_fenmoor", armies: [] } } },
  ];
  const seen = see(s).events;
  assert.deepEqual(seen.map((e) => e.id), ["evt_2", "evt_3", "evt_4"]);
  assert.deepEqual(seen[1].payload, { provinceId: F, from: "minor_fenmoor", to: "east" });
});

test("the view never changes the state, and shows nothing of an unseen army anywhere", () => {
  const s = placed("east", H, { men_at_arms: 6, knights: 2 });
  const before = JSON.stringify(s);
  const v = JSON.stringify(see(s));
  assert.equal(JSON.stringify(s), before);
  assert.ok(!v.includes(field(s, "east").id));
});

// visibleState passes on every field it doesn't name, so a new one is seen by all until someone decides
// otherwise. These lists make that a decision: a new field of the state fails here first.
// Hide it in engine/vision.js, or add it here because GDD §5a says everyone knows it.
test("everything a player knows of a stranger out of sight is on these lists", () => {
  const known = (o) => Object.keys(o).filter((k) => o[k] !== null).sort();
  const s = fresh();
  const v = see(s);
  assert.deepEqual(known(v.provinces[H]), ["borderForts", "foraged", "fortLevel", "id", "owner"]);
  assert.deepEqual(v.provinces[H].foraged, {}, "only what he foraged himself");
  assert.deepEqual(known(v.realms.east), ["capital", "deeds", "id", "leftAlliance", "rulerId", "status", "taxes", "trust"].filter((k) => s.realms.east[k] !== null));
  assert.deepEqual(known(v.players.p_east), ["difficulty", "id", "kind", "realmId", "realmOrders", "status"].filter((k) => s.players.p_east[k] !== null));
  assert.deepEqual(v.players.p_east.realmOrders, []);
  const lord = Object.values(v.characters).find((c) => c.realmId === "east" && !c.location);
  if (lord) assert.deepEqual(known(lord).filter((k) => ["location", "armyId", "travel", "captivity", "wins"].includes(k)), []);
  assert.deepEqual(Object.keys(v).sort(), [
    // seen by everyone
    "alliances", "mapId", "pace", "relations", "result", "scenarioId", "schemaVersion", "tick", "time", "nextTickAt", "years",
    // filtered, one by one
    "appliedOrders", "armies", "battles", "blockades", "calls", "characters", "embarks", "espionage", "events", "fleets", "greatWorks", "players", "proposals", "provinces", "realms", "seaBattles", "shipments", "trades", "voyages",
    // emptied
    "gameSeed", "nextIds", "scheduled",
    // added
    "cargoes", "portsSeen", "seaSeen", "sight", "viewer",
  ].sort());
});

// The views of a growing log go on where the last one stopped (D-243): none may show what another log or realm knows.
test("news: every view is what a first look at the same log would show, also after two games part ways", () => {
  const say = (s, n, payload) => ({ ...s, events: [...s.events, { id: `evt_x${n}`, time: s.time, type: "RaidStarted", payload }] });
  const start = fresh();
  const mine = say(start, 1, { realm: "west", owner: "east" });
  const theirs = say(start, 2, { realm: "east", owner: "minor_fenmoor" });
  const later = say(mine, 3, { realm: "east", owner: "minor_fenmoor" });
  const kept = see(mine).events;
  const was = structuredClone(kept);
  for (const s of [start, mine, theirs, later, mine, start]) {
    for (const realm of ["west", "east"]) assert.deepEqual(see(s, realm).events, see(structuredClone(s), realm).events);
  }
  assert.deepEqual(kept, was, "a view handed out doesn't grow");
  assert.equal(see(theirs).events.length, see(start).events.length, "west doesn't hear of it");
});

test("a player sees only his own applied orders", () => {
  const s = { ...fresh(), appliedOrders: { "p_west/a": true, "p_east/b": true, "p_west2/c": true } };
  assert.deepEqual(see(s).appliedOrders, { "p_west/a": true });
  assert.deepEqual(see({ ...s, appliedOrders: { ...s.appliedOrders, "p_west/d": true } }).appliedOrders, { "p_west/a": true, "p_west/d": true });
  assert.deepEqual(see(fresh()).appliedOrders, {});
});
