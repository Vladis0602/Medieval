// Trade by sea (D-185 to D-187): the zones of a map, routes along the lanes, winter, the tolls of
// independent harbours and the dues of Ports. The tiny map gets two seas: west in Westmarch and north in
// Greenwood lie on the West Sea, east in Ironhold on the East Sea, independent Fenmoor on both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createEngine, buildWorld, days, greatCircleKm, harbourDues, hours, hindranceText, lanesAt, realmIncome, routeHindrance, tradeRoute, visibleState } from "../../engine/index.js";
import { routeOpen } from "../../engine/trade.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";

const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const W = "sea_west", E = "sea_east";
const T = rules.data.economy.trade;
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);

function mapWith({ coasts = { [W]: [WM, GW, FM], [E]: [IH, FM] }, link = { via: [[10, 53]] } } = {}) {
  const map = structuredClone(files.map);
  for (const p of map.provinces) if (Object.values(coasts).flat().includes(p.id)) p.features = [...new Set([...p.features, "coastal"])];
  map.seas = { zones: [{ id: W, name: "West Sea", lat: 53, lon: 8, waters: "open", coasts: coasts[W] }, { id: E, name: "East Sea", lat: 53, lon: 12, waters: "sheltered", coasts: coasts[E] }], links: [{ a: W, b: E, ...link }] };
  return map;
}
const scenario = structuredClone(files.scenario);
const [west, east] = scenario.realms;
delete east.moraleOverrides;
scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
scenario.provinces[GW] = { owner: "north", fortLevel: 1, capital: true };
scenario.provinces[HC] = { owner: "south", fortLevel: 0, capital: true };
Object.assign(scenario, { startingWars: [], startSeason: "summer", diplomacy: { maxAllianceSize: 3, startingAlliances: [], affinities: [] } });
const world = buildWorld(rules, mapWith(), scenario);
const engine = createEngine(rules, { world });
const REALMS = ["west", "east", "north", "south"];

