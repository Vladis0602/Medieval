// Units: core + unique units resolved from delta/set, cost values, terrain classes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundHalfEven, unitClass } from "../../engine/units.js";
import { rules } from "../helpers.js";

test("every core and unique unit is resolved", () => {
  const data = rules.data.units;
  const ids = [...Object.keys(data.units), ...Object.keys(data.uniqueUnits)];
  assert.deepEqual(Object.keys(rules.units).sort(), ids.sort());
  for (const u of Object.values(rules.units)) {
    assert.ok(u.hp > 0 && u.value > 0 && Array.isArray(u.tags), u.id);
    assert.equal(typeof u.terrainClass, "string");
  }
});

test("cost value = resource values from economy.json (levies use balanceValue)", () => {
  assert.equal(rules.units.men_at_arms.value, 1050 + 150 * 2 + 150 + 100 * 0.1);
  assert.equal(rules.units.knights.value, 2935);
  assert.equal(rules.units.levy_spearmen.value, 900);
});

test("unique units are changes from their base unit (delta, set, costMultiplier)", () => {
  const ch = rules.units.chevaliers;
  const kn = rules.units.knights;
  assert.equal(ch.baseUnit, "knights");
  assert.equal(ch.melee, kn.melee + 20);
  assert.equal(ch.charge, kn.charge + 50);
  assert.equal(ch.meleeArmor, kn.meleeArmor - 10);
  assert.equal(ch.hp, kn.hp, "unchanged stats follow the base unit");
  // Prices round half to even like the Python reference: 250 × 1.05 = 262.5 → 262.
  assert.deepEqual(ch.cost, { gold: 2132, iron: 262, horses: 42 });
  assert.equal(ch.value, 3081);
  assert.deepEqual(rules.units.longbowmen.bonus, { Spear: 7, Heavy: 20 });
  assert.equal(rules.units.schiltron_spearmen.speed, 3);
  assert.deepEqual(rules.units.jinetes.tags, ["Cav", "Ranged"]);
  // Values from tools/combat_sim.py.
  const expected = { cataphracts: 3667, jinetes: 1454, naffatun: 1029, almogavars: 1060, teutonic_knights: 3228, druzhina: 2789 };
  for (const [id, v] of Object.entries(expected)) assert.equal(rules.units[id].value, v, id);
});

test("roundHalfEven matches Python's round()", () => {
  assert.deepEqual([0.5, 1.5, 2.5, 262.5, 2131.5, 2.4, 2.6, -1.5].map(roundHalfEven), [0, 2, 2, 262, 2132, 2, 3, -2]);
});

test("terrain class comes from tags in terrain.json order", () => {
  const cls = Object.fromEntries(Object.values(rules.units).map((u) => [u.id, u.terrainClass]));
  assert.equal(cls.levy_spearmen, "light_infantry");
  assert.equal(cls.levy_bowmen, "ranged");
  assert.equal(cls.men_at_arms, "heavy_infantry");
  assert.equal(cls.knights, "heavy_cavalry");
  assert.equal(cls.light_cavalry, "light_cavalry");
  assert.equal(cls.trebuchet, "siege");
  assert.equal(cls.cuman_horse_archers, "horse_archer");
  assert.equal(cls.mamluk_cavalry, "horse_archer", "Cav + Ranged wins over Cav + Heavy");
  assert.equal(unitClass({ tags: ["Inf"], terrainClass: "ranged" }, rules.terrain), "ranged", "a unit may override");
  assert.throws(() => unitClass({ tags: ["Boat"] }, rules.terrain));
});
