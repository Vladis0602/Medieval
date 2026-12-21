// Merge and Split (M5, D-092) on armies standing in a province, on the tiny test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { checkPayload } from "../../engine/orders/validate.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const W = "prov_westmarch";
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
function ok(state, type, payload) {
  const r = engine.applyOrder(state, order("player_1", type, payload), state.time);
  assert.equal(r.ok, true, `${type} ${JSON.stringify(payload)} rejected: ${r.code} ${r.reason}`);
  return r.state;
}
function no(state, type, payload, code) {
  const r = engine.applyOrder(state, order("player_1", type, payload), state.time);
  assert.equal(r.ok, false, `${type} should be rejected`);
  assert.equal(r.code, code, r.reason);
  assert.deepEqual(r.state, state);
}
const westArmy = (s) => Object.values(s.armies).find((a) => a.owner === "west" && a.location === W);
const total = (units) => Object.values(units).reduce((a, n) => a + n, 0);

test("Split moves the listed companies into a new army in the same province", () => {
  const s0 = fresh();
  const a = westArmy(s0);
  const s1 = ok(s0, "Split", { armyId: a.id, units: { levy_spearmen: 1 } });
  const ev = s1.events.at(-1);
  assert.equal(ev.type, "ArmySplit");
  const b = s1.armies[ev.payload.newArmyId];
  assert.deepEqual([b.owner, b.location, b.role, b.commanderId, b.units], ["west", W, "field", null, { levy_spearmen: 1 }]);
  assert.equal(s1.armies[a.id].units.levy_spearmen, a.units.levy_spearmen - 1);
  assert.equal(total(s1.armies[a.id].units) + total(b.units), total(a.units), "no company lost or made");
});

test("Merge joins two armies; the absorbed army is removed and units add up", () => {
  const s0 = fresh();
  const a = westArmy(s0);
  const s1 = ok(s0, "Split", { armyId: a.id, units: { knights: 1 } });
  const bId = s1.events.at(-1).payload.newArmyId;
  const s2 = ok(s1, "Merge", { armyId: bId, intoArmyId: a.id });
  assert.equal(s2.armies[bId], undefined);
  assert.deepEqual(s2.armies[a.id].units, a.units);
  assert.equal(s2.events.at(-1).type, "ArmiesMerged");
});

test("Merge keeps one commander; a second one becomes free in the province", () => {
  const s0 = structuredClone(fresh());
  const a = westArmy(s0);
  const [c1, c2] = Object.values(s0.characters).filter((c) => c.realmId === "west" && c.role === "commander");
  const s1 = structuredClone(ok(s0, "Split", { armyId: a.id, units: { knights: 1 } }));
  const bId = s1.events.at(-1).payload.newArmyId;
  s1.armies[a.id].commanderId = c1.id; s1.characters[c1.id].armyId = a.id;
  s1.armies[bId].commanderId = c2.id; s1.characters[c2.id].armyId = bId;
  const s2 = ok(s1, "Merge", { armyId: bId, intoArmyId: a.id });
  assert.equal(s2.armies[a.id].commanderId, c1.id);
  assert.deepEqual([s2.characters[c2.id].armyId, s2.characters[c2.id].location], [null, W]);
  assert.equal(s2.events.at(-1).payload.freedCommander, c2.id);
  // the other way round: an army without a commander takes the absorbed army's
  const s3 = structuredClone(s1);
  s3.armies[a.id].commanderId = null; s3.characters[c1.id].armyId = null;
  const s4 = ok(s3, "Merge", { armyId: bId, intoArmyId: a.id });
  assert.deepEqual([s4.armies[a.id].commanderId, s4.characters[c2.id].armyId], [c2.id, a.id]);
});

test("rejections: ownership, garrisons, places, sizes and payloads", () => {
  const s0 = fresh();
  const a = westArmy(s0);
  const east = Object.values(s0.armies).find((x) => x.owner === "east");
  const garrison = Object.values(s0.armies).find((x) => x.role === "garrison");
  no(s0, "Split", { armyId: a.id, units: { ...a.units } }, "WouldEmpty");
  no(s0, "Split", { armyId: a.id, units: { knights: 5 } }, "NotEnoughCompanies");
  no(s0, "Split", { armyId: a.id, units: { trebuchet: 1 } }, "NotEnoughCompanies");
  no(s0, "Split", { armyId: east.id, units: { crossbowmen: 1 } }, "NotOwner");
  no(s0, "Split", { armyId: "army_404", units: { knights: 1 } }, "UnknownArmy");
  no(s0, "Split", { armyId: a.id, units: { knights: 0 } }, "BadPayload");
  no(s0, "Split", { armyId: a.id, units: {} }, "BadPayload");
  no(s0, "Merge", { armyId: a.id, intoArmyId: a.id }, "SameArmy");
  no(s0, "Merge", { armyId: a.id, intoArmyId: east.id }, "NotOwner");
  if (garrison) {
    const own = structuredClone(s0);
    own.armies[garrison.id].owner = "west";
    no(own, "Merge", { armyId: garrison.id, intoArmyId: a.id }, "NotFieldArmy");
  }
  const apart = structuredClone(ok(s0, "Split", { armyId: a.id, units: { knights: 1 } }));
  const bId = apart.events.at(-1).payload.newArmyId;
  apart.armies[bId].location = "prov_greenwood";
  no(apart, "Merge", { armyId: bId, intoArmyId: a.id }, "NotTogether");
});

test("the counts field type: ids to whole numbers ≥ 1, not empty, limited size", () => {
  const schema = { units: { type: "counts", maxKeys: 2 } };
  assert.equal(checkPayload({ units: { a: 1, b: 2 } }, schema), null);
  for (const bad of [{ a: 1, b: 1, c: 1 }, {}, { a: 1.5 }, { a: -1 }, { "bad id!": 1 }, [1], "x", null]) {
    assert.equal(checkPayload({ units: bad }, schema)?.code, "BadPayload", JSON.stringify(bad));
  }
});
