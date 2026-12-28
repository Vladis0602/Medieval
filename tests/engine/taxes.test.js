// Taxes (M12.7, D-176) and realms too large to rule (D-178), on the tiny test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, easyProvinces, hours, moraleTarget, realmIncome, sizePenalty } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", I = "prov_ironhold", F = "prov_fenmoor";
const { levels, changeHours } = rules.data.economy.taxes;
const size = rules.data.economy.morale.size;
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

const setup = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const set = (s, level) => engine.applyOrder(s, order("player_1", "SetTaxes", { level }), s.time);

test("high taxes bring more gold at once and nothing else, and lower the morale target everywhere", () => {
  const s = setup();
  const r = set(s, "high");
  assert.ok(r.ok, r.reason);
  const [before, after] = [s, r.state].map((x) => realmIncome(rules, world, x));
  assert.ok(near(after.west.gold, before.west.gold * levels.high.gold));
  assert.equal(after.west.grain, before.west.grain);
  assert.deepEqual(after.east, before.east, "other realms' income stays");
  assert.equal(moraleTarget(rules, world, r.state, W).parts.taxes, levels.high.morale);
  assert.equal(moraleTarget(rules, world, r.state, I).parts.taxes, 0);
  assert.equal(moraleTarget(rules, world, r.state, F).parts.taxes, 0, "independents raise none");
  assert.deepEqual(r.state.events.at(-1).payload, { realm: "west", level: "high", before: "normal" });
  assert.deepEqual(s.realms.west.taxes, { level: "normal", since: null }, "the old state is untouched");
});

test("low taxes do the reverse", () => {
  const s = setup();
  const low = set(s, "low").state;
  assert.ok(realmIncome(rules, world, low).west.gold < realmIncome(rules, world, s).west.gold);
  assert.ok(moraleTarget(rules, world, low, W).parts.taxes > 0);
});

test("taxes: unknown levels, the same level and a change too soon are refused", () => {
  const s = setup();
  assert.equal(set(s, "toString").code, "UnknownTaxes");
  assert.equal(set(s, "normal").code, "AlreadySet");
  const high = set(s, "high").state;
  assert.equal(set(high, "low").code, "TaxesFixed");
  assert.equal(set(engine.advanceTo(high, hours(changeHours) - 1), "low").code, "TaxesFixed");
  assert.ok(set(engine.advanceTo(high, hours(changeHours)), "low").ok);
});

test("a steward's taxes end with him", () => {
  let s = set(setup(), "low").state;
  s = engine.applyOrder(s, order("player_1", "HandOver", { personality: "default" }), s.time).state;
  s = structuredClone(s);
  s.realms.west.taxes = { level: "high", since: s.time };
  s = engine.applyOrder(s, order("player_1", "TakeBack", {}), s.time).state;
  assert.equal(s.realms.west.taxes.level, "low");
});

test("a realm above 1.5 fair shares of the map loses morale for each province more, up to a limit", () => {
  const easy = easyProvinces(rules, world);
  assert.equal(easy, Math.floor((size.fairShares * world.provinceIds.length) / 2));
  assert.equal(easyProvinces(rules, { ...world, largestStart: easy + 3 }), easy + 3, "never below the largest start (D-242)");
  assert.equal(sizePenalty(rules, world, easy), 0);
  assert.equal(sizePenalty(rules, world, easy + 2), 2 * size.penaltyPerProvince);
  assert.equal(sizePenalty(rules, world, 500), size.maxPenalty);
  const s = setup();
  for (const p of Object.values(s.provinces)) p.owner = "west";
  for (const pid of [W, F]) assert.equal(moraleTarget(rules, world, s, pid).parts.size, sizePenalty(rules, world, world.provinceIds.length));
  for (const p of Object.values(s.provinces)) p.owner = "minor_fenmoor";
  assert.equal(moraleTarget(rules, world, s, F).parts.size, 0, "independents never");
});

test("no realm of either Europe starts too large", async () => {
  for (const id of ["europe", "europe_full"]) {
    const eu = await loadMapFiles(id, "1200");
    const w = buildWorld(rules, eu.map, eu.scenario);
    const s = createEngine(rules, { world: w }).createGame({ gameSeed: 1 });
    for (const pid of w.provinceIds) assert.equal(moraleTarget(rules, w, s, pid).parts.size, 0, `${id} ${pid}`);
  }
});
