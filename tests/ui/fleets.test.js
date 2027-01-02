// Fleets on screen (D-193): markers and lines, the fleet bar, tooltips, ship building, and the news.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { FLEET, blockadeMarkers, fleetLine, fleetMarkers, restOfLine, seaBattleMarkers, seaChart } from "../../ui/map/fleets.js";
import { fleetBarHtml, fleetInfo, seaTipHtml, voyageTipHtml } from "../../ui/panels/fleet.js";
import { captureAlert, captureInfo, captureSectionHtml } from "../../ui/panels/capture.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { recruitInfo, recruitSectionHtml } from "../../ui/panels/recruit.js";
import { newWorks, worksHtml, worksInfo } from "../../ui/panels/works.js";
import { outlinerHtml, outlinerInfo } from "../../ui/panels/outliner.js";
import { tipHtml } from "../../ui/panels/tips.js";
import { shipOptions } from "../../ui/panels/ships.js";
import { orderFor } from "../../ui/orders.js";
import { undoOrders } from "../../ui/undo.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { createSelection } from "../../ui/selection.js";
import { rules } from "../helpers.js";
import { engine, world, map as mapData, setup, fleet, ok, later, of, WM, IH, W, E } from "../fixtures/seaWorld.js";

// Drawn as a map without shores: straight from the towns. With shores: seaLanes.test.js.
const chart = seaChart(createMapModel({ ...mapData, seas: { ...mapData.seas, shores: undefined } }));
const ctx = (state) => ({ world, engine, state, playerId: "p_west" });
const see = (s) => engine.visibleState(s, "p_west");
const war = () => setup({ wars: [["west", "east"]] });

test("ships are drawn below their zone, beside their Port, and along the lane while they sail", () => {
  let s = setup();
  const a = fleet(s, "west", W, { raider: 1.4 }, "raid"), b = fleet(s, "west", W, { cog: 1 }), c = fleet(s, "west", WM, { cog: 1 });
  const at = () => Object.fromEntries(fleetMarkers(chart, see(s)).map((m) => [m.id, m]));
  let m = at();
  assert.deepEqual([m[a].x, m[a].y], chart.zones[W]);
  assert.ok(m[a].dy > 0 && m[a].dx < m[b].dx && m[a].raiding && !m[b].raiding);
  assert.equal(m[a].text, "2", "a damaged ship is still a ship");
  assert.ok(Math.hypot(m[c].dx, m[c].dy) > 20);
  s = ok(s, "west", "MoveFleet", { fleetId: a, to: E });
  const { leg } = s.fleets[a].move;
  s = later(s, (leg.arriveAt - leg.startedAt) / 7.2e6);
  m = at();
  assert.ok(m[a].x !== chart.zones[W][0] && m[a].dx === 0);
  const line = fleetLine(chart, s.fleets[a], s.time);
  assert.deepEqual([line[0], line.at(-1)], [[m[a].x, m[a].y], chart.zones[E]]);
  const back = fleetLine(chart, s.fleets[a], s.time, { path: [WM], back: true });
  assert.ok(Math.hypot(back[0][0] - line[0][0], back[0][1] - line[0][1]) < 1e-6, "it turns where it is");
  assert.deepEqual(back.at(-1), chart.at(WM));
  assert.deepEqual(restOfLine([[0, 0], [10, 0], [10, 10]], 0.75), [[10, 5], [10, 10]]);
  assert.deepEqual(seaBattleMarkers(chart, s), []);
});

test("the bar: ships, task, and a voyage with its forecast", () => {
  const s = war();
  const id = fleet(s, "west", WM, { cog: 3 });
  fleet(s, "west", E, { raider: 1 }, "raid");
  fleet(s, "east", E, { war_galley: 1 }, "raid");
  const info = (t = null) => fleetInfo(id, t, ctx(see(s)));
  const bar = fleetBarHtml(info());
  assert.match(bar, /3 ships/);
  assert.match(bar, /In the Port of/);
  assert.match(bar, /data-fleet="task:raid"/);
  assert.match(bar, /data-command="split"/);
  const card = fleetBarHtml(info(E), { mode: "move" });
  assert.match(card, /You win/);
  assert.match(card, /data-fleet="go:guard"/);
  assert.match(voyageTipHtml(info(E)), /Right-click: guard/);
  assert.match(fleetBarHtml(info(IH), { mode: "move" }), /blocked/, "no way into a hostile Port");
  assert.match(fleetBarHtml(info(), { mode: "split", split: { cog: 1 } }), /data-fleet="split">/);
  assert.match(fleetBarHtml({ ...info(), damaged: true, strength: 0.5 }), /Repairs 20% a day/);
  assert.equal(fleetInfo("fleet_none", null, ctx(s)), null);
  assert.match(seaTipHtml(E, ctx(see(s))), /enemy/);
});

