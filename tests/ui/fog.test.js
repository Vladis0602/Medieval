// The screen under fog of war (M9, D-136): every panel copes with what the player can't know.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, armiesHidden } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { provinceInfo, provincePanelHtml, provinceTooltipHtml } from "../../ui/panels/provinceInfo.js";
import { captureInfo, captureSectionHtml, captureTooltipHtml, captureAlert } from "../../ui/panels/capture.js";
import { armyTipHtml, tipHtml } from "../../ui/panels/tips.js";
import { routePreviewInfo, routeTooltipHtml, routeDetailsHtml } from "../../ui/panels/routePreview.js";
import { outlinerInfo } from "../../ui/panels/outliner.js";
import { alertsInfo } from "../../ui/panels/alerts.js";
import { MODES, mapMode } from "../../ui/map/mapModes.js";
import { armyMarkers, siegeMarkers, raidMarkers, battleMarkers } from "../../ui/map/armies.js";
import { realmEconomy, resourceBarHtml } from "../../ui/panels/resourceBar.js";
import { seasonLine } from "../../ui/panels/topBar.js";
import { courtInfo, courtHtml } from "../../ui/panels/court.js";
import { rules } from "../helpers.js";

const files = await loadMapFiles("europe", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const realms = world.realmIds.filter((r) => !world.realms[r].minor);
const players = realms.map((r) => ({ id: `p_${r}`, realmId: r }));
const seats = Object.fromEntries(world.provinceIds.map((id) => [id, [0, 0]]));
const SIZE = /^(small|medium|large)$/;

/** Every realm's armies march at its neighbours for some days, so there are battles, sieges and raids. */
function war() {
  let s = engine.createGame({ gameSeed: 5, players });
  const out = [s];
  let n = 0;
  for (let day = 1; day <= 6; day++) {
    for (const p of players) {
      for (const a of Object.values(s.armies)) {
        if (a.owner !== p.realmId || a.role !== "field" || a.move) continue;
        const next = world.provinces[a.location].neighbors.map((x) => x.id).filter((id) => s.provinces[id].owner !== p.realmId);
        for (const to of next) {
          const r = engine.applyOrder(s, { orderId: `o${n++}`, playerId: p.id, issuedAt: s.time, type: "Move", payload: { armyId: a.id, provinceId: to } }, s.time);
          s = r.state;
          if (r.ok) break;
        }
      }
    }
    s = engine.advanceTo(s, hours(24 * day));
    out.push(s);
  }
  return out;
}
const states = war();

test("every panel, tooltip, forecast and map mode works on every realm's view, without NaN or undefined", () => {
  let rough = 0, sieges = 0;
  const clean = (html, what) => assert.doesNotMatch(String(html), /NaN|undefined|null|Infinity/, what);
  for (const full of states) {
    for (const p of players) {
      const state = engine.visibleState(full, p.id);
      const ctx = { world, engine, state, playerId: p.id };
      const mine = Object.values(state.armies).find((a) => a.owner === p.realmId && a.role === "field");
      for (const pid of world.provinceIds) {
        const info = provinceInfo(pid, { world, rules, view: state, realmId: p.realmId });
        const cap = captureInfo(pid, ctx);
        if (cap?.siegeSeen) sieges += 1;
        for (const tab of ["overview", "troops"]) clean(provincePanelHtml(info, { tab, capture: captureSectionHtml(cap, ""), alert: captureAlert(cap) }), `${p.realmId} ${pid} ${tab}`);
        clean(provinceTooltipHtml(info) + captureTooltipHtml(cap), pid);
        for (const key of [`morale:${pid}`, `output:${pid}:gold`, `supply:${pid}`, `fort:${pid}`]) clean(tipHtml(key, ctx), key);
        if (mine && !mine.move && world.provinces[mine.location].neighbors.some((n) => n.id === pid)) {
          const r = routePreviewInfo(mine.id, pid, ctx);
          if (r) clean(routeTooltipHtml(r) + routeDetailsHtml(r), `route to ${pid}`);
        }
      }
      for (const a of Object.values(state.armies)) {
        if (a.role !== "field") continue;
        if (!a.units) { rough += 1; assert.match(a.size, SIZE); }
        const info = armyInfo(a.id, null, ctx);
        clean(armyBarHtml(info, { mode: null, split: {}, notice: "", done: "", input: "pc" }) + armyTipHtml(info, rules), a.id);
      }
      for (const m of MODES) for (const c of Object.values(mapMode(m.id, { world, rules, state, realmId: p.realmId }).fills)) assert.match(c, /^#[0-9a-f]{6}$/);
      for (const m of armyMarkers(seats, state, state.time)) assert.match(m.text, /^(\d+|•{1,3})$/);
      siegeMarkers(seats, state, () => 4); raidMarkers(seats, state); battleMarkers(seats, state);
      outlinerInfo(ctx); alertsInfo(ctx);
      const own = realmEconomy(world, rules, state, p.realmId);
      assert.deepEqual(own, realmEconomy(world, rules, full, p.realmId), "the top bar's numbers are the real ones");
      clean(resourceBarHtml(own) + seasonLine({ world, rules, state, realmId: p.realmId }) + courtHtml(courtInfo(ctx), {}), "top bar and court");
    }
  }
  assert.ok(rough > 20 && sieges > 0, `the war shows armies (${rough}) and sieges (${sieges}) from afar`);
});

test("what is hidden is said to be unknown, never zero or none", () => {
  const p = players[0];
  const state = engine.visibleState(states[0], p.id);
  const show = (pid) => { const i = provinceInfo(pid, { world, rules, view: state, realmId: p.realmId }); return provincePanelHtml(i, {}) + provincePanelHtml(i, { tab: "troops" }) + provinceTooltipHtml(i); };
  const far = world.provinceIds.find((id) => state.sight[id] === "none" && state.provinces[id].fortLevel > 0);
  assert.match(show(far), /Out of sight/);
  assert.match(show(far), /garrison unknown/);
  assert.match(show(far), /<dd><span class="muted">Unknown<\/span><\/dd>/);
  assert.doesNotMatch(show(far), /Walls 0|Morale 0/);
  const near = world.provinceIds.find((id) => state.sight[id] === "rough" && !armiesHidden(rules, world, state, id));
  assert.match(show(near), /rough size/);
  assert.doesNotMatch(show(state.realms[p.realmId].capital), /Unknown|Out of sight|distance/);
});

test("the forecast says what isn't known instead of guessing, and is exact once the enemy is scouted", () => {
  const kinds = new Set();
  for (const full of states) {
    for (const p of players) {
      const state = engine.visibleState(full, p.id);
      for (const a of Object.values(state.armies)) {
        if (a.owner !== p.realmId || a.role !== "field" || a.move) continue;
        for (const { id } of world.provinces[a.location].neighbors) {
          const at = (s) => routePreviewInfo(a.id, id, { world, engine, state: s, playerId: p.id });
          const seen = at(state), real = at(full);
          if (!seen || seen.blocked) continue;
          kinds.add(seen.forecast?.kind);
          if (state.sight[id] === "full" || state.sight[id] === "own") assert.deepEqual(seen.forecast, real.forecast);
          else assert.ok(!["battle", "join"].includes(seen.forecast?.kind) || seen.forecast.kind === "join", "no numbers for what isn't seen");
          if (real.forecast?.kind === "battle" && !["full", "own"].includes(state.sight[id])) assert.ok(["unknown", "walls"].includes(seen.forecast.kind), `${id}: a fight there comes as no surprise`);
          if (seen.forecast?.kind === "unknown") assert.match(routeTooltipHtml(seen), /unknown|don&#39;t know|don't know/);
        }
      }
    }
  }
  assert.ok(kinds.has("walls"), [...kinds].join());
});

test("an enemy army seen from the border: its size, no numbers, and no forecast until light cavalry is near", () => {
  const p = players[0];
  const full = structuredClone(states[0]);
  const mine = Object.values(full.armies).find((a) => a.owner === p.realmId && a.role === "field");
  delete mine.units.light_cavalry;
  const view = () => engine.visibleState(full, p.id);
  const near = world.provinces[mine.location].neighbors.map((n) => n.id)
    .find((id) => full.provinces[id].owner !== p.realmId && !armiesHidden(rules, world, view(), id));
  const foe = Object.values(full.armies).find((a) => a.role === "field" && a.id !== mine.id && a.owner !== p.realmId);
  Object.assign(foe, { location: near, owner: full.provinces[near].owner });
  foe.units = { men_at_arms: 7 };
  full.provinces[near].fortLevel = 0;
  const route = () => routePreviewInfo(mine.id, near, { world, engine, state: view(), playerId: p.id });
  if (route().blocked) full.relations = Object.fromEntries(Object.keys(full.relations).map((k) => [k, { ...full.relations[k], state: "war" }]));
  assert.equal(route().forecast.kind, "unknown", route().blocked);
  assert.match(routeTooltipHtml(route()), /their strength is unknown[\s\S]*Medium army of/);
  const ctx = { world, engine, state: view(), playerId: p.id };
  assert.match(armyBarHtml(armyInfo(foe.id, null, ctx), {}), /Medium army[\s\S]*Too far away to count/);
  assert.deepEqual(armyMarkers(seats, ctx.state, 0).find((m) => m.id === foe.id).text, "••");
  mine.units.light_cavalry = 1;
  assert.ok(["battle", "join"].includes(route().forecast.kind));
  assert.match(routeTooltipHtml(route()), /Them, [^<]*: \d+ companies/);
});
