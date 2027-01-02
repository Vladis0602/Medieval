// Fog of war (M9, GDD §5a, §19, D-135): what visibleState shows and what it hides.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, provinceSight, armySize, armySight, armiesHidden, townSight } from "../../engine/index.js";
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

const V = rules.terrain.vision;
/** An east army on the road from Westmarch to Fenmoor or elsewhere, this many km from a town (roughly: the tiny map's roads are straight). */
const onRoad = (s, realm, a, b, f, units) => { Object.assign(field(s, realm), { location: f < 0.5 ? a : b, road: { a, b, f }, units, homes: {} }); return s; };

test("sight is a distance: towns further off are out of sight, near ones in it", () => {
  const s = placed("west", W, { men_at_arms: 1 });
  assert.deepEqual(provinceSight(rules, world, s, "west"), { [W]: "own", [G]: "own", [F]: "none", [I]: "none", [H]: "none" }); // all more than 130 km away
  const near = onRoad(fresh(), "west", G, I, 0.49, { light_cavalry: 1 }); // 90 km from Ironhold
  assert.equal(provinceSight(rules, world, near, "west")[I], "rough");
});

test("towns see further with a castle, and from high ground", () => {
  const s = fresh();
  const at = (pid, fortLevel) => { s.provinces[pid].fortLevel = fortLevel; return townSight(rules, world, s, pid); };
  assert.equal(at(W, 0), V.town);
  assert.equal(at(W, 3), V.town + 3 * V.perFortLevel);
  assert.equal(at(I, 0), V.town * V.highGround.factor); // hills
});

test("an army sees as far as its best unit, from high ground and with a keen-eyed commander further; scouts count as far as they see", () => {
  const sight = (units, pid = W, edit = () => {}) => { const s = placed("west", pid, units); edit(s); return armySight(rules, world, s, field(s, "west")); };
  const foot = rules.units.men_at_arms.sight, horse = rules.units.light_cavalry.sight;
  assert.deepEqual(sight({ men_at_arms: 2, battering_ram: 1 }), { km: foot, count: foot * V.countShare });
  assert.deepEqual(sight({ men_at_arms: 2, light_cavalry: 0.4 }), { km: horse, count: horse });
  assert.deepEqual(sight({ men_at_arms: 2, light_cavalry: 0 }), { km: foot, count: foot * V.countShare });
  assert.equal(sight({ battering_ram: 1 }).km, rules.units.battering_ram.sight);
  assert.equal(sight({ men_at_arms: 2 }, I).km, foot * V.highGround.factor);
  const keen = sight({ men_at_arms: 2 }, W, (s) => { const c = Object.values(s.characters).find((x) => x.realmId === "west"); c.traits = ["keen_eyed"]; field(s, "west").commanderId = c.id; });
  assert.ok(Math.abs(keen.km - foot * 1.3) < 1e-9);
});

test("where an army stands one knows everything of the town, from afar not", () => {
  assert.equal(see(placed("west", I, { men_at_arms: 2 })).sight[I], "full");
  assert.equal(see(placed("west", I, { men_at_arms: 2, light_cavalry: 1 })).sight[H], "none"); // 166 km, in the mountains
});

test("armies: unseen out of sight, only their size in the outer circle, everything in the inner one and to scouts", () => {
  const far = placed("east", H, { men_at_arms: 6 });
  const id = field(far, "east").id;
  assert.equal(see(far).armies[id], undefined);

  // 100 km from Ironhold, hills in the open, a large army stands; the west looks on from the road to it.
  const near = placed("east", I, { men_at_arms: 6 });
  Object.assign(field(near, "east"), { standing: { type: "RetreatIfStronger", provinceId: H }, siegeOrder: "assault" });
  const look = (f, units) => see(onRoad(structuredClone(near), "west", G, I, f, units)).armies[id];
  assert.equal(look(0.3, { men_at_arms: 2 }), undefined, "124 km off");
  const rough = look(0.6, { men_at_arms: 2 }); // 71 km
  assert.deepEqual([rough.units, rough.size, rough.commanderId, rough.owner, rough.location], [null, "medium", null, "east", I]);
  assert.deepEqual(look(0.8, { men_at_arms: 2 }).units, { men_at_arms: 6 }, "35 km");

  const { units, size, standing, siegeOrder } = look(0.3, { light_cavalry: 1 });
  assert.deepEqual([units, size, standing, siegeOrder], [{ men_at_arms: 6 }, undefined, null, null]); // its orders stay secret
});

