// Warships and raids (stage 2 of the naval layer, D-189 to D-192): the yard, fleets under way, battles at
// sea, raids on trade, repairs and what others see. The world is tests/fixtures/seaWorld.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coastPlunder, provinceProductionNow, realmIncome, PLUNDERED, fleetRoute, fleetSpeed, fleetUpkeep, realmUpkeep, seaForecast, shipCount, shipRoster, sailingTimes, visibleState, buildWorld, moraleTarget } from "../../engine/index.js";
import { rules } from "../helpers.js";
import { WM, GW, FM, IH, HC, W, E, setup, fleet, ok, no, later, of, world, engine, map, scenario } from "../fixtures/seaWorld.js";

const F = rules.sea.fleet;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m ?? ""} ${a} ≠ ${b}`);
const H = 3_600_000;

test("rosters: every realm builds three ships, some cultures one of their own", () => {
  assert.deepEqual(shipRoster(rules, "western"), ["raider", "war_galley", "cog"]);
  assert.deepEqual(shipRoster(rules, "nordic").sort(), ["cog", "longship", "war_galley"]);
  assert.ok(shipRoster(rules, "byzantine").includes("dromon") && !shipRoster(rules, "byzantine").includes("war_galley"));
});

test("BuildShip: paid at once, one at a time, and the ships in a Port are one fleet", () => {
  let s = setup();
  s = ok(s, "west", "BuildShip", { provinceId: WM, ship: "raider" });
  assert.equal(s.realms.west.resources.gold, 9000 - rules.sea.units.raider.cost.gold);
  s = ok(s, "west", "BuildShip", { provinceId: WM, ship: "cog" });
  assert.deepEqual(s.provinces[WM].slipway.map((j) => j.startedAt), [0, null]);
  s = later(s, rules.sea.units.raider.buildHours);
  const [f] = Object.values(s.fleets);
  assert.deepEqual([f.owner, f.at, f.ships, f.task], ["west", WM, { raider: 1 }, "guard"]);
  s = later(s, 12);
  assert.deepEqual(Object.values(s.fleets).map((x) => x.ships), [{ raider: 1, cog: 1 }]);
});

test("BuildShip is refused without the Port, the Shipyard's level, the culture, the land, the money or a free place", () => {
  const s = setup();
  const build = (ship, provinceId = WM) => ["west", "BuildShip", { provinceId, ship }];
  no(s, "UnknownShip", ...build("knights"));
  no(s, "WrongCulture", ...build("longship"));
  no(s, "NotOwner", ...build("cog", GW));
  const with_ = (fn) => { const t = structuredClone(s); fn(t); return t; };
  no(with_((t) => { t.provinces[WM].buildings = { shipyard: 2 }; }), "BuildingRequired", ...build("cog"));
  no(with_((t) => { t.provinces[WM].buildings.shipyard = 1; }), "BuildingRequired", ...build("war_galley"));
  no(with_((t) => { t.realms.west.resources.timber = 1; }), "NotEnoughResources", ...build("cog"));
  no(with_((t) => { t.realms.west.upkeepUnpaid = true; }), "RecruitingStopped", ...build("cog"));
  no(with_((t) => { t.provinces[WM].occupation = { realm: "east" }; }), "Occupied", ...build("cog"));
  let full = s;
  for (let i = 0; i < 4; i++) full = ok(full, ...build("raider"));
  no(full, "QueueFull", ...build("raider"));
});

test("CancelShip gives everything back for a waiting ship, less for the one on the slipway", () => {
  let s = setup();
  for (const ship of ["raider", "raider"]) s = ok(s, "west", "BuildShip", { provinceId: WM, ship });
  const [first, second] = s.provinces[WM].slipway;
  no(s, "UnknownJob", "west", "CancelShip", { provinceId: WM, jobId: "ship_99" });
  s = ok(s, "west", "CancelShip", { provinceId: WM, jobId: second.id });
  const price = rules.sea.units.raider.cost.timber;
  near(s.realms.west.resources.timber, 9000 - price);
  s = ok(s, "west", "CancelShip", { provinceId: WM, jobId: first.id });
  near(s.realms.west.resources.timber, 9000 - price * (1 - rules.buildings.recruitment.cancelRefund));
  assert.deepEqual([s.provinces[WM].slipway, s.scheduled.filter((x) => x.type === "ShipDone")], [[], []]);
});

test("a Shipyard needs a Port beside it", () => {
  const s = setup();
  s.provinces[WM].buildings = {};
  no(s, "BuildingRequired", "west", "Build", { provinceId: WM, building: "shipyard" });
  s.provinces[WM].buildings = { port: 1 };
  ok(s, "west", "Build", { provinceId: WM, building: "shipyard" });
});

test("a fleet sails from zone to zone as fast as its slowest ship, and into open Ports only", () => {
  let s = setup({ allies: ["west", "east"] });
  const id = fleet(s, "west", WM, { raider: 1, cog: 1 });
  assert.equal(fleetSpeed(rules, s.fleets[id].ships), rules.sea.units.cog.speedKmh);
  const way = fleetRoute(rules, world, s, s.fleets[id], IH);
  assert.deepEqual(way.path, [W, E, IH]);
  no(s, "NoPort", "west", "MoveFleet", { fleetId: id, to: GW });
  no(s, "NoPort", "west", "MoveFleet", { fleetId: id, to: HC });
  no(s, "UnknownPlace", "west", "MoveFleet", { fleetId: id, to: "sea_moon" });
  no(s, "AlreadyThere", "west", "MoveFleet", { fleetId: id, to: WM });
  no(s, "NotOwner", "east", "MoveFleet", { fleetId: id, to: E });
  no(s, "UnknownFleet", "west", "MoveFleet", { fleetId: "fleet_99", to: E });
  s = ok(s, "west", "MoveFleet", { fleetId: id, to: IH });
  s = later(s, way.hours - 0.5);
  assert.equal(s.fleets[id].move.leg.to, IH);
  s = later(s, 0.6);
  assert.deepEqual([s.fleets[id].at, s.fleets[id].move], [IH, null]);
  assert.equal(of(s, "FleetArrived").length, 1);
});

test("a fleet under way can turn back: the way home is as long as it has sailed", () => {
  let s = setup();
  const id = fleet(s, "west", WM, { raider: 1 });
  s = ok(s, "west", "MoveFleet", { fleetId: id, to: W });
  const { arriveAt } = s.fleets[id].move.leg;
  s = later(s, (arriveAt / H) / 4);
  s = ok(s, "west", "MoveFleet", { fleetId: id, to: WM });
  near(s.fleets[id].move.leg.arriveAt / H, arriveAt / H / 2, "home after as long again");
  s = later(s, arriveAt / H / 4 + 0.01);
  assert.deepEqual([s.fleets[id].at, s.fleets[id].move], [WM, null]);
});

test("winter slows fleets, the pace of the match hurries them, and a lane that leaves the map is not for them", () => {
  const s = setup();
  const hoursTo = (w, st) => sailingTimes(rules, w, st, "west", 10, W)[E]?.hours;
  const calm = hoursTo(world, s);
  near(hoursTo(world, { ...s, pace: "swift" }), (calm * rules.data.time.paces[s.pace].marchSpeed) / rules.data.time.paces.swift.marchSpeed);
  const cold = buildWorld(rules, map, { ...scenario, startSeason: "winter" });
  assert.ok(hoursTo(cold, s) > calm * 1.2);
  const far = structuredClone(map);
  far.seas.links = [{ a: W, b: E, km: 2400, name: "round the cape" }];
  assert.equal(hoursTo(buildWorld(rules, far, scenario), s), undefined);
});

test("hostile fleets in a zone fight with the combat code of the land; the beaten one flees to its Port", () => {
  let s = setup({ wars: [["west", "east"]] });
  const a = fleet(s, "west", W, { war_galley: 3 });
  const b = fleet(s, "east", W, { war_galley: 1 });
  s = later(s, 1);
  const [start] = of(s, "SeaBattleStarted");
  assert.equal(start.zoneId, W);
  no(s, "InBattle", "west", "MoveFleet", { fleetId: a, to: WM });
  s = later(s, 30);
  const [end] = of(s, "SeaBattleResolved");
  assert.equal(end.winnerRealm, "west");
  assert.deepEqual(s.seaBattles, {});
  assert.equal(s.fleets[a].at, W);
  const beaten = s.fleets[b];
  assert.ok(beaten.at === IH || beaten.move.retreat, "on its way home, or there");
  // Half of what it lost is sunk for good.
  const lost = 1 - of(s, "SeaBattleResolved")[0].end.b.war_galley;
  s = later(s, 24 * 20);
  near(shipCount(s.fleets[b].ships), 1 - lost * F.sunkShare, "repaired as far as it can be");
});

test("a beaten fleet without a Port is sunk", () => {
  let s = setup({ wars: [["west", "east"]] });
  s.provinces[IH].buildings = {};
  fleet(s, "west", W, { war_galley: 3 });
  const b = fleet(s, "east", W, { war_galley: 1 });
  s = later(s, 40);
  assert.equal(s.fleets[b], undefined);
  assert.deepEqual(of(s, "FleetSunk").map((e) => [e.realm, e.by]), [["east", "west"]]);
});

test("two raiders leave each other alone, and so do realms at peace", () => {
  let s = setup({ wars: [["west", "east"]] });
  fleet(s, "west", W, { raider: 3 }, "raid");
  const b = fleet(s, "east", W, { raider: 3 }, "raid");
  fleet(s, "north", W, { cog: 3 });
  s = later(s, 3);
  assert.equal(of(s, "SeaBattleStarted").length, 0);
  s = ok(s, "east", "SetFleetTask", { fleetId: b, task: "guard" });
  assert.equal(of(s, "SeaBattleStarted").length, 1, "a guard goes for the raider at once");
});

test("raiders slip away from a stronger and slower guard, but not from War Galleys", () => {
  for (const [ship, slips] of [["cog", 1], ["war_galley", 0]]) {
    let s = setup({ wars: [["west", "east"]] });
    const r = fleet(s, "east", W, { raider: 1 }, "raid");
    const id = fleet(s, "west", WM, { [ship]: 3 });
    s = ok(s, "west", "MoveFleet", { fleetId: id, to: W });
    s = later(s, 60);
    assert.equal(of(s, "FleetSlippedAway").length, slips, ship);
    assert.equal(of(s, "SeaBattleStarted").length, 1 - slips, ship);
    if (slips) assert.deepEqual(s.fleets[r].ships, { raider: 1 }, "unharmed");
  }
});

test("allies who are at war with the enemy fight along", () => {
  let s = setup({ allies: ["west", "north"], wars: [["west", "east"], ["north", "east"]] });
  fleet(s, "west", W, { cog: 1 });
  fleet(s, "east", W, { war_galley: 2 });
  fleet(s, "north", W, { cog: 2 });
  s = later(s, 1);
  const [b] = Object.values(s.seaBattles);
  const side = Object.values(b.sides).find((x) => x.realms.includes("west"));
  assert.deepEqual(side.realms, ["north", "west"]);
});

test("an ally may join in the same step in which the battle began, and the report of its start stays as it was", () => {
  let s = setup({ allies: ["west", "north"], wars: [["west", "east"], ["north", "east"]] });
  fleet(s, "west", W, { cog: 4 });
  fleet(s, "east", W, { war_galley: 4 });
  const late = fleet(s, "north", GW, { cog: 1 });
  s = ok(s, "north", "MoveFleet", { fleetId: late, to: W });
  const { leg, scheduleId } = s.fleets[late].move;
  leg.arriveAt = s.scheduled.find((x) => x.id === scheduleId).at = 2 * H; // while the battle is on
  s = later(s, 3); // one jump: the start and the joining in one step (D-318)
  const [start] = of(s, "SeaBattleStarted");
  const side = [start.attacker, start.defender].find((x) => x.realm === "west");
  assert.deepEqual(side.realms, ["west"]);
  const [b] = [...Object.values(s.seaBattles).map((x) => Object.values(x.sides)), ...of(s, "SeaBattleResolved").map((x) => [x.attacker, x.defender])];
  assert.deepEqual(b.find((x) => x.realm === "west").realms, ["west", "north"]);
});

test("peace ends a battle at sea without a winner", () => {
  let s = setup({ wars: [["west", "east"]] });
  const a = fleet(s, "west", W, { cog: 2 });
  fleet(s, "east", W, { cog: 2 });
  s = later(s, 2);
  s.relations = {};
  s = later(s, 1);
  assert.deepEqual([s.seaBattles, of(s, "SeaBattleResolved")[0].winnerRealm, s.fleets[a].at], [{}, null, W]);
});

/** west sends grain to its ally east over the West and the East Sea; north is at war with east. */
function trading(ships, task = "raid", wars = [["north", "east"]]) {
  let s = setup({ allies: ["west", "east"], wars });
  s.provinces[FM].occupation = { realm: "south", holdSince: null };
  const id = ships ? fleet(s, "north", W, ships, task) : null;
  s = ok(s, "west", "ProposeTrade", { realmId: "east", give: { grain: 1000 } });
  if (Object.keys(s.proposals).length) s = ok(s, "east", "AcceptTrade", { proposalId: Object.keys(s.proposals)[0] });
  return { s, id };
}

test("a cargo knows when it is in which zone", () => {
  const { s } = trading(null);
  const [c] = Object.values(s.shipments);
  assert.deepEqual(c.sail.map((x) => x.zone), [W, E]);
  assert.equal(c.sail[0].from, 0);
  assert.equal(c.sail[0].to, c.sail[1].from);
  assert.ok(Math.abs(c.sail[1].to - c.arriveAt) <= 1);
});

test("raiders take their share of a hostile cargo once, keep half, and both sides hear of it", () => {
  const { s: s0 } = trading({ raider: 2 });
  const sent = Object.values(s0.shipments)[0].goods.grain;
  const s = later(s0, 5);
  const [c] = Object.values(s.shipments);
  const taken = sent * 2 * rules.sea.units.raider.raidShare;
  near(c.goods.grain, sent - taken);
  assert.deepEqual(c.raided, [W]);
  const [e] = of(s, "GoodsRaided");
  assert.deepEqual([e.by, e.realm, e.zoneId], ["north", "east", W]);
  near(e.goods.grain, taken);
  near(e.kept.grain, taken * F.raidKept);
  const without = later(trading({ raider: 2 }, "guard").s, 5);
  near(s.realms.north.resources.grain - without.realms.north.resources.grain, taken * F.raidKept, "the raider's stock");
  assert.equal(of(without, "GoodsRaided").length, 0, "a guard takes nothing");
});

test("states share what is on its way and what is scheduled: a raid and an arrival leave the earlier state alone (D-271)", () => {
  const { s: s0 } = trading({ raider: 2 });
  const before = JSON.stringify(s0), freeze = (x) => { if (x && typeof x === "object") { Object.freeze(x); Object.values(x).forEach(freeze); } };
  freeze(s0); // anything that changed a shared record would throw
  const s1 = later(s0, 1), s2 = later(s1, 100);
  assert.ok(of(later(s0, 5), "GoodsRaided").length && !Object.hasOwn(s2.shipments, Object.keys(s0.shipments)[0]));
  assert.equal(JSON.stringify(s0), before);
});

test("a large raiding fleet takes no more than the limit, and peace protects a cargo", () => {
  const { s: s0 } = trading({ raider: 9 });
  const sent = Object.values(s0.shipments)[0].goods.grain;
  near(Object.values(later(s0, 3).shipments)[0].goods.grain, sent * (1 - F.raidShareMax));
  near(Object.values(later(trading({ raider: 9 }, "raid", []).s, 3).shipments)[0].goods.grain, sent);
});

test("merge, split and pay off", () => {
  let s = setup();
  const a = fleet(s, "west", WM, { raider: 2 });
  const b = fleet(s, "west", WM, { cog: 1.5 });
  s.fleets[b].lost = { cog: 0.5 };
  const c = fleet(s, "west", W, { cog: 1 });
  no(s, "NotTogether", "west", "MergeFleets", { fleetId: a, intoFleetId: c });
  no(s, "SameFleet", "west", "MergeFleets", { fleetId: a, intoFleetId: a });
  s = ok(s, "west", "MergeFleets", { fleetId: b, intoFleetId: a });
  assert.deepEqual([s.fleets[a].ships, s.fleets[a].lost, s.fleets[b]], [{ raider: 2, cog: 1.5 }, { cog: 0.5 }, undefined]);
  no(s, "NotEnoughShips", "west", "SplitFleet", { fleetId: a, ships: { cog: 2 } });
  no(s, "NothingLeft", "west", "SplitFleet", { fleetId: c, ships: { cog: 1 } });
  s = ok(s, "west", "SplitFleet", { fleetId: a, ships: { cog: 1 } });
  const out = s.fleets[of(s, "FleetSplit")[0].newFleetId];
  assert.deepEqual([out.ships, s.fleets[a].ships], [{ cog: 1 }, { raider: 2, cog: 0.5 }]);
  near(out.lost.cog + s.fleets[a].lost.cog, 0.5);
  no(s, "NotInPort", "west", "DisbandFleet", { fleetId: c });
  s = ok(s, "west", "DisbandFleet", { fleetId: a });
  assert.equal(s.fleets[a], undefined);
});

test("repairs: only in an open Port and while the realm pays", () => {
  const s = setup();
  const ids = [fleet(s, "west", WM, { cog: 1 }), fleet(s, "west", W, { cog: 1 })];
  for (const id of ids) s.fleets[id].lost = { cog: 1 };
  const t = later(s, 24);
  assert.ok(Math.abs(t.fleets[ids[0]].ships.cog - (1 + (2 * F.repairPctPerDay) / 100)) < 1e-6);
  assert.equal(t.fleets[ids[1]].ships.cog, 1);
});

test("a fleet puts to sea when its Port falls, and is gone with its realm", () => {
  let s = setup();
  const id = fleet(s, "west", WM, { cog: 1 });
  s.provinces[WM].buildings = {};
  s = later(s, 1);
  assert.deepEqual([s.fleets[id].at, of(s, "FleetLeftPort").length], [W, 1]);
  s.realms.west.status = "eliminated";
  assert.equal(later(s, 1).fleets[id], undefined);
});

test("ships cost upkeep, and the Port's owner pays for his own only", () => {
  const s = setup();
  const id = fleet(s, "west", W, { cog: 2 });
  const u = fleetUpkeep(rules, s.fleets[id]);
  near(u.gold + u.grain, 2 * rules.sea.units.cog.value * F.upkeepPctOfValuePerHour);
  const r = realmUpkeep(rules, world, s);
  near(r.west.fleets.gold, u.gold);
  assert.deepEqual(r.east.fleets, {});
});

test("fog at sea: fleets are seen from near shores and from ships, never their plans (D-336)", () => {
  const s = setup();
  const near_ = fleet(s, "north", W, { cog: 1 });
  const far = fleet(s, "east", E, { raider: 1 }, "raid");
  const port = fleet(s, "east", IH, { raider: 1 });
  const seen = () => Object.keys(visibleState(rules, world, s, "p_west").fleets).sort();
  assert.deepEqual(seen(), [], "its middle is 230 km from the shore of Westmarch");
  const look = fleet(s, "west", W, { cog: 1 });
  assert.deepEqual(seen(), [near_, look].sort());
  const far_ = { ...rules, terrain: { ...rules.terrain, vision: { ...rules.terrain.vision, shore: 230 } } };
  const { [look]: scout, ...rest } = s.fleets;
  s.fleets = rest;
  assert.deepEqual([rules, far_].map((r) => Boolean(visibleState(r, world, s, "p_west").fleets[near_])), [false, true], "by distance from the shore");
  s.fleets[look] = scout;
  const mine = fleet(s, "west", E, { cog: 1 });
  assert.deepEqual(seen(), [near_, look, far, mine].sort(), "ships see their zone, not the harbours on it");
  s.provinces[IH].slipway = [{ id: "ship_1", ship: "cog" }];
  const v = visibleState(rules, world, s, "p_west");
  assert.equal(v.provinces[IH].slipway, null);
  assert.ok(!v.fleets[port]);
  assert.deepEqual(visibleState(rules, world, s, "p_south").fleets, {}, "no coast, no ships, nothing seen");
});

test("a hostile fleet that closes a Port, plunders the coast or bars a strait is always seen (D-336)", () => {
  const s = setup({ wars: [["west", "north"]] });
  const id = fleet(s, "north", W, { cog: 3 });
  const seen = (task, player = "p_west") => { s.fleets[id].task = task; return Boolean(visibleState(rules, world, s, player).fleets[id]); };
  assert.deepEqual([seen("raid"), seen("blockade"), seen("escort"), seen("guard")], [true, Boolean(s.provinces[WM].buildings.port), false, false]);
  assert.equal(seen("raid", "p_south"), false, "no business of theirs");
  s.relations = {};
  assert.equal(seen("raid"), false, "nor at peace");
});

test("the forecast is the real combat code without luck", () => {
  const s = setup();
  const f = seaForecast(rules, world, s, E, { war_galley: 2 }, { raider: 2 });
  assert.equal(f.winner, "a");
  assert.ok(f.left.own > 0.6 && f.left.enemy < 0.31);
});

test("fleets are deterministic, and catching up in one go gives the same as small steps", () => {
  const { s } = trading({ raider: 2, cog: 1 }, "raid", [["north", "east"], ["north", "west"]]);
  fleet(s, "west", WM, { war_galley: 1, cog: 1 });
  const id = Object.keys(s.fleets).at(-1);
  const go = ok(s, "west", "MoveFleet", { fleetId: id, to: W });
  let small = go;
  for (let t = go.time; t < 96 * H; t += 37 * 60_000) small = engine.advanceTo(small, Math.min(96 * H, t + 37 * 60_000));
  assert.deepEqual(engine.advanceTo(small, 96 * H), engine.advanceTo(go, 96 * H));
  assert.ok(of(small, "SeaBattleResolved").length + of(small, "FleetSlippedAway").length > 0);
});

// ---- Plundering coasts (D-206)

const raidOf = (ships, wars = [["north", "east"]], task = "raid") => { const s = setup({ wars }); for (const pid of world.provinceIds) s.provinces[pid].morale = moraleTarget(rules, world, s, pid).target; return { s, id: fleet(s, "north", E, ships, task) }; };

test("raiders take half their share of what a hostile coast produces; the owner loses it, they keep half", () => {
  const { s } = raidOf({ raider: 2 });
  const share = 2 * rules.sea.units.raider.raidShare * F.coastShare;
  near(coastPlunder(rules, world, s, IH).share, share);
  const calm = raidOf({ raider: 2 }, undefined, "escort").s;
  const made = provinceProductionNow(rules, world, calm, IH);
  assert.ok(made.gold > 0 && made.manpower > 0);
  const [a, b] = [later(s, 1), later(calm, 1)];
  const gap = (realm, r) => a.realms[realm].resources[r] - b.realms[realm].resources[r];
  for (const r of PLUNDERED) {
    near(gap("east", r), -made[r] * share);
    near(gap("north", r), made[r] * share * F.raidKept);
  }
  near(gap("east", "manpower"), 0);
  near(gap("north", "manpower"), 0);
  near(realmIncome(rules, world, s).east.gold, made.gold * (1 - share), "the income shown is what comes in");
  near(realmIncome(rules, world, visibleState(rules, world, s, "p_east")).east.gold, made.gold * (1 - share), "in the owner's own view too");
});

test("a coast loses no more than the limit; peace, guards, a sea battle and independence protect it", () => {
  near(coastPlunder(rules, world, raidOf({ raider: 9 }).s, IH).share, F.raidShareMax * F.coastShare);
  assert.equal(coastPlunder(rules, world, raidOf({ raider: 2 }, []).s, IH).share, 0);
  assert.equal(coastPlunder(rules, world, raidOf({ raider: 2 }, undefined, "guard").s, IH).share, 0);
  assert.equal(coastPlunder(rules, world, raidOf({ raider: 2 }).s, FM).share, 0, "an independent town");
  const { s, id } = raidOf({ cog: 3 });
  fleet(s, "east", E, { cog: 3 });
  const t = later(s, 2);
  assert.ok(Object.values(t.seaBattles).some((x) => Object.values(x.sides).some((y) => y.fleets.includes(id))));
  assert.equal(coastPlunder(rules, world, t, IH).share, 0);
});

test("plunder is reported once there is something to tell, then once per report time, and catches up the same in steps", () => {
  const { s } = raidOf({ raider: 3 });
  const s1 = later(s, F.raidReportHours * 2 + 12);
  const told = s1.events.filter((e) => e.type === "GoodsRaided");
  assert.equal(told.length, 3);
  assert.deepEqual([told[0].payload.by, told[0].payload.realm, told[0].payload.zoneId], ["north", "east", E]);
  assert.ok(Object.values(told[0].payload.goods).some((n) => n >= F.raidReportFrom));
  let step = s;
  for (let h = 0; h < F.raidReportHours * 2 + 12; h++) step = later(step, 1);
  assert.deepEqual(step, s1);
});