test("another realm's fleet has no buttons", () => {
  const s = war();
  const id = fleet(s, "east", W, { cog: 1 });
  fleet(s, "west", W, { cog: 1 }); // a lookout (D-336)
  assert.doesNotMatch(fleetBarHtml(fleetInfo(id, null, ctx(see(s)))), /data-fleet=|data-command=/);
});

test("the buttons make the engine's orders", () => {
  const sel = { province: WM, army: null, fleet: "fleet_1", split: { cog: 1 } };
  assert.deepEqual(orderFor("Fleet", `go:raid:${E}`, sel), { type: "MoveFleet", payload: { fleetId: "fleet_1", to: E, task: "raid" }, section: "army" });
  assert.deepEqual(orderFor("Fleet", `go::${WM}`, sel).payload, { fleetId: "fleet_1", to: WM });
  assert.deepEqual(orderFor("Fleet", "task:guard", sel).payload, { fleetId: "fleet_1", task: "guard" });
  assert.deepEqual(orderFor("Fleet", "merge:fleet_2", sel).payload, { fleetId: "fleet_2", intoFleetId: "fleet_1" });
  assert.deepEqual(orderFor("Fleet", "split", sel), { type: "SplitFleet", payload: { fleetId: "fleet_1", ships: { cog: 1 } }, section: "army" });
  assert.equal(orderFor("Fleet", "disband", sel).type, "DisbandFleet");
  assert.deepEqual(orderFor("BuildShip", "cog", sel).payload, { provinceId: WM, ship: "cog" });
  assert.deepEqual(orderFor("BuildShip", `cog:${W}`, sel).payload, { provinceId: WM, ship: "cog", port: W });
  const selection = createSelection();
  selection.pickFleet("fleet_1");
  assert.ok(selection.any() && !selection.armies().length);
  selection.pickArmy("army_1");
  assert.equal(selection.fleet, null);
});

