// The overview and the small map of a PC screen, and the fog on the map (D-211, D-212). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { homeHtml, homeInfo, HOME_NAV, someNames } from "../../ui/pc/homePanel.js";
import { minimapInfo, minimapSvg } from "../../ui/pc/minimap.js";
import { nextSeason } from "../../ui/panels/season.js";
import { coastOf } from "../../engine/index.js";
import { fogKey, ringOf, shorePoints } from "../../ui/map/fogLayer.js";
import { createMapModel, provinceFill } from "../../ui/map/mapSvg.js";
import { rules, ally } from "../helpers.js";

const files = await loadMapFiles("europe", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 1, years: 1, players: [{ id: "player_1", realmId: "poland" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const model = createMapModel(files.map, world);
const none = { alerts: [], open: true };

test("the race: the leaders, and the player's side always among them, own realm first", () => {
  const s = fresh();
  const h = homeInfo(ctx(s));
  assert.equal(h.race.length, 4);
  assert.equal(h.race.filter((r) => r.mine).length, 1);
  assert.deepEqual([h.day, h.days], [1, 28]);
  ally(s, "france", "poland");
  s.time = days(10); // an alliance counts once it has lasted
  const mine = homeInfo(ctx(s)).race.find((r) => r.mine);
  assert.equal(mine.name, "Poland, France");
  assert.equal(mine.goal, 96, "an alliance needs more than a realm alone");
});

test("the overview: every page, the season and what needs the player, all escaped, no news (D-288); folded, only the pages", () => {
  const alerts = [{ id: "idle", title: "Idle armies", glyph: "idle", cases: [{ name: "Army <1>" }, { name: "Army 2" }] }];
  const html = homeHtml(homeInfo(ctx(fresh())), { alerts, open: true, goals: "<p>Goals here</p>" });
  for (const n of HOME_NAV) assert.ok(html.includes(`data-home="${n.id}"`), n.id);
  assert.match(html, /data-alert="idle"[\s\S]*Army &lt;1&gt;, Army 2[\s\S]*<span class="out-count">2</);
  assert.match(html, /Spring now\.[\s\S]*Goals here/);
  assert.doesNotMatch(html, /Latest news|data-news/);
  const folded = homeHtml(homeInfo(ctx(fresh())), { alerts, open: false });
  assert.ok(folded.includes('data-home="court"') && !folded.includes("data-alert"));
  assert.match(homeHtml(homeInfo(ctx(fresh())), none), /Nothing right now/);
});

test("when the next season begins", () => {
  const s = fresh();
  assert.equal(nextSeason(rules, world, s), "Spring now. Summer begins in 7 days.");
  s.time = days(6.5);
  assert.equal(nextSeason(rules, world, s), "Spring now. Summer begins in 1 day.");
});

test("the fog: circles as far as an eye sees, drawn anew only when something one can see changed", () => {
  const eye = { id: "army_1", lat: 60, lon: 10, cos: 0.5, km: 111.2, count: 50 };
  const r = ringOf(model, eye, eye.km);
  assert.equal(r.ry, model.proj.unitsPerDegLat, "a degree of latitude");
  assert.ok(Math.abs(r.rx - model.proj.toXY(12, 60)[0] + r.x) < 1e-9, "two of longitude so far north");
  const key = (change = {}, fogged = ["a"], marked = [], thin = false) => fogKey(fogged, [{ ...eye, ...change }], marked, thin);
  assert.equal(key({ lat: 60.001 }), key());
  for (const other of [key({ lat: 60.1 }), key({ km: 150 }), key({}, ["a", "b"]), key({}, ["a"], ["army_1"]), key({}, ["a"], [], true)]) assert.notEqual(other, key());
});

test("the light band at sea: points all along a shore, none for land without one", () => {
  const coastal = Object.keys(world.seas.ofProvince), inland = world.provinceIds.find((p) => !coastal.includes(p));
  assert.ok(coastal.length > 0);
  assert.deepEqual(shorePoints(world, inland), []);
  const [pid] = coastal, points = shorePoints(world, pid), { parts } = coastOf(world, pid);
  const km = (s, [lon, lat]) => Math.hypot((s.lon - lon) * s.cos, s.lat - lat) * 111.2;
  assert.ok(parts.every(([p]) => points.some((s) => km(s, p) < 24)), "no gap in it");
});

test("the small map: owners' colours, fog, own armies and only enemies at war", () => {
  const s = fresh();
  s.sight = { prov_silesia: "none" };
  const info = minimapInfo({ world, state: s, realmId: "poland" });
  assert.equal(info.fills.prov_silesia, provinceFill(world, s.provinces.prov_silesia.owner, true));
  assert.notEqual(info.fills.prov_silesia, provinceFill(world, s.provinces.prov_silesia.owner));
  assert.equal(info.own.length, 1);
  assert.deepEqual(info.hostile, [], "at peace");
  const svg = minimapSvg({ ...info, hostile: ["prov_bohemia"] }, model);
  assert.equal((svg.match(/<use /g) ?? []).length, world.provinceIds.length);
  assert.ok(svg.includes("mini-own") && svg.includes("mini-foe"));
});

test("names in a warning: the first three and how many more, never one alone (D-293)", () => {
  assert.equal(someNames(["A", "B", "C", "D"]), "A, B, C, D");
  assert.equal(someNames(["A", "B", "C", "D", "E"]), "A, B, C and 2 more");
  assert.equal(someNames([]), "");
});
