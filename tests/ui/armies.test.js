// Army markers (M5, D-094): positions on the overlay, fan-out, routes, hit-testing, and the army
// bar. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, pairKey } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyName } from "../../ui/annals.js";
import { armyMarkers, companies, linePath, MARKER, markerAt, routeLine, seatPoints, textOn } from "../../ui/map/armies.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
// The tiny map has no polygons; a model only needs its seats and projection here.
const eu = await loadMapFiles("europe", "1200");
const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const seats = Object.fromEntries(files.map.provinces.map((p, i) => [p.id, [i * 100, i * 10]]));

test("seat points come from each province's seat coordinates", () => {
  const model = createMapModel(eu.map);
  const pts = seatPoints(model);
  const paris = eu.map.provinces.find((p) => p.id === "prov_paris");
  assert.deepEqual(pts.prov_paris, model.proj.toXY(paris.lon, paris.lat));
  assert.equal(Object.keys(pts).length, eu.map.provinces.length);
});

test("field armies get a marker at their seat; garrisons don't", () => {
  const s = fresh();
  const m = armyMarkers(seats, s, 0);
  const ids = m.map((x) => x.id);
  for (const a of Object.values(s.armies)) assert.equal(ids.includes(a.id), a.role === "field", a.id);
  const a1 = m.find((x) => x.id === "army_1");
  assert.deepEqual([a1.x, a1.y, a1.dx, a1.moving], [...seats[WM], 0, false]);
  assert.equal(a1.count, companies(s.armies.army_1));
});

test("armies standing in one province fan out side by side, in id order", () => {
  const s = fresh();
  s.armies.army_8 = { ...structuredClone(s.armies.army_1), id: "army_8" };
  s.armies.army_9 = { ...structuredClone(s.armies.army_1), id: "army_9" };
  const here = armyMarkers(seats, s, 0).filter((x) => x.x === seats[WM][0] && x.y === seats[WM][1]);
  assert.deepEqual(here.map((x) => [x.id, x.dx]), [["army_1", -MARKER.spacing], ["army_8", 0], ["army_9", MARKER.spacing]]);
});

test("a moving army is drawn along its link at the engine's fraction, and its route follows the path", () => {
  let s = fresh();
  s = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: IH }), 0).state;
  const a = s.armies.army_1;
  const { leg } = a.move;
  const mid = (leg.startAt + leg.endAt) / 2;
  const m = armyMarkers(seats, s, mid).find((x) => x.id === "army_1");
  assert.equal(m.moving, true);
  assert.ok(Math.abs(m.x - (seats[leg.a][0] + seats[leg.b][0]) / 2) < 1e-6);
  assert.ok(Math.abs(m.y - (seats[leg.a][1] + seats[leg.b][1]) / 2) < 1e-6);
  const line = routeLine(seats, a, mid);
  assert.deepEqual(line[0], [m.x, m.y]);
  assert.deepEqual(line.slice(1), [seats[leg.b], ...a.move.path.map((p) => seats[p])]);
  assert.equal(line.at(-1), seats[IH]);
  assert.equal(linePath([[0, 0], [1.25, 2]]), "M0.0 0.0L1.3 2.0");
  assert.deepEqual(routeLine(seats, fresh().armies.army_1, 0), []);
});

test("hit-testing picks the nearest marker within the radius (shield centre above the seat)", () => {
  const markers = [{ id: "a", x: 0, y: 0, dx: 0 }, { id: "b", x: 0, y: 0, dx: 26 }];
  const toScreen = (x, y) => [x + 100, y + 100];
  const cy = 100 - MARKER.height / 2;
  assert.equal(markerAt(markers, toScreen, 100, cy, 15), "a");
  assert.equal(markerAt(markers, toScreen, 124, cy, 15), "b");
  assert.equal(markerAt(markers, toScreen, 100, cy + 30, 15), null);
  assert.equal(markerAt(markers, toScreen, 100, cy + 20, 22), "a", "touch reaches further");
});

test("names, counts and readable text colour", () => {
  assert.equal(armyName({ id: "army_12" }), "Army 12");
  assert.equal(companies({ units: { a: 2, b: 3 } }), 5);
  assert.equal(textOn("#c9a227"), "#2b2116");
  assert.equal(textOn("#2f4f9e"), "#ffffff");
});

test("army bar: status, and a Move button for the province in the panel with the engine's verdict", () => {
  const s = fresh();
  delete s.relations[pairKey("west", "east")]; // at peace: east's land is closed
  const ctx = { world, engine, state: s, playerId: "player_1" };
  const here = armyInfo("army_1", WM, ctx);
  assert.equal(here.own, true);
  assert.equal(here.order, null, "no button for the province it stands in");
  assert.match(here.status, /^In /);
  const go = armyInfo("army_1", GW, ctx);
  assert.equal(go.order.type, "Move");
  assert.equal(go.order.blocked, null);
  assert.ok(go.order.hours > 0);
  const html = armyBarHtml(go, { mode: "move" });
  assert.match(html, /data-move="Move" data-target="prov_greenwood"/);
  assert.match(html, /<h3>Move to Greenwood<\/h3>/);
  assert.doesNotMatch(html, /disabled/);
  assert.doesNotMatch(armyBarHtml(go), /data-move/, "only once a target is being picked");
  const shut = armyInfo("army_1", IH, ctx);
  assert.ok(shut.order.blocked, "peace closes east's land");
  assert.match(armyBarHtml(shut, { mode: "move" }), / disabled/);
  // Someone else's army: no orders.
  assert.equal(armyInfo("army_2", WM, ctx).order, null);
  assert.equal(armyInfo("army_99", WM, ctx), null);
});

test("a marching army shows its destination and arrival, and offers Redirect", () => {
  let s = fresh();
  s = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: FM }), 0).state;
  const a = armyInfo("army_1", GW, { world, engine, state: s, playerId: "player_1" });
  assert.match(a.status, /^Marching to /);
  assert.ok(a.etaAt > 0);
  assert.equal(a.order.type, "Redirect");
  assert.match(armyBarHtml(a, { mode: "move" }), /data-move="Redirect"/);
  assert.equal(armyInfo("army_1", FM, { world, engine, state: s, playerId: "player_1" }).order, null, "already going there");
});

test("hover and selection live on the overlay layer, not in the base map (D-083)", async () => {
  const { buildMapSvg, buildOverlaySvg } = await import("../../ui/map/mapSvg.js");
  const model = createMapModel(eu.map);
  const w = buildWorld(rules, eu.map, eu.scenario);
  const { createGame } = await import("../../engine/game.js");
  const base = buildMapSvg(model, w, createGame(rules, w, { gameSeed: 1 }));
  const overlay = buildOverlaySvg(model);
  assert.doesNotMatch(base, /hover-mark|select-mark/);
  assert.match(overlay, /class="hover-mark"/);
  assert.match(overlay, /class="select-mark"/);
  assert.match(overlay, /<g class="armies"><\/g>/);
  assert.match(overlay, new RegExp(`viewBox="0 0 ${model.proj.width} ${model.proj.height}"`));
});
