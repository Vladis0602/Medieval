// Commanders riding to an army on the map (D-274), and armies walking up from their ships.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { seatPoints } from "../../ui/map/armies.js";
import { crossingClock } from "../../ui/map/crossings.js";
import { seaChart, voyageMarkers } from "../../ui/map/fleets.js";
import { createRiders, riderOf } from "../../ui/map/riders.js";
import { riderTipHtml } from "../../ui/panels/commander.js";
import { modesHtml } from "../../ui/panels/mapModePicker.js";
import { rules } from "../helpers.js";
import { engine, world, map as mapData, setup, ok, later, WM, IH } from "../fixtures/seaWorld.js";

const model = createMapModel(mapData), seats = seatPoints(model);
const newArmy = (id, location) => ({ id, owner: "west", location, units: { men_at_arms: 4 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} });

test("a commander sent for rides along the road to the army and is gone when he takes command", () => {
  let s = setup({});
  const there = world.provinces[WM].neighbors[0].id;
  s.provinces[there].owner = "west";
  s.armies.army_r = newArmy("army_r", there);
  const lord = Object.values(s.characters).find((c) => c.realmId === "west" && c.status === "free" && c.location === WM);
  if (lord.armyId) { s.armies[lord.armyId].commanderId = null; lord.armyId = null; }
  s = ok(s, "west", "AssignCommander", { characterId: lord.id, armyId: "army_r" });
  const riders = createRiders({ rules, world, seats, ways: model.ways });
  const view = (x) => engine.visibleState(x, "p_west");
  const [a] = riders(view(s));
  assert.equal(riderOf(a.id), lord.id);
  assert.equal(a.armyId, "army_r");
  assert.ok(Math.hypot(a.x - seats[WM][0], a.y - seats[WM][1]) < 0.5, "he starts at home");
  const hours = (s.characters[lord.id].travel.arriveAt - s.time) / 3_600_000;
  const half = later(s, Math.floor(hours / 2)), [b] = riders(view(half));
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 1);
  assert.match(riderTipHtml(view(half).characters[lord.id], { world, state: view(half) }), /Riding to/);
  assert.deepEqual(riders(view(later(s, Math.ceil(hours) + 1))), []);
});

test("an army that has landed walks up to the town without its ship", () => {
  const s = setup({}), chart = seaChart(model), clock = crossingClock(rules, world);
  const zone = world.seas.ofProvince[IH][0], H = 3_600_000;
  s.provinces[IH].owner = "west";
  const at = (left) => ({ ...s, time: 0, voyages: { v: { id: "v", owner: "west", army: newArmy("v", WM), from: WM, dest: IH, at: zone, path: [], leg: { from: zone, to: IH, startedAt: left * H - 40 * H, arriveAt: left * H }, retreat: false } } });
  assert.equal(voyageMarkers(chart, at(20), clock)[0].ship, true);
  const [m] = voyageMarkers(chart, at(1), clock);
  assert.deepEqual([m.ship, m.dy, m.sea], [false, 0, true], "still no army on land for the loop");
});

test("buildings and old battlefields can be switched off", () => {
  assert.match(modesHtml("political", [], { battles: false }), /data-mark="battles" aria-pressed="false"/);
});
