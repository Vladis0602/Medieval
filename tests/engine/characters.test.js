// Rulers and commanders (M8, GDD §11, D-128): generated names, ages and traits; the data behind them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRules, buildWorld, createGame, rollCharacter } from "../../engine/index.js";
import { seed } from "../../engine/rng.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const T = rules.data.traits, N = rules.data.names.cultures;
const europe = await loadMapFiles("europe", "1200");
const world = buildWorld(rules, europe.map, europe.scenario);
const roll = (i, who) => rollCharacter(rules, seed(1, `c${i}`), who);

test("a generated character: within the ranges, 1 or 2 traits that go together, no ruler's trait for a commander", () => {
  const seen = new Set();
  let two = 0, just = 0;
  for (let i = 0; i < 2000; i++) {
    const role = i % 2 ? "ruler" : "commander";
    const c = roll(i, { culture: "western", role });
    assert.ok(Number.isInteger(c.age) && c.age >= T.generation.age[0] && c.age <= T.generation.age[1]);
    assert.ok(Number.isInteger(c.martial) && c.martial >= T.generation.martial[0] && c.martial <= T.generation.martial[1]);
    assert.ok(c.traits.length >= 1 && c.traits.length <= T.maxPerCharacter && new Set(c.traits).size === c.traits.length);
    for (const t of c.traits) {
      seen.add(t);
      assert.ok(role === "ruler" || !T.traits[t].rulerOnly);
      for (const x of T.traits[t].excludes ?? []) assert.ok(!c.traits.includes(x), `${t} with ${x}`);
    }
    two += c.traits.length === 2;
    just += c.traits.includes("just");
  }
  assert.equal(seen.size, Object.keys(T.traits).length, "every trait turns up");
  assert.ok(just > 0);
  assert.ok(Math.abs(two / 2000 - T.generation.secondTraitChance) < 0.05);
});

test("names fit the culture and aren't given twice while there are others", () => {
  const taken = new Set();
  const { given, bynames } = N.rus;
  for (let i = 0; i < given.length * bynames.length; i++) {
    const { name } = roll(i, { culture: "rus", role: "commander", taken });
    assert.ok(!taken.has(name), name);
    assert.ok(given.some((g) => name.startsWith(`${g} `)) && bynames.some((b) => name.endsWith(` ${b}`)), name);
    taken.add(name);
  }
  assert.ok(roll(9999, { culture: "rus", role: "commander", taken }).name, "all used up: a name comes back");
});

test("every culture on the map and in the scenario has names, without doubles", () => {
  for (const c of [...europe.map.provinces.map((p) => p.culture), ...europe.scenario.realms.map((r) => r.culture)]) assert.ok(N[c], c);
  for (const [c, n] of Object.entries(N)) for (const list of [n.given, n.bynames]) assert.equal(new Set(list).size, list.length, c);
});

test("Europe 1200: everyone has a name, an age and traits; the same seed gives the same people", () => {
  const people = (gameSeed) => Object.values(createGame(rules, world, { gameSeed }).characters);
  const a = people(1);
  for (const c of a) assert.ok(c.name && c.age > 0 && c.traits.length > 0, c.id);
  assert.equal(new Set(a.map((c) => c.name)).size, a.length);
  assert.deepEqual(a, people(1));
  const made = (list) => list.filter((c) => c.generated).map((c) => c.name);
  assert.ok(made(a).length >= 4);
  assert.notDeepEqual(made(a), made(people(2)));
  const poland = europe.scenario.realms.find((r) => r.id === "poland").commanders.find((c) => c.generated);
  assert.equal(a.find((c) => c.realmId === "poland" && c.generated).martial, poland.martial, "what the scenario gives stays");
});

test("bad scenario characters are refused", () => {
  const bad = (change, message) => {
    const s = structuredClone(europe.scenario);
    change(s.realms[0]);
    assert.throws(() => buildWorld(rules, europe.map, s), message);
  };
  bad((r) => { r.commanders[0].traits = ["lazy"]; }, /unknown trait lazy/);
  bad((r) => { r.commanders[0].traits = ["just"]; }, /just is for rulers only/);
  bad((r) => { r.ruler.traits = ["just", "brave", "defender"]; }, /more than 2 traits/);
  bad((r) => { r.ruler.martial = 11; }, /martial must be 1–10/);
  bad((r) => { r.commanders[1] = { generated: true, culture: "martian", martial: 5 }; }, /no names for culture martian/);
});

test("bad trait and name data are refused", () => {
  const bad = (change, message) => {
    const data = structuredClone(rules.data);
    change(data);
    assert.throws(() => buildRules(data), message);
  };
  bad((d) => { d.traits.traits.brave.excludes = ["nobody"]; }, /excludes unknown trait/);
  bad((d) => { d.traits.generation.age = [50, 22]; }, /generation is missing or bad/);
  bad((d) => { d.names.cultures.rus.given = []; }, /names\.json rus/);
});
