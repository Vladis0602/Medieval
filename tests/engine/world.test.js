// buildWorld: the engine's own checks on a map + scenario (the deep design checks are in
// tools/validate_map.py). Uses the 5-province test map, never the Europe map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);

/** Fresh copies of the fixture files, changed by `edit`, then built. */
function build(edit = () => {}) {
  const map = structuredClone(files.map);
  const scenario = structuredClone(files.scenario);
  edit(map, scenario);
  return buildWorld(rules, map, scenario);
}

const prov = (map, id) => map.provinces.find((p) => p.id === id);

test("the test map builds into a frozen world", () => {
  const w = build();
  assert.equal(w.mapId, "tiny");
  assert.equal(w.scenarioId, "duel");
  assert.deepEqual(w.provinceIds, ["prov_westmarch", "prov_greenwood", "prov_fenmoor", "prov_ironhold", "prov_highcrag"]);
  assert.deepEqual(w.realmIds, ["west", "east", "minor_fenmoor"]);
  assert.equal(w.realms.minor_fenmoor.minor, true);
  assert.equal(w.realms.minor_fenmoor.name, "Fenmoor");
  assert.equal(w.realms.west.minor, false);
  assert.equal(w.provinces.prov_greenwood.neighbors.find((n) => n.id === "prov_ironhold").link, "pass");
  assert.equal(w.provinces.prov_westmarch.polygon, undefined, "the engine keeps no polygons");
  assert.ok(Object.isFrozen(w) && Object.isFrozen(w.provinces.prov_fenmoor.neighbors[0]) && Object.isFrozen(w.scenario));
});

test("a scenario can name an independent owner; otherwise its provinces' names are joined (D-215)", () => {
  const two = (s) => { s.provinces.prov_highcrag.owner = "minor_fenmoor"; s.realms[1].moraleOverrides = {}; };
  const joined = build((m, s) => { two(s); }).realms.minor_fenmoor.name;
  assert.equal(joined, "Fenmoor & Highcrag");
  assert.equal(build((m, s) => { two(s); s.minors = { ...s.minors, names: { notes: "text", minor_fenmoor: "Free Marshes" } }; }).realms.minor_fenmoor.name, "Free Marshes");
});

test("the world does not share objects with the loaded files", () => {
  const map = structuredClone(files.map);
  const w = buildWorld(rules, map, structuredClone(files.scenario));
  map.provinces[0].name = "Changed";
  assert.equal(w.provinces.prov_westmarch.name, "Westmarch");
});

