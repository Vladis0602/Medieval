// What a choice brings once morale has settled (engine/outlook.js, D-317), against the game itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, buildingGain, settledIncome, realmIncome, moraleTarget, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const G = "prov_greenwood";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} and ${b}`);
const settle = (s) => { const out = structuredClone(s); for (const pid of world.provinceIds) out.provinces[pid].morale = moraleTarget(rules, world, s, pid).target; return out; };

test("settledIncome is what the realm makes after the order, once morale is there", () => {
  const s = fresh();
  const seen = settledIncome(rules, world, s, "west", "high");
  const r = engine.applyOrder(s, order("player_1", "SetTaxes", { level: "high" }), s.time);
  assert.ok(r.ok, r.reason);
  const later = engine.advanceTo(r.state, s.time + hours(48));
  assert.ok(world.provinceIds.filter((p) => later.provinces[p].owner === "west").every((p) => Math.abs(later.provinces[p].morale - moraleTarget(rules, world, later, p).target) < 1e-6), "settled within two days");
  near(realmIncome(rules, world, later).west.gold, seen.gold, "gold per hour");
});

test("buildingGain counts the morale a building adds and its upkeep, and leaves the state alone", () => {
  const s = settle(fresh());
  const copy = structuredClone(s);
  const church = buildingGain(rules, world, s, G, "church", 1);
  assert.ok(church > 0, "a Church earns by morale alone");
  const angry = structuredClone(s);
  angry.realms.west.taxes.level = "high";
  assert.ok(buildingGain(rules, world, angry, G, "market_town", 1) !== buildingGain(rules, world, s, G, "market_town", 1), "taxes change what a market brings");
  assert.equal(buildingGain(rules, world, s, G, "granary", 1), null, "earns nothing by itself");
  assert.equal(buildingGain(rules, world, s, G, "port", 1), null, "its worth is the trade");
  assert.ok(buildingGain(rules, world, s, G, "trading_post", 1) > 0);
  const dear = structuredClone(rules.buildings);
  dear.buildings.trading_post.upkeep = { gold: 9 };
  assert.ok(buildingGain({ ...rules, buildings: dear }, world, s, G, "trading_post", 1) < 0, "less than its upkeep");
  assert.deepEqual(s, copy);
});
