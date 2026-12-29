// A province with two ports on different seas (D-291): a fleet lies in one of them and never jumps to the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, days, fleetRoute, hours, isZone, portLain } from "../../engine/index.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { fleetMarkers, seaChart } from "../../ui/map/fleets.js";
import { recruitInfo, recruitSectionHtml } from "../../ui/panels/recruit.js";
import { newWorks, pressWorks, worksHtml, worksInfo } from "../../ui/panels/works.js";
import { order } from "../helpers.js";

const { rules, world } = await loadWorld("europe_full", "1200");
const { map } = await loadMapFiles("europe_full", "1200");
const engine = createEngine(rules, { world });
const chart = seaChart(createMapModel(map));
const HC = "prov_london", NEAR = "sea_narrow_seas", FAR = "sea_channel";

function game() {
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "p", realmId: "england" }] }));
  Object.assign(s.provinces[HC].buildings, { port: 1, shipyard: 2 });
  Object.assign(s.realms.england.resources, { gold: 9000, grain: 9000, timber: 9000, iron: 9000, manpower: 9000 });
  return s;
}
const send = (s, type, payload) => { const r = engine.applyOrder(s, order("p", type, payload, s.time), s.time); assert.ok(r.ok, r.reason); return structuredClone(r.state); };
const build = (s, ship = "raider") => structuredClone(engine.advanceTo(send(s, "BuildShip", { provinceId: HC, ship }), s.time + days(2)));
const spot = (s) => { const [m] = fleetMarkers(chart, s); return [m.x, m.y]; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a new ship lies in the port nearest to the city", () => {
  const { coast, ports, homePort } = world.provinces[HC];
  assert.ok(coast[NEAR] < coast[FAR] && ports[NEAR] !== ports[FAR]);
  assert.equal(homePort, ports[NEAR]);
  const s = build(game());
  const [f] = Object.values(s.fleets);
  assert.deepEqual([f.at, f.port], [HC, homePort]);
  assert.deepEqual(spot(s), chart.shore(HC, NEAR));
});

test("it leaves from where it lies, also for the sea of the other port, and never jumps on the way", () => {
  let s = build(game());
  const id = Object.keys(s.fleets)[0];
  s = send(s, "SetFleetTask", { fleetId: id, task: "raid" });
  assert.equal(fleetRoute(rules, world, s, s.fleets[id], FAR).path[0], NEAR);
  let at = spot(s);
  s = send(s, "MoveFleet", { fleetId: id, to: FAR });
  assert.deepEqual(spot(s), at, "it starts where it lay");
  for (let i = 0; s.fleets[id].at !== FAR || s.fleets[id].move; i++) {
    assert.ok(i < 2000);
    s = engine.advanceTo(s, s.time + hours(1) / 6);
    const now = spot(s);
    assert.ok(far(at, now) < 0.5 * far(chart.zones[NEAR], chart.zones[FAR]), "no jump");
    at = now;
  }
  // Home again by the Channel: it lies in the port there, and a new ship is another fleet.
  s = send(structuredClone(s), "MoveFleet", { fleetId: id, to: HC });
  while (s.fleets[id].move) s = engine.advanceTo(s, s.time + hours(1));
  assert.equal(portLain(world, s.fleets[id]), world.provinces[HC].ports[FAR]);
  assert.deepEqual(spot(s), chart.shore(HC, FAR));
  s = build(structuredClone(s));
  const other = Object.keys(s.fleets).find((x) => x !== id);
  assert.equal(portLain(world, s.fleets[other]), world.provinces[HC].homePort);
  const r = engine.applyOrder(s, order("p", "MergeFleets", { fleetId: other, intoFleetId: id }, s.time), s.time);
  assert.match(r.reason, /different Ports/);
});

test("a Port that closes sends its fleet to the sea it lies on; an old save's fleet counts as in the home port", () => {
  const s = build(game());
  const [f] = Object.values(s.fleets);
  f.port = world.provinces[HC].ports[FAR];
  delete s.provinces[HC].buildings.port;
  const out = engine.advanceTo(s, s.time + hours(1)).fleets[f.id];
  assert.deepEqual([out.at, out.port], [FAR, null]);
  assert.equal(portLain(world, { at: HC, port: null }), world.provinces[HC].homePort);
});

