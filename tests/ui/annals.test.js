// The match on the map (D-256): named armies and their honours, battlefields, towns that grow, the look of the seasons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { annals, armyName, honoursOf } from "../../ui/annals.js";
import { battlefieldMarks, placeBattlefields } from "../../ui/map/battlefields.js";
import { seasonLook } from "../../ui/map/seasonLook.js";
import { townMarksSvg, townOf } from "../../ui/map/towns.js";
import { battlefieldTipHtml } from "../../ui/panels/battleReport.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const WM = "prov_westmarch", GW = "prov_greenwood";
const field = (id) => ({ [id]: { id, owner: "west", role: "field" } });
const log = (...list) => list.map(([type, payload], i) => ({ id: `evt_${i + 1}`, type, time: i * 1000, payload }));
const view = (armies, ...events) => ({ viewer: "west", armies: Object.assign({}, ...armies.map(field)), events: log(...events) });
const fight = (attackers, defenders, winner, size = 4, more = {}) => ["BattleResolved", {
  provinceId: GW, attacker: { realm: "west", armies: attackers }, defender: { realm: "east", armies: defenders }, winner,
  winnerRealm: winner === "a" ? "west" : winner === "b" ? "east" : null, start: { a: { levy_spearmen: size }, b: { levy_spearmen: size } }, end: { a: {}, b: {} }, ...more,
}];
const name = (id, state) => armyName({ id }, { world, state });

test("armies are called after the town they were raised in, numbered from the second", () => {
  const s = view(["army_1", "army_5", "army_6", "army_7"],
    ["ArmyMoveOrdered", { realm: "west", armyId: "army_1" }],
    ["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_5" }],
    ["LeviesMustered", { realm: "west", provinceId: WM, armyId: "army_6" }],
    ["ArmySplit", { realm: "west", provinceId: "prov_fenmoor", armyId: "army_5", newArmyId: "army_7" }]);
  assert.deepEqual(["army_1", "army_5", "army_6", "army_7"].map((id) => name(id, s)), ["Army of Westford", "Army of Oakhall", "2nd Army of Westford", "2nd Army of Oakhall"]);
  assert.equal(name("army_2", s), "Army 2", "of others only a number is known");
  assert.equal(armyName({ id: "army_12" }), "Army 12");
});

test("an army keeps its name; the number of one that is gone is given again", () => {
  const first = [["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_5" }], ["ArmyMoveOrdered", { realm: "west", armyId: "army_5" }],
    ["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_6" }], ["UnitRecruited", { realm: "west", provinceId: WM, armyId: "army_5" }]];
  assert.equal(name("army_5", view(["army_5", "army_6"], ...first)), "Army of Oakhall");
  const later = view(["army_5", "army_8"], ...first, ["ArmyDestroyed", { realm: "west", armyId: "army_6" }], ["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_8" }]);
  assert.equal(name("army_8", later), "2nd Army of Oakhall");
  assert.equal(name("army_6", later), "2nd Army of Oakhall", "old news still finds its name");
});

test("an army is proud of the big battles it won, and so is one it joins", () => {
  const s = view(["army_1", "army_5"],
    ["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_5" }],
    fight(["army_5"], ["army_2"], "a"), fight(["army_5"], ["army_2"], "b"), fight(["army_5"], ["army_2"], "a", 2), fight(["army_5"], ["army_2"], "b", 4, { timedOut: true, winner: "a" }),
    ["ArmiesMerged", { realm: "west", armyId: "army_5", intoArmyId: "army_1" }]);
  assert.deepEqual(honoursOf("army_5", { world, state: s }).map((b) => b.id), ["evt_2"]);
  assert.deepEqual(honoursOf("army_1", { world, state: s }).map((b) => b.name), ["Battle of Greenwood"]);
  assert.deepEqual(annals({ world, state: s }).battles.map((b) => b.won), [true, false, false]);
});

test("one mark for each place, for its latest battle; the tooltip tells of all", () => {
  const road = { a: GW, b: WM, f: 0.5 };
  const s = view([], fight(["army_1"], ["army_2"], "a"), fight(["army_1"], ["army_2"], "b", 4, { assault: true }), fight(["army_1"], ["army_2"], null, 4, { road }));
  const { battles } = annals({ world, state: s });
  const marks = battlefieldMarks(battles, { [GW]: [10, 20] }, /** @type {any} */ ({ at: () => [5, 5] }));
  assert.deepEqual(marks.map((m) => m.id), ["evt_2", "evt_3"]);
  const tip = battlefieldTipHtml("evt_1", { world, state: s });
  assert.match(tip, /Storming of Greenwood.*lost.*Battle of Greenwood.*won/s);
  assert.equal(battlefieldTipHtml("evt_9", { world, state: s }), "");
  assert.deepEqual(annals({ world, state: { ...s, viewer: "north" } }).battles, [], "only the player's own battles");
});

test("a town grows with its buildings and gets the walls of its fort", () => {
  assert.deepEqual(townOf({ fortLevel: 0, buildings: {} }), { size: 0, walls: 0, church: false });
  assert.deepEqual(townOf({ fortLevel: 2, buildings: null }), { size: 1, walls: 2, church: false }, "buildings out of sight aren't told");
  assert.deepEqual(townOf({ fortLevel: 3, buildings: { church: 2, market_town: 3, road: 2 } }), { size: 3, walls: 3, church: true });
  const towns = [{ x: 5, y: 5, town: townOf({ fortLevel: 1, buildings: {} }) }, { x: 500, y: 5, town: townOf({}) }];
  assert.equal((townMarksSvg(towns, 2, [0, 0, 100, 100]).match(/translate\(/g) ?? []).length, 1, "only those in view");
});

test("snow in the north and on the heights, sheaves in autumn, nothing in summer", () => {
  const look = (season, terrain, climate) => seasonLook(season, { terrain, climate });
  assert.ok(look("winter", "plains", "northern").snow > look("winter", "plains", "continental").snow);
  assert.equal(look("winter", "plains", "mediterranean"), null);
  assert.ok(look("winter", "mountains", "mediterranean").snow > 0);
  assert.deepEqual(look("autumn", "plains", "continental"), { snow: 0, marks: "harvest" });
  for (const t of ["plains", "forest", "mountains"]) assert.equal(look("summer", t, "northern"), null);
});

test("a battle's mark gives way to names, towns and other marks", () => {
  const spots = [[-22, 3], [22, 3], [0, 40]], mark = (id, x) => ({ id, x, y: 50, dx: -22, dy: 3, spots });
  const at = (boxes, marks = [mark("a", 50)]) => placeBattlefields(marks, boxes, 2).map((m) => [m.dx, m.dy]);
  assert.deepEqual(at([]), [[-22, 3]], "free: the usual spot");
  assert.deepEqual(at([[60, 90, 90, 115]]), [[22, 3]], "a name lies on it");
  assert.deepEqual(at([], [mark("a", 50), mark("b", 50)]), [[-22, 3], [22, 3]]);
  assert.deepEqual(at([[0, 0, 200, 200], [60, 90, 90, 115], [110, 90, 140, 115]]), [[0, 40]], "no free spot: the least covered");
});

test("an army raised in a province without a town is called after the province", () => {
  const bare = { ...world, provinces: { ...world.provinces, [GW]: { ...world.provinces[GW], seat: "—" } } };
  const s = view([], ["UnitRecruited", { realm: "west", provinceId: GW, armyId: "army_9", unit: "men_at_arms" }]);
  assert.match(armyName({ id: "army_9" }, { world: bare, state: s }), /Army of Greenwood$/);
});
