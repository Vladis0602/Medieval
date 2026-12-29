// The finished random map (D-281): made again from its seed it is the file in map/, every realm starts alike, and
// the game's own numbers agree that it is fair.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame } from "../../host/loadGame.js";
import { hasArms } from "../../ui/parts/arms.js";
import { finishMap } from "../../tools/random_map/finish.js";
import { makePaperMap } from "../../tools/random_map/paperMap.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const recipe = read("tools/random_map/recipe.json"), europe = read("map/europe_full/map.json");
const file = read("map/random_14/map.json"), scenario = read("map/random_14/scenario-equal.json");
const paper = makePaperMap(81, recipe, read("engine/data/terrain.json"), { rivers: true });
const made = finishMap(paper, recipe, read("tools/random_map/names.json"), { id: file.id, name: file.name, characters: read("engine/data/names.json"), taken: europe.provinces.flatMap((p) => [p.name, p.seat ?? ""]) });

test("the map in the game is the one its seed gives", () => {
  assert.ok(paper.fair, paper.report.filter((r) => !r.ok).map((r) => r.id).join());
  assert.equal(made.tangled, 0);
  assert.deepEqual(made.map.waters, file.waters);
  // the Python tools add roads and shores, nothing else
  assert.deepEqual(JSON.parse(JSON.stringify(made.map.provinces)), file.provinces);
  for (const key of ["realms", "provinces"]) assert.deepEqual(JSON.parse(JSON.stringify(made.scenario[key])), scenario[key]);
});

test("neighbours share every point of their border", () => {
  const seen = new Map();
  file.provinces.forEach((p) => p.polygon.forEach((ring) => ring.forEach((pt) => { const k = pt.join(); seen.set(k, (seen.get(k) ?? new Set()).add(p.id)); })));
  const byId = Object.fromEntries(file.provinces.map((p) => [p.id, p]));
  for (const p of file.provinces) for (const n of p.neighbors.filter((x) => x.link === "land" && x.id > p.id)) {
    const common = byId[n.id].polygon.flat().filter((pt) => seen.get(pt.join()).has(p.id));
    assert.ok(common.length >= 2, `${p.id} and ${n.id} share ${common.length} points`);
  }
});

test("names are new: none twice and none from Europe", () => {
  const names = file.provinces.flatMap((p) => [p.name, p.seat]), real = new Set(europe.provinces.flatMap((p) => [p.name, p.seat]));
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(names.filter((n) => real.has(n)), []);
});

test("the game starts on it, and every realm starts alike", async () => {
  const { world, state } = await createGame("random_14", "equal", 1);
  const realms = scenario.realms.map((r) => r.id), of = (id) => Object.entries(state.provinces).filter(([, p]) => p.owner === id);
  const kit = (id) => JSON.stringify([state.realms[id].resources, of(id).map(([, p]) => p.fortLevel).sort(), Object.values(state.armies).filter((a) => a.owner === id).map((a) => JSON.stringify(a.units)).sort(), Object.values(state.characters).filter((c) => c.realmId === id).map((c) => [c.role, c.martial, c.traits])]);
  assert.equal(realms.length, 10);
  for (const id of realms) {
    assert.equal(of(id).length, 5);
    assert.equal(kit(id), kit(realms[0]), id);
    assert.ok(hasArms(id), id);
    assert.equal(new Set(of(id).map(([pid]) => world.provinces[pid].resource)).size, 4, `${id} has four of the five resources`);
  }
  assert.equal(new Set(file.provinces.map((p) => p.climate)).size, 1);
});
