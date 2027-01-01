// Border forts on screen (D-208): the Build tab's borders, the realm's Build page, the marks on the map,
// what an army is told when one is on its way, and the notices.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, fortBorders, hours, visibleState, BORDER_FORT_ID } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { buildInfo, buildSectionHtml } from "../../ui/panels/build.js";
import { newWorks, worksInfo, worksHtml } from "../../ui/panels/works.js";
import { armyInfo } from "../../ui/panels/army.js";
import { routePreviewInfo } from "../../ui/panels/routePreview.js";
import { battleInfo } from "../../ui/panels/battle.js";
import { buildingTipHtml } from "../../ui/panels/tips.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { buildPayload } from "../../ui/parts/borderForts.js";
import { FORT_MARK, fortMarks, fortMarksSvg, fortNear, placeForts } from "../../ui/map/borderForts.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const [HOME, FAR] = ["prov_greenwood", "prov_ironhold"];
const F = rules.buildings.borderForts.position;
const POINT = { a: HOME, b: FAR, f: F };

function setup({ level = 2, crew = "west" } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
  const blank = Object.values(s.armies)[0];
  const army = (id, owner, location, units, road = null) => ({ ...structuredClone(blank), id, owner, location, units, road, commanderId: null, role: "field", move: null });
  s.armies = { foe: army("foe", "east", FAR, { men_at_arms: 4 }), mine: army("mine", "west", HOME, { men_at_arms: 3 }) };
  if (crew) s.armies.guard = army("guard", crew, HOME, { men_at_arms: 3 }, { ...POINT });
  for (const c of Object.values(s.characters)) c.armyId = null;
  if (level) s.provinces[HOME].borderForts[FAR] = { level, f: F };
  Object.assign(s.realms.west.resources, { gold: 5000, timber: 5000, iron: 5000 });
  return s;
}
const ctx = (s, playerId = "p_west") => ({ world, engine, rules, state: s, view: s, playerId });

test("the Build tab has a tile for every border by land, enemies first, with its next level", () => {
  const b = buildInfo(HOME, ctx(setup()));
  assert.deepEqual(b.borders.map((t) => t.toward).sort(), fortBorders(world.provinces[HOME], rules.buildings).sort());
  assert.equal(b.borders[0].toward, FAR);
  assert.deepEqual([b.borders[0].fort, b.borders[0].crew, b.borders[0].next.name], ["Blockhouse", [world.realms.west.name], "Border Keep"]);
  assert.ok(!b.fresh.some((o) => o.building === BORDER_FORT_ID), "not among the buildings that need a slot");
  const html = buildSectionHtml(b, "", { picked: `${BORDER_FORT_ID}:${FAR}` });
  assert.match(html, new RegExp(`data-build="${BORDER_FORT_ID}:${FAR}"`));
  assert.match(html, /Blockhouse towards .*Manned by/s);
  assert.match(buildSectionHtml(buildInfo(HOME, ctx(setup({ crew: null }))), "", { picked: `${BORDER_FORT_ID}:${FAR}` }), /Empty: it looks out, but holds nobody up/);
  assert.deepEqual(buildPayload(HOME, `${BORDER_FORT_ID}:${FAR}`), { provinceId: HOME, building: BORDER_FORT_ID, toward: FAR });
  assert.deepEqual(buildPayload(HOME, "farmland"), { provinceId: HOME, building: "farmland" });
});

test("a fort being built is named with the border it faces", () => {
  const r = engine.applyOrder(setup({ level: 0, crew: null }), order("p_west", "Build", buildPayload(HOME, `${BORDER_FORT_ID}:${FAR}`)), 0);
  assert.equal(r.ok, true, r.reason);
  assert.equal(buildInfo(HOME, ctx(r.state)).queue[0].title, `Watchtower towards ${world.provinces[FAR].name}`);
});

test("the realm's Build page lists them for borders with others", () => {
  const w = worksInfo(ctx(setup()), { ...newWorks(), pick: BORDER_FORT_ID });
  assert.ok(w.picked.rows.length && w.picked.rows.every((r) => world.realms.west.id !== r.toward && files.scenario.provinces[r.toward].owner !== "west"));
  assert.match(worksHtml(w, { works: { ...newWorks(), pick: BORDER_FORT_ID } }), new RegExp(`data-works="build:${HOME}:${BORDER_FORT_ID}:${FAR}"`));
});