/** [description, edit, expected message fragment] */
const BROKEN = [
  ["unknown terrain", (m) => { prov(m, "prov_fenmoor").terrain = "swamp"; }, "unknown terrain swamp"],
  ["unknown resource", (m) => { prov(m, "prov_fenmoor").resource = "salt"; }, "unknown resource salt"],
  ["unknown feature", (m) => { prov(m, "prov_fenmoor").features.push("volcano"); }, "unknown feature volcano"],
  ["duplicate province", (m) => { m.provinces.push(structuredClone(m.provinces[0])); }, "duplicate province id prov_westmarch"],
  ["bad province id", (m) => { m.provinces[0].id = "../etc"; }, "bad id"],
  ["unknown neighbor", (m) => { prov(m, "prov_fenmoor").neighbors.push({ id: "prov_nowhere", link: "land", km: 10 }); }, "unknown neighbor prov_nowhere"],
  ["one-way link", (m) => { const p = prov(m, "prov_highcrag"); p.neighbors = p.neighbors.filter((n) => n.id !== "prov_ironhold"); }, "prov_ironhold -> prov_highcrag: link not mirrored"],
  ["link kinds differ", (m) => { prov(m, "prov_ironhold").neighbors.find((n) => n.id === "prov_highcrag").link = "pass"; }, "link kind or km differ"],
  ["unknown link kind", (m) => { for (const p of m.provinces) for (const n of p.neighbors) if (n.link === "strait") n.link = "bridge"; }, "unknown link kind bridge"],
  ["scenario for another map", (m, s) => { s.mapId = "elsewhere"; }, "mapId elsewhere is not the map's id tiny"],
  ["province without owner", (m, s) => { delete s.provinces.prov_greenwood; }, "no owner for prov_greenwood"],
  ["province not on the map", (m, s) => { s.provinces.prov_atlantis = { owner: "west", fortLevel: 0 }; }, "prov_atlantis: not on the map"],
  ["unknown owner", (m, s) => { s.provinces.prov_greenwood.owner = "north"; }, "unknown owner north"],
  ["fort level too high", (m, s) => { s.provinces.prov_greenwood.fortLevel = 9; }, "fortLevel must be 0–4"],
  ["two capitals", (m, s) => { s.provinces.prov_greenwood.capital = true; }, "realm west: needs exactly 1 capital, has 2"],
  ["no capital", (m, s) => { delete s.provinces.prov_ironhold.capital; }, "realm east: needs exactly 1 capital, has 0"],
  ["capital of a minor", (m, s) => { s.provinces.prov_fenmoor.capital = true; }, "a minor cannot have a capital"],
  ["realm id with the minor prefix", (m, s) => {
    s.realms[1].id = "minor_east";
    for (const p of Object.values(s.provinces)) if (p.owner === "east") p.owner = "minor_east";
    s.startingWars = [];
    s.realms[1].moraleOverrides = {};
  }, "must not start with minor_"],
  ["duplicate realm", (m, s) => { s.realms.push(structuredClone(s.realms[0])); }, "duplicate realm id west"],
  ["unknown unit in a start army", (m, s) => { s.realms[0].startArmyExtra.push({ unit: "dragons", count: 1 }); }, "unknown unit dragons"],
  ["unknown unit in a realm's own start army", (m, s) => { s.realms[1].startArmy = [{ unit: "dragons", count: 1 }]; }, "unknown unit dragons"],
  ["non-positive unit count", (m, s) => { s.defaults.startArmy[0].count = 0; }, "needs a positive count"],
  ["unknown unit in a garrison", (m, s) => { s.minors.garrisons.default = [{ unit: "dragons", count: 1 }]; }, "unknown unit dragons"],
  ["garrison on a realm's province", (m, s) => { s.minors.garrisons.prov_greenwood = [{ unit: "levy_spearmen", count: 1 }]; }, "prov_greenwood is not a minor's province"],
  ["a name for an unknown minor", (m, s) => { s.minors.names = { minor_nowhere: "Nowhere" }; }, "minor_nowhere is not a minor of this scenario"],
  ["a name for a realm", (m, s) => { s.minors.names = { west: "West" }; }, "west is not a minor of this scenario"],
  ["an empty name for a minor", (m, s) => { s.minors.names = { minor_fenmoor: "" }; }, "minor_fenmoor needs a name"],
  ["war with an unknown realm", (m, s) => { s.startingWars.push({ a: "west", b: "north" }); }, "bad pair west / north"],
  ["war with itself", (m, s) => { s.startingWars = [{ a: "west", b: "west" }]; }, "bad pair west / west"],
  ["war listed twice", (m, s) => { s.startingWars.push({ a: "east", b: "west" }); }, "listed twice"],
  ["morale override on a foreign province", (m, s) => { s.realms[1].moraleOverrides.prov_greenwood = 40; }, "morale override on prov_greenwood"],
  ["morale out of range", (m, s) => { s.realms[1].startMorale = 140; }, "morale must be 0–100"],
  ["unknown resource in a treasury", (m, s) => { s.realms[0].startResources.salt = 5; }, "unknown resource salt"],
  ["unknown start building", (m, s) => { s.defaults.startBuildings.capital.wizard_tower = 1; }, "unknown building wizard_tower"],
  ["start building above max level", (m, s) => { s.defaults.startBuildings.capital.market_town = 99; }, "market_town level 99 out of range"],
  ["unknown start building of one realm", (m, s) => { s.realms[1].startBuildings = { capital: { wizard_tower: 1 } }; }, "scenario realm east startBuildings: unknown building wizard_tower"],
  ["a realm's start building above max level", (m, s) => { s.realms[1].startBuildings = { capital: { market_town: 99 } }; }, "scenario realm east startBuildings: market_town level 99 out of range"],
  ["commander without a name", (m, s) => { delete s.realms[1].commanders[0].name; }, "commander 1: needs a name"],
  ["starting allies at war", (m, s) => { s.diplomacy.startingAlliances = [{ members: ["west", "east"] }]; }, "west and east start at war"],
  ["starting alliance too big", (m, s) => { s.diplomacy.startingAlliances = [{ members: ["west", "east", "north"] }]; }, "needs 2 to 2 members"],
  ["starting alliance of one", (m, s) => { s.diplomacy.startingAlliances = [{ members: ["west"] }]; }, "needs 2 to 2 members"],
  ["starting alliance with a minor", (m, s) => { s.diplomacy.startingAlliances = [{ members: ["west", "minor_fenmoor"] }]; }, "unknown realm minor_fenmoor"],
  ["a realm in two starting alliances", (m, s) => { s.startingWars = []; s.diplomacy.startingAlliances = [{ members: ["west", "east"] }, { members: ["east", "west"] }]; }, "west is already in an alliance"],
  ["affinity with an unknown realm", (m, s) => { s.diplomacy.affinities = [{ a: "west", b: "north", value: 1 }]; }, "bad entry west / north"],
  ["alliance limit below 2", (m, s) => { s.diplomacy.maxAllianceSize = 1; }, "maxAllianceSize must be a whole number"],
];

for (const [what, edit, fragment] of BROKEN) {
  test(`buildWorld rejects: ${what}`, () => {
    assert.throws(() => build(edit), (e) => e.message.includes(fragment) || assert.fail(`message was:\n${e.message}`));
  });
}

test("buildWorld lists every problem at once", () => {
  assert.throws(
    () => build((m, s) => { prov(m, "prov_fenmoor").terrain = "swamp"; s.provinces.prov_greenwood.owner = "north"; }),
    /2 problem\(s\)[\s\S]*swamp[\s\S]*north/,
  );
});

test("provinces keep their seat and get a climate zone; an unknown explicit climate is refused", () => {
  const w = build();
  const p = w.provinces.prov_westmarch;
  assert.equal(typeof p.seat, "string");
  assert.ok(rules.terrain.climate.zones.some((z) => z.id === p.climate));
  const south = rules.terrain.climate.zones.find((z) => "maxLat" in z).id;
  assert.equal(build((map) => { prov(map, "prov_westmarch").climate = south; }).provinces.prov_westmarch.climate, south);
  assert.throws(() => build((map) => { prov(map, "prov_westmarch").climate = "tropical"; }), /unknown climate tropical/);
});