function setup(ports, ...allies) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: REALMS.map((r) => ({ id: `p_${r}`, realmId: r })) }));
  s.armies = {};
  if (allies.length) ally(s, ...allies);
  for (const p of Object.values(s.provinces)) p.buildings = {};
  for (const [pid, level] of Object.entries(ports)) s.provinces[pid].buildings.port = level;
  for (const r of REALMS) s.realms[r].resources = { gold: 5000, grain: 5000, timber: 5000, iron: 5000, horses: 5000, manpower: 0 };
  return s;
}
/** The same with the independent harbour besieged, so that it is out of the way. */
const shut = (s) => { s.provinces[FM].occupation = { realm: "south", holdSince: null }; return s; };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m ?? ""} ${a} ≠ ${b}`);
const at = (id) => world.provinces[id] ?? world.seas.zones[id];
const out = (a, b) => greatCircleKm(at(a), at(b)) * T.seaRouteDistanceFactor;
const lane = greatCircleKm({ lat: 53, lon: 8 }, { lat: 53, lon: 10 }) + greatCircleKm({ lat: 53, lon: 10 }, { lat: 53, lon: 12 });
const route = (s, a, b, w = world) => tradeRoute(rules, w, s, a, b);
const ok = (s, realm, type, payload) => { const r = engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time); assert.ok(r.ok, `${type}: ${r.reason}`); return r.state; };
const deal = (s, a, b, terms) => { s = ok(s, a, "ProposeTrade", { realmId: b, ...terms }); return ok(s, b, "AcceptTrade", { proposalId: Object.keys(s.proposals)[0] }); };

test("goods sail from Port to Port along the lanes, with nothing but sea between the allies", () => {
  assert.equal(route(shut(setup({ [WM]: 1 }, "west", "east")), "west", "east"), null, "both ends need a Port");
  const s = setup({ [WM]: 1, [IH]: 1 }, "west", "east");
  const r = route(s, "west", "east");
  assert.deepEqual([r.path, r.sea, r.lanes, r.harbours], [[WM, IH], [[WM, IH]], [[W, E]], []]);
  const km = out(WM, W) + lane + out(E, IH);
  near(r.km, km);
  near(r.hours, km / T.seaSpeedKmh);
  near(r.loss, (km / 500) * T.carriageLossPer500Km);
  assert.deepEqual(route(s, "east", "west").lanes, [[E, W]]);
});

test("two Ports on the same sea: straight across it", () => {
  const s = setup({ [WM]: 1, [GW]: 1 }, "west", "north");
  const r = route(s, "west", "north");
  assert.deepEqual([r.sea, r.lanes], [[[WM, GW]], [[W]]], "quicker than the road");
  near(r.km, out(WM, GW));
});

test("without a lane between them, or on a map without seas, no ship sails", () => {
  const apart = mapWith();
  apart.seas.links = [];
  const bare = structuredClone(files.map);
  for (const map of [apart, bare]) assert.equal(route(shut(setup({ [WM]: 1, [IH]: 1 }, "west", "east")), "west", "east", buildWorld(rules, map, scenario)), null);
});

test("a better Port and Trading Posts cut the loss, within the limit", () => {
  const loss = (ports, posts = {}) => { const s = setup(ports, "west", "east"); for (const [pid, n] of Object.entries(posts)) s.provinces[pid].buildings.trading_post = n; return route(s, "west", "east").loss; };
  const plain = loss({ [WM]: 1, [IH]: 1 });
  near(loss({ [WM]: 1, [IH]: 2 }), plain * 0.75);
  near(loss({ [WM]: 2, [IH]: 2 }), plain * 0.75, "once");
  near(loss({ [WM]: 1, [IH]: 2 }, { [WM]: 1 }), plain * 0.75 * 0.7);
  near(loss({ [WM]: 1, [IH]: 2 }, { [WM]: 2, [IH]: 9 }), plain * 0.75 * (1 - T.tradingPostMaxReduction));
});

test("winter slows ships and costs more goods, most on open waters", () => {
  const s = setup({ [WM]: 1, [IH]: 1 }, "west", "east");
  const winter = { ...s, time: days(15) };
  const { speed, loss } = rules.terrain.seasons.sea;
  const parts = [[out(WM, W), "open"], [lane / 2, "open"], [lane / 2, "sheltered"], [out(E, IH), "sheltered"]];
  const r = route(winter, "west", "east");
  near(r.hours, parts.reduce((sum, [km, w]) => sum + km / (T.seaSpeedKmh * speed[w].winter), 0));
  near(r.loss, (parts.reduce((sum, [km, w]) => sum + km * loss[w].winter, 0) / 500) * T.carriageLossPer500Km);
  assert.ok(speed.open.winter < speed.sheltered.winter && loss.open.winter > loss.sheltered.winter);
});

test("a lane may count more or less than its length", () => {
  const w = buildWorld(rules, mapWith({ link: { km: 5000, stubs: [] } }), scenario);
  const r = route(setup({ [WM]: 1, [IH]: 1 }, "west", "east"), "west", "east", w);
  near(r.km, out(WM, W) + 5000 + out(E, IH));
  assert.equal(r.loss, T.carriageLossCap);
});

test("a harbour besieged out of sight: the view knows it takes no goods, not who besieges it, and the refusal says why (D-346)", () => {
  const s = setup({ [IH]: 1 }, "west", "east");
  s.provinces[FM].occupation = { realm: "south", holdSince: null };
  const view = visibleState(rules, world, s, "p_west");
  assert.deepEqual(view.harboursShut, [FM]);
  const far = { ...view, provinces: { ...view.provinces, [FM]: { ...view.provinces[FM], occupation: null } } }; // as from a distance
  assert.equal(route(far, "west", "east"), null, "no offer that would be refused");
  assert.ok(route({ ...far, harboursShut: [] }, "west", "east"), "without the news it seemed open");
  assert.deepEqual(routeHindrance(rules, world, far, "west", "east"), { sieges: [FM], ports: [] });
  const r = engine.applyOrder(s, order("p_west", "ProposeTrade", { realmId: "east", give: { gold: 100 } }), s.time);
  assert.deepEqual([r.ok, r.code], [false, "NoRoute"]);
  assert.match(r.reason, new RegExp(`: ${world.provinces[FM].name} is under siege$`));
  s.provinces[FM].occupation = null;
  assert.deepEqual(visibleState(rules, world, s, "p_west").harboursShut, []);
  assert.deepEqual(routeHindrance(rules, world, s, "west", "east"), { sieges: [], ports: [] });
});

test("what is in the way: a Port closed by ships, or nothing that passes by itself (D-346)", () => {
  const s = shut(setup({ [WM]: 1, [IH]: 1 }, "west", "east"));
  s.blockades = { [IH]: { zones: [E], by: "south", since: 0 } };
  const h = routeHindrance(rules, world, s, "west", "east");
  assert.ok([...h.sieges, ...h.ports].length > 0);
  assert.equal(hindranceText(world, { sieges: [], ports: [IH] }), `${world.provinces[IH].name} has its Port closed by ships`);
  assert.equal(hindranceText(world, { sieges: [WM, FM], ports: [] }), `${world.provinces[WM].name} and ${world.provinces[FM].name} are under siege`);
  const bare = setup({}, "west", "east");
  bare.provinces[FM].owner = "south";
  assert.equal(hindranceText(world, routeHindrance(rules, world, bare, "west", "east")), "", "no way at all: the rule is told instead");
});

test("an independent harbour lets goods from land to sea for a toll, but is no road and closes when besieged", () => {
  const s = setup({ [IH]: 1 }, "west", "east");
  const r = route(s, "west", "east");
  assert.deepEqual([r.path, r.sea, r.lanes, r.harbours], [[WM, FM, IH], [[FM, IH]], [[E]], [FM]], "not by land through it, though Ironhold is next door");
  const carriage = (r.km / 500) * T.carriageLossPer500Km;
  near(r.loss, 1 - (1 - carriage) * (1 - T.harbourToll));
  near(r.toll, (1 - carriage) * T.harbourToll);
  const back = route(s, "east", "west");
  assert.deepEqual([back.path, back.harbours], [[IH, FM, WM], [FM]], "from sea to land as well");
  near(back.loss, r.loss);
  assert.equal(routeOpen(rules, s, "west", r), true);
  s.provinces[FM].occupation = { realm: "south" };
  assert.deepEqual([route(s, "west", "east"), routeOpen(rules, s, "west", r)], [null, false]);
  s.provinces[FM].occupation = null;
  s.provinces[FM].owner = "minor_rebels";
  assert.equal(route(s, "west", "east"), null, "rebels let nothing through");
});

test("goods pay a toll only when there is no way without", () => {
  const w = buildWorld(rules, mapWith({ link: { km: 3000 } }), scenario);
  assert.deepEqual(route(setup({ [WM]: 1, [IH]: 1 }, "west", "east"), "west", "east", w).harbours, [], "though the harbour is far quicker");
});

test("a lost Port cuts the lane; the contract waits and goes on when it is back", () => {
  let s = deal(setup({ [WM]: 1, [IH]: 1 }, "west", "east"), "west", "east", { give: { iron: 2 }, get: { gold: 7 }, days: 4 });
  s = structuredClone(s);
  s.provinces[FM].occupation = { realm: "south", holdSince: null };
  s.provinces[WM].buildings.port = 0;
  s.provinces[FM].owner = "minor_rebels";
  const cut = engine.advanceTo(s, s.time + hours(2));
  assert.equal(Object.values(cut.trades)[0].route, null);
  const back = structuredClone(cut);
  back.provinces[WM].buildings.port = 1;
  assert.deepEqual(Object.values(engine.advanceTo(back, back.time + hours(1)).trades)[0].route.lanes, [[W, E]]);
});

test("a contract through a Port pays dues at both ends, once for each ally and only if it is worth something", () => {
  const plain = setup({ [WM]: 2, [IH]: 1 }, "west", "east");
  const terms = { give: { iron: 2 }, get: { gold: 7 }, days: 4 };
  const s = deal(plain, "west", "east", terms);
  const per = rules.buildings.buildings.port.effects.goldPerLane;
  const dues = (x, pid) => harbourDues(rules, world, x, pid);
  assert.deepEqual([dues(plain, WM), dues(s, WM), dues(s, IH), dues(s, GW)], [0, 2 * per, per, 0]);
  assert.deepEqual(lanesAt(rules, world, s, WM), ["east"]);
  near(realmIncome(rules, world, s).west.gold - realmIncome(rules, world, plain).west.gold, 2 * per);
  assert.equal(dues(deal(s, "west", "east", terms), WM), 2 * per, "a second contract is the same lane");
  assert.equal(dues(deal(plain, "west", "east", { give: { grain: 0.1 }, get: { gold: 0.1 }, days: 4 }), WM), 0, "too small");
  assert.equal(dues(visibleState(rules, world, s, "p_west"), WM), 2 * per, "the owner sees them");
  const held = structuredClone(s);
  held.provinces[WM].occupation = { realm: "south" };
  assert.equal(dues(held, WM), 0);
});

test("a bad sea is refused with the reason", () => {
  const bad = (change, why) => { const map = mapWith(); change(map.seas); assert.throws(() => buildWorld(rules, map, scenario), why); };
  bad((x) => { x.zones[0].coasts.push(HC); }, /not a coastal province/);
  bad((x) => { x.zones[0].waters = "lava"; }, /unknown waters/);
  bad((x) => { x.zones[1].id = "east"; }, /must start with sea_/);
  bad((x) => { x.links[0].b = "sea_gone"; }, /unknown zones/);
  bad((x) => { x.links.push({ a: E, b: W, km: 5 }); }, /listed twice/);
  bad((x) => { delete x.links[0].via; }, /needs via points/);
  bad((x) => { delete x.links; }, /zones and links/);
});

test("on the maps of the game every coastal province is on a sea, and northern and southern Ports are joined", async () => {
  for (const id of ["europe", "europe_full"]) {
    const { map, scenario: sc } = await loadMapFiles(id, "1200");
    const w = buildWorld(rules, map, sc);
    for (const pid of w.provinceIds) assert.equal(Boolean(w.seas.ofProvince[pid]), w.provinces[pid].features.includes("coastal"), `${id} ${pid}`);
    const seen = new Set([Object.keys(w.seas.zones)[0]]);
    for (const z of seen) for (const l of w.seas.zones[z].lanes) seen.add(l.id);
    assert.equal(seen.size, Object.keys(w.seas.zones).length, id);
  }
});

test("lanes are as long as tools/maplib.py says, and it accepts the seas of both maps", async () => {
  const maps = [];
  for (const id of ["europe", "europe_full"]) maps.push(await loadMapFiles(id, "1200"));
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import lane_km, validate_seas",
    "out = []",
    "for m in json.load(sys.stdin):",
    "    z = {x['id']: x for x in m['seas']['zones']}",
    "    out.append({'errors': validate_seas(m), 'km': [lane_km(l, z) for l in m['seas']['links']]})",
    "print(json.dumps(out))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify(maps.map((m) => m.map)), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  JSON.parse(py.stdout).forEach((r, i) => {
    const w = buildWorld(rules, maps[i].map, maps[i].scenario);
    assert.deepEqual(r.errors, []);
    maps[i].map.seas.links.forEach((l, k) => near(w.seas.zones[l.a].lanes.find((x) => x.id === l.b).km, r.km[k], `${l.a} ${l.b}`));
  });
});
