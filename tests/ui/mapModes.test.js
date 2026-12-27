// Map modes and realm names (M5.5, D-110).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { mapMode, MODES, outputValue, relationTo } from "../../ui/map/mapModes.js";
import { clearOfCapital, layoutRealmName, overlap, placeRealmNames, REALM_NAME_PX, realmNameSpots } from "../../ui/map/realmNames.js";
import { createMapModel, provinceFill, realmNameMarks } from "../../ui/map/mapSvg.js";
import { shortRealmName } from "../../ui/format.js";
import { modesHtml } from "../../ui/panels/mapModePicker.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", FM = "prov_fenmoor";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, rules: engine.rules, state, realmId: "west" });

test("every mode colours every province, with a legend that names each colour used", () => {
  for (const { id } of MODES) {
    const { fills, legend } = mapMode(id, ctx(fresh()));
    assert.equal(Object.keys(fills).length, world.provinceIds.length, id);
    for (const c of Object.values(fills)) assert.match(c, /^#[0-9a-f]{6}$/);
    if (id === "realms") { assert.equal(fills[WM], provinceFill(world, "west")); assert.equal(legend.length, 0); continue; }
    for (const c of Object.values(fills)) assert.ok(legend.some((l) => l.color === c), `${id} explains ${c}`);
  }
});

test("war mode: own, at war, at peace, independent", () => {
  const s = fresh();
  assert.deepEqual(["west", "east", s.provinces[FM].owner].map((o) => relationTo(o, ctx(s))), ["own", "war", "neutral"]);
  s.relations = {};
  assert.equal(relationTo("east", ctx(s)), "peace");
});

test("income mode uses the engine's production: lower morale, lower value", () => {
  const s = fresh();
  const before = outputValue(WM, ctx(s));
  assert.ok(before > 0);
  s.provinces[WM].morale = 10;
  assert.ok(outputValue(WM, ctx(s)) < before);
});

test("realm names: short, over the largest piece of land, only as big as fits", () => {
  assert.deepEqual(["Kingdom of France", "Welf Germany (Otto IV)", "Holy Roman Empire (Hohenstaufen)", "Byzantine Empire", "Grand Principality of Vladimir"].map(shortRealmName),
    ["France", "Welf Germany", "Holy Roman Empire", "Byzantine Empire", "Vladimir"]);
  const s = fresh();
  const spots = realmNameSpots(createMapModel(files.map), world, (id) => s.provinces[id].owner);
  assert.deepEqual(spots.map((x) => x.realm).sort(), ["east", "west"], "independents get no name");
  assert.ok(layoutRealmName("France", 300, 0.6).px <= REALM_NAME_PX.max);
  assert.equal(layoutRealmName("Holy Roman Empire", 40, 0.5).visible, false);
  assert.equal(layoutRealmName("Holy Roman Empire", 260, 0.5).lines.length, 2);
  assert.match(realmNameMarks(placeRealmNames([{ realm: "x", name: "A <b>", x: 5, y: 5, width: 500 }], 1), 1), /A &lt;b&gt;/);
});

test("realm names never lie on each other and stay on the map (D-224)", () => {
  const at = (realm, x, width, capital = null) => ({ realm, name: realm, x, y: 50, width, capital });
  const names = placeRealmNames([at("Venice", 110, 5), at("Hungary", 100, 200, [100, 50]), at("Portugal", 1, 30)], 1, { width: 300, height: 300 });
  assert.deepEqual(names.map((n) => n.realm), ["Hungary", "Portugal", "Venice"], "the largest land first, small ones too");
  for (const a of names) {
    assert.ok(a.px >= REALM_NAME_PX.min && a.box[0] >= 0);
    for (const b of names) if (a !== b) assert.ok(!overlap(a.box, b.box), `${a.realm} and ${b.realm}`);
  }
  assert.ok(names[0].box[1] > 50, "Hungary's name is under the shield on its own capital");
  assert.deepEqual(placeRealmNames([at("Aragon", 5, 5)], 1, { width: 10, height: 10 }), [], "no room at all: no name");
});

test("a realm's name moves off the marker at its capital", () => {
  assert.equal(clearOfCapital({ x: 0, y: 0, capital: [300, 0] }, ["France"], 20, 1), 0, "far enough");
  assert.ok(clearOfCapital({ x: 0, y: 0, capital: [10, 0] }, ["France"], 20, 1) > 15);
  assert.equal(clearOfCapital({ x: 0, y: 7, capital: null }, ["France"], 20, 1), 7);
});

test("the picker marks the mode in use and shows its legend", () => {
  const html = modesHtml("war", mapMode("war", ctx(fresh())).legend);
  assert.match(html, /data-mode="war" aria-pressed="true"/);
  assert.match(html, /At war with you/);
  assert.doesNotMatch(modesHtml("realms", []), /legend/);
});

test("a realm's name keeps clear of the shields in sight, or is left out (D-246)", () => {
  const land = { realm: "a", name: "Poland", x: 150, y: 150, width: 100, capital: [150, 60] };
  const poland = (shields) => placeRealmNames([land], 1, { width: 300, height: 300 }, { shields })[0];
  assert.equal(poland([]).y, 150);
  assert.ok(!overlap(poland([[150, 160]]).box, [137, 129, 163, 160]), "beside, over or under the shield");
  const crowd = [];
  for (let x = 30; x < 280; x += 24) for (let y = 20; y < 300; y += 30) crowd.push([x, y]);
  assert.equal(poland(crowd), undefined, "shields everywhere: no name");
});

test("the player's own realm is named before larger ones", () => {
  const at = (realm, width) => ({ realm, name: realm, x: 40, y: 20, width, capital: null });
  const names = (first) => placeRealmNames([at("Hungary", 90), at("Croatia", 60)], 1, { width: 80, height: 40 }, { first }).map((n) => n.realm);
  assert.equal(names(null)[0], "Hungary");
  assert.equal(names("Croatia")[0], "Croatia");
});
