// No army stays in land closed to it, and nobody flees into a besieged city if there is another (D-273).
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyStarts, canEnter, pairKey } from "../../engine/index.js";
import { findRoute, nearestHome } from "../../engine/movement.js";
import { rules } from "../helpers.js";
import { engine, world, setup, later, of, WM, GW, IH } from "../fixtures/seaWorld.js";

const army = (s, owner, location) => {
  const a = { id: `army_c${owner}`, owner, location, units: { men_at_arms: 4 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  s.armies[a.id] = a;
  return a;
};

test("when a third realm takes the province it stands in, an army goes home at once", () => {
  const s = setup({});
  const { id } = army(s, "north", WM);
  s.provinces[WM].owner = "north";
  assert.equal(of(later(s, 2), "ArmySentHome").length, 0, "in its own land it stays");
  s.provinces[WM].owner = "west"; // taken while it stood there
  const after = later(s, 1);
  assert.ok(!canEnter(after, "north", WM));
  assert.equal(of(after, "ArmySentHome")[0].armyId, id);
  assert.equal(of(later(after, 5), "ArmySentHome").length, 1, "once");
  s.relations[pairKey("north", "west")] = { status: "war", since: 0, attacker: "north" };
  assert.equal(of(later(s, 1), "ArmySentHome").length, 0, "an enemy may be there");
});

test("the way home avoids a third realm's land if another way leads there", () => {
  const s = setup({});
  const a = army(s, "north", WM);
  const free = findRoute(rules, world, s, a, armyStarts(rules, world, s, a, 0), GW);
  assert.ok(free && !free.trespass);
  for (const p of world.provinceIds) if (![WM, IH].includes(p)) s.provinces[p].owner = "south";
  s.provinces[IH].owner = "north";
  const far = findRoute(rules, world, s, a, armyStarts(rules, world, s, a, 0), IH);
  if (far) assert.equal(far.trespass, true, "only through the south");
});

test("a beaten army goes to a province without an enemy army in it, if there is one", () => {
  const s = setup({ wars: [["north", "west"]] });
  const a = army(s, "north", WM);
  const near = world.provinces[WM].neighbors.map((n) => n.id);
  for (const p of near) s.provinces[p].owner = "north";
  const home = () => nearestHome(rules, world, s, a, armyStarts(rules, world, s, a, 0)).dest;
  const first = home();
  const foe = army(s, "west", first);
  assert.ok(near.length > 1 && home() !== first);
  for (const p of world.provinceIds) if (p !== first && s.provinces[p].owner === "north") s.provinces[p].owner = "west";
  assert.equal(home(), first, "no other: there all the same");
  assert.ok(foe);
});
