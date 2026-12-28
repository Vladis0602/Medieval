// The most companies in an army (D-269), on the tiny test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { companyPlaces, createEngine, buildWorld, hasRoom, hours, maxCompanies } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const W = "prov_westmarch", MAX = maxCompanies(rules);
const give = (s, type, payload) => engine.applyOrder(s, order("player_1", type, payload), s.time);

/** West's army with so many spearmen, and one of `beside` in the same city. */
function start(size, beside = 0) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  const a = Object.values(s.armies).find((x) => x.owner === "west" && x.role === "field" && x.location === W);
  Object.assign(a, { units: { levy_spearmen: size }, homes: {}, lost: {} });
  if (beside) s.armies.army_90 = { ...structuredClone(a), id: "army_90", commanderId: null, units: { men_at_arms: beside } };
  return { s, a };
}
const mine = (s) => Object.values(s.armies).filter((x) => x.owner === "west" && x.role === "field" && x.location === W);

test("armies join up to the limit, and not beyond it", () => {
  const full = start(MAX - 3, 3);
  const r = give(full.s, "Merge", { armyId: "army_90", intoArmyId: full.a.id });
  assert.equal(r.ok, true, r.reason);
  assert.equal(companyPlaces(r.state.armies[full.a.id]), MAX);
  const over = start(MAX - 3, 4), no = give(over.s, "Merge", { armyId: "army_90", intoArmyId: over.a.id });
  assert.deepEqual([no.ok, no.code], [false, "ArmyTooLarge"]);
  assert.match(no.reason, new RegExp(`at most ${MAX} companies: together they have ${MAX + 1}`));
});

test("a damaged company takes up a whole place", () => {
  const army = { units: { knights: 1.2, levy_spearmen: 3 }, lost: { knights: 1.8 } };
  assert.equal(companyPlaces(army), 6);
  const { s, a } = start(MAX - 2, 2);
  Object.assign(a, { units: { levy_spearmen: MAX - 3.5 }, lost: { levy_spearmen: 2.5 } }); // MAX - 1 at full strength
  assert.equal(hasRoom(rules, a, s.armies.army_90), false);
  assert.equal(give(s, "Merge", { armyId: "army_90", intoArmyId: a.id }).code, "ArmyTooLarge");
});

test("levies that don't fit form an army of their own; with room they join", () => {
  for (const [size, armies] of [[MAX - 2, 1], [MAX - 1, 2]]) {
    const { s } = start(size);
    s.provinces[W].levyPool = 2;
    const r = give(s, "RaiseLevies", { provinceId: W, units: { levy_spearmen: 2 } });
    assert.equal(r.ok, true, r.reason);
    const end = engine.advanceTo(r.state, hours(48)), sizes = mine(end).map(companyPlaces);
    assert.equal(sizes.length, armies, `${size}: ${sizes}`);
    assert.ok(sizes.every((n) => n <= MAX));
    assert.equal(sizes.reduce((x, y) => x + y, 0), size + 2, "nobody is lost");
  }
});

test("a very large muster becomes several armies", () => {
  const { s, a } = start(1);
  delete s.armies[a.id];
  for (const c of Object.values(s.characters)) if (c.armyId === a.id) c.armyId = null;
  s.provinces[W].levyPool = MAX + 5;
  const r = give(s, "RaiseLevies", { provinceId: W, units: { levy_spearmen: MAX + 5 } });
  assert.equal(r.ok, true, r.reason);
  const end = engine.advanceTo(r.state, hours(48));
  assert.deepEqual(mine(end).map(companyPlaces).sort((x, y) => y - x), [MAX, 5]);
});

test("a larger army of an older save keeps its companies, can split, but takes in no more", () => {
  const { s, a } = start(MAX + 7, 1);
  assert.equal(give(s, "Merge", { armyId: "army_90", intoArmyId: a.id }).code, "ArmyTooLarge");
  const r = give(s, "Split", { armyId: a.id, units: { levy_spearmen: 8 } });
  assert.equal(r.ok, true, r.reason);
  assert.equal(companyPlaces(r.state.armies[a.id]), MAX - 1);
  assert.equal(give(r.state, "Merge", { armyId: "army_90", intoArmyId: a.id }).ok, true);
});