test("marks on the map, and aiming at one", () => {
  const ways = { at: (a, b, f) => [f * 100, 10] };
  const marks = fortMarks(setup(), ways);
  assert.deepEqual(marks.map((m) => [m.id, m.level, m.point]), [[`${HOME}|${FAR}`, 2, POINT]]);
  assert.equal((fortMarksSvg(marks, 2).match(/class="border-fort"/g) ?? []).length, 1);
  assert.equal(fortNear(marks, (x, y) => [x, y], 50, 12, 13), marks[0]);
  assert.equal(fortNear(marks, (x, y) => [x, y], 80, 12, 13), null);
});

test("the march card: man your own fort; a hostile manned one bars the way", () => {
  const s = setup({ crew: null });
  const mine = armyInfo("mine", FAR, ctx(s), {});
  assert.equal(mine.holdRoad.fort, `Blockhouse on the road to ${world.provinces[FAR].name}`);
  assert.deepEqual(mine.holdRoad.road, POINT);
  assert.equal(routePreviewInfo("foe", HOME, ctx(s, "p_east")).barred, null, "empty: nothing in the way");
  const p = routePreviewInfo("foe", HOME, ctx(setup(), "p_east"));
  assert.match(p.warnings[0], /Blockhouse on the road from .* is manned and bars the way/);
  assert.match(p.forecast.note, /to prepare the storm of the Blockhouse/);
  assert.equal(armyInfo("guard", null, ctx(setup()), {}).status, `In the Blockhouse on the road to ${world.provinces[FAR].name}`);
});

test("the battle for it: when the first round is, and the notices of both sides", () => {
  let s = engine.applyOrder(setup(), order("p_east", "Move", { armyId: "foe", provinceId: HOME }), 0).state;
  while (!Object.keys(s.battles).length) s = engine.advanceTo(s, s.time + hours(1));
  const [battle] = Object.values(s.battles);
  const info = battleInfo(HOME, { world, rules, view: visibleState(rules, world, s, "p_west") });
  assert.equal(info.fort.name, "Blockhouse");
  assert.equal(info.nextRoundAt, battle.fort.stormAt + rules.time.combatRoundMs);
  const notice = (type, realmId) => noticeFor(s.events.findLast((e) => e.type === type), { world, rules, realmId });
  assert.match(notice("BattleStarted", "west").text, /time to send help/);
  assert.match(notice("BattleStarted", "east").title, /storming the border fort/);
  while (Object.keys(s.battles).length) s = engine.advanceTo(s, s.time + hours(1));
  assert.match(`${notice("BattleResolved", "west").title}${notice("BattleResolved", "east").title}`, /fort/i);
});

test("the tooltip tells what each level does", () => {
  assert.match(buildingTipHtml(rules, BORDER_FORT_ID, 1), /<b>1 Watchtower<\/b>.*defence \+25%, holds attackers up 6 h.*Looks out 120 km over the border or the sea, also empty/s);
});

test("two forts facing each other, and a fort and a port icon, don't touch (D-340)", () => {
  const ways = { at: (a, b, f) => [(a === HOME ? f : 1 - f) * 100, 50] }, [m] = fortMarks(setup(), ways);
  const other = { ...m, id: "other", point: { a: FAR, b: HOME, f: F }, x: 100 - m.x };
  const own = (pid) => (x) => (pid === HOME ? x < 50 : x > 50);
  for (const ppu of [1, 1.5, 2, 4]) {
    const [a, b] = placeForts([m, other], ways, own, ppu);
    assert.ok((b.x - a.x) * ppu >= 20 - 1e-9 || Math.abs(b.y - a.y) * ppu >= 20 - 1e-9, `${ppu}: ${a.x},${a.y} and ${b.x},${b.y}`);
    const port = { x: 50, y: 50 }, [c] = placeForts([m], ways, () => () => true, ppu, [port]);
    assert.ok(Math.hypot(c.x - port.x, c.y - port.y) * ppu >= 19, `${ppu}: clear of the port`);
  }
});

test("the drawing stands on its own province's land, as near to the border as it fits (D-265)", () => {
  const ways = { at: (a, b, f) => [f * 100, 10] }, [m] = fortMarks(setup(), ways), border = 50;
  const own = () => (x) => x < border;
  for (const ppu of [1, 2, 4, 8]) {
    const [p] = placeForts([m], ways, own, ppu), edge = p.x + FORT_MARK.size / 2 / ppu;
    if (p.x * ppu > 40) assert.ok(edge <= border && (p.x === m.x || edge > border - 1.1), `${ppu}: ${edge}`);
    assert.deepEqual(p.point, m.point, "an army still goes to the fort itself");
  }
  const [none] = placeForts([m], ways, () => () => false, 2);
  assert.equal(none.x, m.x, "nowhere fits: at the fort");
  const drawings = new Set([1, 2, 3].map((level) => fortMarksSvg([{ ...m, level }], 2)));
  assert.equal(drawings.size, 3);
});
