// Coastal forts and coast roads on screen (D-221, D-222): the Build tab, the words for an army on the shore, a landing's
// forecast, the news, and an army that walks to its ships.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BORDER_FORT_ID, MS_PER_HOUR } from "../../engine/index.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { shorePoint } from "../../ui/map/roads.js";
import { fortMarks } from "../../ui/map/borderForts.js";
import { crossingClock, onTheirWay } from "../../ui/map/crossings.js";
import { armyStatus } from "../../ui/panels/army.js";
import { buildInfo, buildSectionHtml } from "../../ui/panels/build.js";
import { crossingInfo, wayTooltipHtml } from "../../ui/panels/crossing.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { routePreviewInfo } from "../../ui/panels/routePreview.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules } from "../helpers.js";
import { engine, world, map, setup, ok, later, GW, WM, W } from "../fixtures/seaWorld.js";

const F = rules.buildings.borderForts.position, SEA = world.seas.zones[W].name;
const ctx = (s, realm = "west") => ({ world, engine, rules, state: s, view: s, playerId: `p_${realm}` });
function army(s, id, owner, location, units, road = null) {
  s.armies[id] = { id, owner, location, units, commanderId: null, role: "field", move: null, wait: null, road, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
}
function war(level = 2) {
  const s = setup({ wars: [["west", "north"]] });
  s.provinces[GW].borderForts[W] = { level, f: F };
  army(s, "guard", "north", GW, { men_at_arms: 3 }, { a: GW, b: W, f: F });
  army(s, "mine", "west", WM, { men_at_arms: 6 });
  return s;
}

test("the Build tab offers a fort towards each sea, first while an enemy has a coast there", () => {
  const s = war();
  const b = buildInfo(WM, ctx(s)), tile = b.borders.find((t) => t.toward === W);
  assert.deepEqual([tile.name, tile.sea, tile.rank, tile.level], [SEA, true, 0, 0]);
  const html = buildSectionHtml(b, "", { picked: `${BORDER_FORT_ID}:${W}` });
  assert.match(html, new RegExp(`Coastal fort towards the ${SEA}`));
  const built = ok(s, "west", "Build", { provinceId: WM, building: BORDER_FORT_ID, toward: W });
  assert.equal(buildInfo(WM, ctx(built)).queue[0].title, `Watchtower towards ${SEA}`);
  assert.match(buildSectionHtml(buildInfo(GW, ctx(s, "north")), "", { picked: `${BORDER_FORT_ID}:${W}` }), /Blockhouse towards the .*holds up whoever lands here/s);
  assert.match(provincePanelHtml(provinceInfo(GW, { world, rules, view: s, realmId: "north" })), /Blockhouse, manned by/);
});

test("an army on the shore says so, and one sent there gets a preview", () => {
  const s = war();
  assert.equal(armyStatus(s.armies.guard, ctx(s, "north")).text, `In the Blockhouse on the shore towards the ${SEA}`);
  s.provinces[GW].borderForts = {};
  assert.equal(armyStatus(s.armies.guard, ctx(s, "north")).text, `Holding the shore of Greenwood, towards the ${SEA}`);
  const r = routePreviewInfo("mine", { road: { a: WM, b: W, f: 0.46 } }, ctx(s));
  assert.equal(r.blocked, null);
  assert.equal(r.provinceName, `the shore of Westmarch, towards the ${SEA}`);
});

test("a landing where somebody holds the shore: the forecast is of the battle there", () => {
  const s = war(), r = crossingInfo("mine", GW, ctx(s));
  assert.equal(r.held, true);
  assert.equal(r.forecast.kind, "battle");
  assert.match(wayTooltipHtml(r), /They hold the shore/);
  s.armies.guard.road = null;
  assert.doesNotMatch(wayTooltipHtml(crossingInfo("mine", GW, ctx(s))), /They hold the shore/);
});

test("the news tell of a fort on the coast", () => {
  const say = (type, payload, realmId) => noticeFor({ id: "e", type, time: 0, payload }, { world, rules, realmId });
  assert.match(say("BuildingCompleted", { realm: "west", provinceId: WM, building: BORDER_FORT_ID, toward: W, level: 1 }, "west").text, new RegExp(`the ${SEA}`));
  const landed = { realm: "west", armyId: "mine", provinceId: GW, owner: "north", shore: true, hostile: true, road: { a: GW, b: W, f: F } };
  assert.match(say("ArmyLanded", landed, "west").text, /the enemy meets it/);
  assert.match(say("ArmyLanded", landed, "north").text, /in front of those who hold the coast/);
  assert.equal(say("ArmyArrived", { realm: "west", armyId: "mine", provinceId: WM, final: true, road: { a: WM, b: W, f: F } }, "west").text, `Holding the shore of Westmarch, towards the ${SEA}.`);
});

test("the fort is drawn on the coast road; an army that boards is on its way to its ships", () => {
  let s = war();
  const model = createMapModel({ ...map, seas: { ...map.seas, shores: { ...map.seas.shores, [`${GW}|${W}`]: { at: [9.5, 52.5], km: 60 } } } });
  const [m] = fortMarks(s, model.ways), seat = model.ways.at(GW, W, 0), shore = model.ways.at(GW, W, 0.5);
  assert.ok(Math.abs(Math.hypot(m.x - seat[0], m.y - seat[1]) / Math.hypot(shore[0] - seat[0], shore[1] - seat[1]) - F / 0.5) < 1e-6);
  assert.equal(shorePoint(s, GW, W).f, F, "the port icon leads into the fort");
  assert.ok(shorePoint(s, WM, W).f >= F && shorePoint(s, WM, W).f < 0.5, "without one, to the shore");
  const clock = crossingClock(rules, world);
  s = ok(s, "west", "Embark", { armyId: "mine", provinceId: GW });
  assert.deepEqual(onTheirWay(clock, s), [{ id: "mine", port: WM, zone: W, share: 0 }]);
  s = later(s, (s.embarks.mine.boardedAt - s.time) / 2 / MS_PER_HOUR);
  assert.ok(Math.abs(onTheirWay(clock, s)[0].share - 0.5) < 0.01);
  s = later(s, 24);
  const v = s.voyages.mine;
  if (v?.leg?.to === GW) assert.equal(clock.ashoreMs(s, v), 0, "the shore is held");
});