test("the sizes follow the data", () => {
  const { armySizes } = rules.terrain.vision;
  assert.equal(armySize(rules, { men_at_arms: armySizes[0].max }), "small");
  assert.equal(armySize(rules, { men_at_arms: armySizes[0].max, knights: 0.1 }), "medium");
  assert.equal(armySize(rules, { men_at_arms: armySizes[1].max + 1 }), "large");
});

test("forest, marsh and mountains hide armies until one is near, but not in one's own land", () => {
  const s = placed("east", F, { men_at_arms: 3 }); // a marsh, 171 km from Westmarch
  const id = field(s, "east").id;
  const look = (f) => see(onRoad(structuredClone(s), "west", W, F, f, { light_cavalry: 1 })).armies[id];
  assert.equal(look(0.3), undefined, "120 km: in the open he would be seen");
  assert.ok(look(0.7).units, "51 km");
  assert.ok(see(placed("east", G, { men_at_arms: 3 })).armies[id].units); // Greenwood is west's own forest
  const view = see(s);
  assert.deepEqual([armiesHidden(rules, world, view, F), armiesHidden(rules, world, view, G), armiesHidden(rules, world, s, F)], [true, false, false]);
});

test("a province: owner and fort level always, the rest only to who looks closely", () => {
  const s = fresh();
  s.provinces[I].buildings = { market_town: 2 };
  const p = see(s).provinces[I];
  assert.deepEqual([p.owner, p.fortLevel], ["east", s.provinces[I].fortLevel]);
  for (const k of ["buildings", "construction", "morale", "food", "fortHp", "penalties", "raid", "recruitment", "muster", "levyPool"]) assert.equal(p[k], null, k);
  assert.equal(see(s).armies[guard(s, I).id], undefined, "garrison");

  const seen = see(onRoad(structuredClone(s), "west", G, I, 0.49, { light_cavalry: 1 }));
  assert.deepEqual([seen.sight[I], seen.provinces[I].buildings, seen.armies[guard(s, I).id]], ["rough", null, undefined], "from afar not even scouts see into a town");
  const close = see(placed("west", I, { light_cavalry: 1 }, s));
  assert.deepEqual(close.provinces[I].buildings, { market_town: 2 });
  assert.equal(close.provinces[I].morale, s.provinces[I].morale);
  assert.ok(close.armies[guard(s, I).id].units);
  assert.deepEqual([close.provinces[I].recruitment, close.provinces[I].levyPool], [null, null]); // plans of its realm
});

test("a siege is seen from nearby, its details aren't; one's own province and siege are known in full", () => {
  let s = onRoad(placed("east", F, { men_at_arms: 8 }), "west", W, F, 0.49, { light_cavalry: 1 }); // 88 km: into a marsh he sees half as far, 97 with a keen-eyed lord
  const lord = Object.values(s.characters).find((c) => c.realmId === "west");
  lord.traits = ["keen_eyed"];
  field(s, "west").commanderId = lord.id;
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

test("a battle: in full to who fights or stands there, from a distance only who fights", () => {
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
  assert.equal(see(other).battles[b.id], undefined, "out of sight");
  const scout = structuredClone(Object.values(other.armies)[0]);
  other.armies.scout = { ...scout, id: "scout", owner: "west", role: "field", commanderId: null, move: null, location: W, road: { a: W, b: G, f: 0.49 }, units: { light_cavalry: 1 } };
  assert.equal(see(other).battles[b.id], undefined, "89 km, into a forest");
  other.provinces[G].owner = "west"; // and fought in the hills beside west's land
  other.battles[b.id].provinceId = I;
  Object.assign(other.armies.scout, { location: I, road: { a: G, b: I, f: 0.6 }, units: { men_at_arms: 1 } });
  other.provinces[I].owner = "east";
  assert.equal(see(other).battles[b.id].combat, null);
});

test("lords: everybody knows who they are, not where they are", () => {
  const s = fresh();
  const duke = s.characters[s.realms.east.rulerId];
  const seen = see(s).characters[duke.id];
  assert.deepEqual([seen.name, seen.martial, seen.location, seen.armyId], [duke.name, duke.martial, null, null]);
  assert.equal(see(placed("west", I, { light_cavalry: 1 })).characters[duke.id].location, I);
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
    "cargoes", "eyes", "harboursShut", "portsSeen", "seaSeen", "seaWatched", "sight", "viewer",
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
