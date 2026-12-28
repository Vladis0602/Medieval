// Map modes and realm names (M5.5, D-110).
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyLosses, createEngine, buildWorld, seasonAt } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { lossesOfSelected, mapMode, MODES, outputValue, relationTo } from "../../ui/map/mapModes.js";
import { boxesOf, namePlaces, overlap, placeRealmNames, REALM_NAME_PX, realmNameSpots } from "../../ui/map/realmNames.js";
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
  for (const x of spots) assert.ok(x.places.length > 0 && x.places[0].worth >= x.places.at(-1).worth, "every realm has room, the best place first");
  assert.match(realmNameMarks([{ lines: ["A <b>"], px: 20, x: 5, y: 5, angle: 30 }], 1), /rotate\(30 5\.0 5\.0\).*A &lt;b&gt;/);
});

/** Ground of 60 x 60 cells of 6 map units, with the realm's land where `own` says. */
const ground = (own, sea = () => false) => ({ columns: 60, rows: 60, kinds: Uint8Array.from({ length: 3600 }, (_, i) => { const x = (i % 60) * 6 + 3, y = Math.floor(i / 60) * 6 + 3; return own(x, y) ? 2 : sea(x, y) ? 1 : 0; }) });

test("a realm's name fills its land, stays inside it, and turns where the land is long and narrow (D-255)", () => {
  const broad = namePlaces("Poland", ground((x, y) => x > 60 && x < 240 && y > 90 && y < 190), [60, 90, 240, 190])[0];
  assert.equal(broad.angle, 0);
  assert.ok(broad.size > 40, `large: ${broad.size}`);
  for (const b of boxesOf(broad, broad.size)) assert.ok(b[0] > 50 && b[2] < 250 && b[1] > 80 && b[3] < 200, "inside the borders");
  const tall = namePlaces("England", ground((x, y) => x > 100 && x < 150 && y > 20 && y < 330), [100, 20, 150, 330])[0];
  assert.ok(Math.abs(tall.angle) >= 75, `upright: ${tall.angle}`);
  const sound = (x) => x > 130 && x < 170, split = ground((x, y) => y > 60 && y < 160 && x > 40 && x < 300 && !sound(x), sound);
  assert.ok(boxesOf(namePlaces("Denmark", split, [40, 60, 300, 160])[0], 30).length > 1, "a name may cross a strait");
  assert.deepEqual(namePlaces("Venice", ground(() => false), [0, 0, 100, 100]), []);
  assert.ok(namePlaces("Holy Roman Empire", ground((x, y) => x > 60 && x < 220 && y > 60 && y < 220), [60, 60, 220, 220])[0].lines.length > 1);
});

const place = (x, y, size, angle = 0, name = "Poland") => ({ x, y, angle, lines: [name], size, worth: size });
const spot = (realm, places, capital = null) => ({ realm, name: realm, capital, places });

test("realm names never lie on each other and stay on the map (D-224)", () => {
  const names = placeRealmNames([spot("small", [place(100, 50, 12)]), spot("large", [place(100, 50, 40), place(100, 120, 38)]), spot("edge", [place(2, 200, 20), place(60, 200, 15)])], 1, { width: 300, height: 300 });
  assert.deepEqual(names.map((n) => n.realm), ["large", "edge"], "the largest first; nothing is written over it");
  assert.equal(names[1].x, 60);
  for (const n of names) assert.ok(n.px >= REALM_NAME_PX.min && n.px <= REALM_NAME_PX.max);
  assert.deepEqual(placeRealmNames([spot("a", [place(50, 50, 10)])], 0.5, { width: 100, height: 100 }), [], "too small to read inside its borders: no name");
});

test("the picker marks the mode in use and shows its legend", () => {
  const html = modesHtml("war", mapMode("war", ctx(fresh())).legend);
  assert.match(html, /data-mode="war" aria-pressed="true"/);
  assert.match(html, /At war with you/);
  assert.doesNotMatch(modesHtml("realms", []), /legend/);
});

test("a realm's name keeps clear of the shields in sight, or is left out (D-246)", () => {
  const places = [place(150, 150, 30), place(150, 200, 28)], poland = (shields) => placeRealmNames([spot("a", places)], 1, { width: 300, height: 300 }, { shields })[0];
  assert.equal(poland([]).y, 150);
  assert.equal(poland([[150, 165]]).y, 200, "another place, off the shield");
  assert.equal(poland([[150, 165], [150, 215]]), undefined, "shields everywhere: no name");
});

test("the player's own realm is named before larger ones, and even when it is small", () => {
  const spots = [spot("Hungary", [place(100, 50, 40)]), spot("Croatia", [place(100, 50, 9)])], names = (first) => placeRealmNames(spots, 1, { width: 300, height: 300 }, { first }).map((n) => n.realm);
  assert.deepEqual(names(null), ["Hungary"]);
  assert.deepEqual(names("Croatia"), ["Croatia"]);
});

test("morale mode: red where a province is close to unrest, green where it is loyal, unknown out of sight (D-262)", () => {
  const s = fresh();
  const color = (m) => { s.provinces[WM].morale = m; const { fills, legend } = mapMode("morale", ctx(s)); return [fills[WM], legend.find((l) => l.color === fills[WM])?.text]; };
  assert.equal(color(10)[1], "0 to 25%");
  assert.equal(color(40)[1], "40 to 55%");
  assert.equal(color(95)[1], "70% and more");
  assert.equal(new Set([10, 30, 45, 60, 95].map((m) => color(m)[0])).size, 5);
  assert.equal(color(null)[1], "Unknown until you scout it");
});

test("supply mode with an army selected: what it would lose in each province, as the army bar counts it (D-268)", () => {
  const s = fresh(), mine = Object.values(s.armies).find((a) => a.owner === "west" && a.role === "field"), theirs = Object.values(s.armies).find((a) => a.owner === "east");
  const at = (armies) => ({ ...ctx(s), armies });
  assert.equal(lossesOfSelected(at([])), null);
  assert.equal(lossesOfSelected(at([theirs.id])), null, "only for the player's own");
  assert.equal(mapMode("supply", at([])).armies, undefined);
  mine.units = { levy_spearmen: 60 };
  const losses = lossesOfSelected(at([mine.id])), season = seasonAt(rules.terrain, s.time, world.scenario.startSeason);
  for (const pid of world.provinceIds) assert.ok(Math.abs(losses[pid] - armyLosses(engine.rules, world, s, mine, pid, season).pctPerHour * 24) < 1e-9, pid);
  const { fills, legend, armies } = mapMode("supply", at([mine.id]));
  assert.equal(armies, true);
  assert.equal(legend.find((l) => l.color === fills[mine.location]).text, "Starves: over 15% a day");
  s.armies.army_99 = { ...mine, id: "army_99", units: { levy_spearmen: 10 } };
  assert.ok(lossesOfSelected(at([mine.id, "army_99"]))[mine.location] > losses[mine.location], "a group eats together");
  s.armies.army_99.units = {};
  mine.units = { levy_spearmen: 1 };
  assert.equal(mapMode("supply", at([mine.id])).legend.find((l) => l.color === mapMode("supply", at([mine.id])).fills[mine.location]).text, "Feeds it: no losses");
});