test("ships are built from the Recruit tab and the Build page, and show in the lists", () => {
  let s = setup();
  s = ok(s, "west", "BuildShip", { provinceId: WM, ship: "raider" });
  const view = see(s);
  const tab = recruitSectionHtml(recruitInfo(WM, ctx(view)), "", { picked: "cog" });
  assert.match(tab, /In progress/);
  assert.match(tab, /data-ship="cog"/);
  assert.match(tab, /data-cancel-ship/);
  const works = { ...newWorks(), kind: "ships", pick: "cog" };
  const page = worksInfo(ctx(view), works);
  assert.ok(page.tiles.length >= 3);
  assert.match(worksHtml(page, { works }), new RegExp(`data-works="ship:${WM}:cog"`));
  assert.ok(outlinerInfo(ctx(view)).recruits.some((w) => w.name === "Raider"));
  assert.doesNotMatch(outlinerHtml(outlinerInfo(ctx(view))), /out-fleets/);
  fleet(s, "west", WM, { cog: 2 });
  assert.match(outlinerHtml(outlinerInfo(ctx(see(s)))), /data-go="fleet:/);
  assert.match(tipHtml("ship:war_galley", ctx(view)), /open seas in winter/);
  assert.match(tipHtml("building:shipyard:1", ctx(view)), /Level 1 builds/);
  assert.match(tipHtml("building:shipyard:1", { ...ctx(view), engine: { rules } }), /War Galley/);
});

test("the news: raids, battles and lost fleets, for both sides", () => {
  const say = (type, payload, realmId) => noticeFor({ id: "e", type, time: 0, payload }, { world, rules, realmId });
  const raid = { by: "east", realm: "west", fleetId: "fleet_1", zoneId: W, goods: { grain: 20 }, kept: { grain: 10 } };
  assert.equal(say("GoodsRaided", raid, "west").level, "urgent");
  assert.match(say("GoodsRaided", raid, "east").text, /10 grain/);
  assert.equal(say("GoodsRaided", raid, "north"), null);
  let s = war();
  fleet(s, "west", W, { raider: 1 }, "raid");
  fleet(s, "east", W, { cog: 6 });
  fleet(s, "west", W, { cog: 6 });
  s = later(s, 60);
  const [fight] = of(s, "SeaBattleStarted"), [end] = of(s, "SeaBattleResolved");
  assert.match(say("SeaBattleStarted", fight, "west").title, /Sea battle/);
  assert.ok(say("SeaBattleResolved", end, "west") && say("SeaBattleResolved", end, "east"));
  assert.equal(say("SeaBattleResolved", end, "north"), null);
});

test("a blockade: what it would close, its button, the mark at the Port and the news", () => {
  const s = war();
  const id = fleet(s, "west", WM, { cog: 2 });
  fleet(s, "west", E, { raider: 0.1 }); // eyes there
  s.provinces[IH].buildings = { port: 1 };
  const own = structuredClone(s);
  const seen = see(own);
  seen.provinces = { ...seen.provinces, [IH]: { ...seen.provinces[IH], buildings: { port: 1 } } };
  const card = (x) => fleetBarHtml(fleetInfo(id, E, ctx(x)), { mode: "move" });
  assert.match(card(seen), /data-fleet="go:blockade"/);
  assert.match(card(seen), /it takes 3 ships, you have 2/);
  seen.fleets = { ...seen.fleets, [id]: { ...seen.fleets[id], ships: { cog: 3 } } };
  assert.match(card(seen), /closes Ironhold/);
  assert.match(fleetBarHtml(fleetInfo(id, null, ctx(seen))), /data-fleet="task:blockade"/);
  s.blockades = { [WM]: { zones: [W], by: "east", since: 0 } };
  assert.match(provincePanelHtml(provinceInfo(WM, { world, rules, view: see(s), realmId: "west" })), /Port closed by/);
  const [m] = blockadeMarkers(chart, see(s));
  assert.ok(m && Math.abs(Math.hypot(m.dx, m.dy) - 20) < 1e-6);
  const say = (type, payload, realmId) => noticeFor({ id: "e", type, time: 0, payload }, { world, rules, realmId });
  const p = { provinceId: WM, realm: "west", by: "east", zoneId: W, shut: true };
  assert.equal(say("BlockadeBegan", p, "west").level, "urgent");
  assert.ok(say("BlockadeBegan", p, "east") && say("BlockadeLifted", p, "west") && !say("BlockadeBegan", p, "north"));
});

test("plundered coasts show in the fleet bar, the province, its output and the owner's tab line (D-206)", () => {
  const s = war();
  const id = fleet(s, "west", E, { raider: 2 }, "raid");
  const mine = fleetInfo(id, null, ctx(see(s)));
  assert.match(fleetBarHtml(mine), /10% of what enemy provinces on this sea produce/);
  assert.match(fleetBarHtml(mine), /Plunders the coast of Ironhold/);
  const theirs = { world, engine, state: engine.visibleState(s, "p_east"), playerId: "p_east" };
  const c = captureInfo(IH, theirs);
  assert.match(captureSectionHtml(c), /plunders this coast[\s\S]*They take 10% of its output[\s\S]*on guard/);
  assert.match(captureAlert(c), /^Plundered from the sea by /);
  assert.match(tipHtml(`output:${IH}:gold`, theirs), /Plundered from the sea<\/dt><dd>−10%/);
  assert.doesNotMatch(tipHtml(`output:${IH}:manpower`, theirs), /Plundered/);
  s.fleets[id].at = WM;
  assert.match(fleetBarHtml(fleetInfo(id, E, ctx(see(s))), { mode: "move" }), /Raid: plunders Ironhold/);
});

test("a ship names the Shipyard it is built in, also where the Port is still missing (D-263)", () => {
  const s = setup(), blocked = (ship) => shipOptions(WM, ctx(s)).find((o) => o.ship === ship).blocked;
  s.provinces[WM].buildings = {};
  assert.equal(blocked("cog"), "Needs Shipyard 1, and a Port before it");
  s.provinces[WM].buildings = { port: 1 };
  assert.equal(blocked("cog"), "Needs Shipyard 1");
  s.provinces[WM].buildings = { port: 1, shipyard: 1 };
  assert.equal(blocked("war_galley"), "Needs Shipyard 2");
  s.provinces[WM].buildings = { shipyard: 2 };
  assert.equal(blocked("cog"), "Needs Shipyard 1, and a Port before it", "the Port was destroyed");
  assert.match(tipHtml("ship:war_galley", ctx(s)), /Built in<\/dt><dd>Shipyard 2/);
});

test("a fleet on the way between two seas (D-301): marker, line, name, order and undo", () => {
  const line = (a, b) => ({ W: { E: [[0, 0], [10, 0]], T: [[0, 0], [0, 10]] }, E: { W: [[10, 0], [0, 0]] }, T: { W: [[0, 10], [0, 0]] } })[a][b];
  const sea = { zones: { W: [0, 0], E: [10, 0] }, zoneOf: { T: ["W"] }, sail: line, at: (id) => ({ W: [0, 0], E: [10, 0], T: [0, 10] })[id], home: () => "W", shore: () => null };
  const near = (got, want) => assert.deepEqual(got.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)), want);
  const lies = { id: "fleet_1", owner: "x", at: "W", spot: { to: "E", f: 0.4 }, move: null, ships: { cog: 1 }, lost: {}, task: "guard" };
  const [m] = fleetMarkers(sea, { fleets: { fleet_1: lies }, time: 0 });
  assert.deepEqual([m.x, m.y, m.dx, m.dy, m.onWay], [4, 0, 0, -FLEET.overWay, true], "above its point, which the dot marks (D-341)");
  near(fleetLine(sea, lies, 0, { path: [], back: false, stop: { at: "W", to: "E", f: 0.1 } }), [[4, 0], [1, 0]]);
  near(fleetLine(sea, lies, 0, { path: ["W", "T"], back: false, stop: null }), [[4, 0], [0, 0], [0, 10]]);
  near(fleetLine(sea, lies, 0, { path: ["W"], back: false, stop: { at: "W", to: "T", f: 0.5 } }), [[4, 0], [0, 0], [0, 5]]);
  const sails = { ...lies, spot: null, move: { path: [], stop: { at: "E", to: "W", f: 0.2 }, leg: { from: "W", to: "E", startedAt: 0, arriveAt: 100, stopAt: 80 } } };
  near(fleetLine(sea, sails, 50), [[5, 0], [8, 0]]);
  near(fleetLine(sea, sails, 50, { path: [], back: true, stop: { at: "W", to: "E", f: 0.2 } }), [[5, 0], [2, 0]]);
  assert.deepEqual(orderFor("Fleet", `go:guard:${W}|${E}|0.25`, { province: null, army: null, fleet: "fleet_1" }).payload, { fleetId: "fleet_1", to: W, toward: E, frac: 0.25, task: "guard" });
  const undo = undoOrders(["fleet_1"], { fleets: { fleet_1: lies } }, { fleets: { fleet_1: { ...sails, at: "W" } }, time: 50 });
  assert.deepEqual(undo, [{ type: "MoveFleet", payload: { fleetId: "fleet_1", to: "W", toward: "E", frac: 0.4 } }]);
  assert.deepEqual(undoOrders(["fleet_1"], { fleets: { fleet_1: lies } }, { fleets: { fleet_1: lies } }), []);
});

test("the bar of a fleet under way to a point of a way says where and when (D-301)", () => {
  let s = setup();
  const id = fleet(s, "west", W, { war_galley: 2 });
  s = ok(s, "west", "MoveFleet", { fleetId: id, to: W, toward: E, frac: 0.3 });
  const info = fleetInfo(id, { place: E, lane: { at: E, to: W, f: 0.2 } }, ctx(see(s)));
  assert.match(info.status, /^Sailing to the .+, towards the .+ · arrives Day/);
  assert.match(info.order.the, /, towards the /);
  assert.ok(info.order.hours > 0 && !info.order.blocked);
  assert.match(fleetBarHtml(info, {}), /arrives Day/);
});
