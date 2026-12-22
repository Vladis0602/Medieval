// Route preview (M5, D-095): what the tooltip and the army section show before a march.
// Pure functions; no DOM. Tiny map: west owns Westmarch and Greenwood, east Ironhold and Highcrag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, pairKey, previewRoute, routeStarts, days, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { roughHours, routeDetailsHtml, routePreviewInfo, routeTooltipHtml } from "../../ui/panels/routePreview.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood", IH = "prov_ironhold", HC = "prov_highcrag";
const fresh = ({ war = true, time = 0 } = {}) => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  if (!war) delete s.relations[pairKey("west", "east")];
  s.time = time;
  return s;
};
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });

test("rough durations: whole hours under two days, then days and hours", () => {
  assert.equal(roughHours(0.4), "under 1 h");
  assert.equal(roughHours(37.3), "37 h");
  assert.equal(roughHours(167.6), "7 d", "rounded before splitting into days and hours");
  assert.equal(roughHours(49.4), "2 d 1 h");
  assert.equal(roughHours(48), "2 d");
  assert.equal(roughHours(99.2), "4 d 3 h");
});

test("nothing to preview for another realm's army, its own province or its current destination", () => {
  const s = fresh();
  assert.equal(routePreviewInfo("army_2", WM, ctx(s)), null, "east's army");
  assert.equal(routePreviewInfo("army_1", WM, ctx(s)), null, "where it stands");
  assert.equal(routePreviewInfo("army_1", null, ctx(s)), null);
  const moving = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: GW }), 0).state;
  assert.equal(routePreviewInfo("army_1", GW, ctx(moving)), null, "already going there");
  assert.equal(routePreviewInfo("army_1", HC, ctx(moving)).type, "Redirect");
});

test("a march: the engine's route, step times from now and the total", () => {
  const s = fresh();
  const r = routePreviewInfo("army_1", HC, ctx(s));
  const p = previewRoute(rules, world, s, s.armies.army_1, routeStarts(s.armies.army_1, 0), HC);
  assert.equal(r.type, "Move");
  assert.equal(r.blocked, null);
  assert.deepEqual(r.path, p.path);
  assert.deepEqual(r.steps.map((x) => x.province), p.path.slice(1));
  assert.ok(Math.abs(r.hours - p.arriveAt / hours(1)) < 1e-9);
  assert.equal(r.steps.at(-1).hours, r.hours);
  assert.ok(r.warnings.some((w) => w.startsWith("Leaves your land:") && w.includes(world.provinces[HC].name)));
  assert.match(routeTooltipHtml(r), /Right-click: Move to Highcrag/);
  assert.match(routeDetailsHtml(r), /via /);
});

test("warnings: weather attrition outside your land and a season change on the way", () => {
  // Late autumn: the march runs into winter, when the hills and mountains bite.
  const s = fresh({ time: days(21) - hours(6) });
  const r = routePreviewInfo("army_1", HC, ctx(s));
  assert.ok(r.warnings.some((w) => /^Winter begins on the way/.test(w)), r.warnings.join(" | "));
  const p = previewRoute(rules, world, s, s.armies.army_1, routeStarts(s.armies.army_1, s.time), HC);
  const bites = p.steps.filter((x) => x.losses.pctPerHour > 0);
  assert.equal(r.warnings.filter((w) => w.startsWith("Loses ")).length, new Set(bites.map((x) => x.province)).size);
  assert.ok(bites.length);
  for (const b of bites) assert.ok(r.warnings.some((w) => w.includes(world.provinces[b.province].name) && w.startsWith("Loses ")));
});

test("a refused march says why, in words, and draws no route", () => {
  const r = routePreviewInfo("army_1", IH, ctx(fresh({ war: false })));
  assert.ok(r.blocked);
  assert.doesNotMatch(r.blocked, /prov_/, "names, not ids");
  assert.deepEqual(r.path, []);
  assert.match(routeTooltipHtml(r), /^<div class="route-tip blocked">Can't march to /);
  assert.equal(routeDetailsHtml(r), "");
});