test("on every map each port reaches all the seas any port reaches", async () => {
  for (const id of ["europe_full", "europe"]) {
    const { world: w } = await loadWorld(id, "1200");
    const reach = (z, seen = new Set([z])) => { for (const l of w.seas.zones[z].lanes) if (l.name === null && !seen.has(l.id)) { seen.add(l.id); reach(l.id, seen); } return seen; };
    for (const p of Object.values(w.provinces)) for (const z of Object.keys(p.ports)) assert.equal(reach(z).size, reach(p.homePort).size, `${p.id} ${z}`);
    assert.ok(Object.keys(w.seas.zones).every((z) => isZone(w, z)));
  }
});

test("a new ship lies in the port chosen for it, beside a fleet there; the slipway keeps the choice (D-294)", () => {
  const far = world.provinces[HC].ports[FAR];
  let s = build(game());
  const near = Object.keys(s.fleets)[0];
  s = send(s, "BuildShip", { provinceId: HC, ship: "raider", port: far });
  s = send(s, "BuildShip", { provinceId: HC, ship: "raider", port: far });
  assert.deepEqual(s.provinces[HC].slipway.map((j) => j.port), [far, far]);
  s = structuredClone(engine.advanceTo(s, s.time + days(4)));
  assert.equal(s.provinces[HC].slipway.length, 0);
  const other = Object.values(s.fleets).filter((f) => f.id !== near);
  assert.deepEqual(other.map((f) => [f.at, f.port, f.ships]), [[HC, far, { raider: 2 }]]);
  assert.deepEqual(s.fleets[near].ships, { raider: 1 });
  for (const port of ["sea_north_sea", "nowhere"]) {
    const r = engine.applyOrder(s, order("p", "BuildShip", { provinceId: HC, ship: "raider", port }, s.time), s.time);
    assert.equal(r.code, "UnknownPort", port);
  }
});

test("the Recruit tab asks for the port only where there are two, the nearest first (D-294)", () => {
  const s = game();
  const ctx = { world, engine, state: s, playerId: "p" };
  const html = (pid, view) => recruitSectionHtml(recruitInfo(pid, ctx), "", { picked: "raider", ...view });
  const far = world.provinces[HC].ports[FAR], home = world.provinces[HC].homePort;
  assert.match(html(HC), new RegExp(`data-port="${home}" aria-pressed="true"[\\s\\S]*data-port="${far}" aria-pressed="false"`));
  assert.match(html(HC), new RegExp(`data-ship="raider:${home}"`));
  assert.match(html(HC, { port: far }), new RegExp(`data-ship="raider:${far}"`));
  const one = world.provinceIds.find((id) => s.provinces[id].owner === "england" && new Set(Object.values(world.provinces[id].ports)).size === 1);
  assert.doesNotMatch(html(one), /data-port=/);
});

test("the realm's page for ships asks for the port in each province with two (D-295)", () => {
  const s = game();
  const ctx = { world, engine, state: s, playerId: "p" };
  const far = world.provinces[HC].ports[FAR], home = world.provinces[HC].homePort;
  const selection = { works: { ...newWorks(), kind: "ships", pick: "raider" } };
  const html = () => worksHtml(worksInfo(ctx, selection.works), selection);
  const given = [];
  const press = (value) => assert.ok(pressWorks({ dataset: { works: value } }, { selection, orders: { give: (o) => given.push(o), clearNotice() {} }, refresh() {}, now: () => 0 }));
  assert.match(html(), new RegExp(`data-works="ship:${HC}:raider:${home}"`));
  press(`port:${HC}:${far}`);
  assert.match(html(), new RegExp(`data-works="port:${HC}:${far}" aria-pressed="true"`));
  assert.match(html(), new RegExp(`data-works="ship:${HC}:raider:${far}"`));
  press(`ship:${HC}:raider:${far}`);
  press("ship:prov_x:cog");
  assert.deepEqual(given.map((o) => o.payload), [{ provinceId: HC, ship: "raider", port: far }, { provinceId: "prov_x", ship: "cog" }]);
  assert.ok(engine.applyOrder(s, order("p", given[0].type, given[0].payload, s.time), s.time).ok);
});
