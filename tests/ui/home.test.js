// The overview and the small map of a PC screen, and the fog on the map (D-211, D-212). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { homeHtml, homeInfo, HOME_NAV, someNames } from "../../ui/pc/homePanel.js";
import { minimapInfo, minimapSvg } from "../../ui/pc/minimap.js";
import { nextSeason } from "../../ui/panels/season.js";
import { createMapModel, fogMarks, provinceFill } from "../../ui/map/mapSvg.js";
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

test("the fog covers what is out of sight, with an edge; thin in the coloured map modes; none if all is seen", () => {
  const dark = (id) => id === "prov_silesia";
  const full = fogMarks(model, dark);
  assert.equal((full.match(/<path/g) ?? []).length, 3);
  assert.match(full, /url\(#fog-hatch\)/);
  assert.doesNotMatch(full, / d=""/);
  assert.equal((fogMarks(model, dark, true).match(/<path/g) ?? []).length, 2, "no dark fill over a legend's colours");
  assert.equal(fogMarks(model, () => false), "");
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
