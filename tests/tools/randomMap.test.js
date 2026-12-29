// The paper maps of the random map generator (D-279): the same seed gives the same map, and a map called fair is
// checked here with the engine's own numbers, not with the generator's.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baseProduction } from "../../engine/economy.js";
import { realmProfile } from "../../engine/profile.js";
import { loadRules } from "../../host/loadRules.js";
import { neighboursOf, pieces, spread } from "../../tools/random_map/grid.js";
import { emptyLand, firstComers, gifts, unfairPlaces } from "../../tools/random_map/fairness.js";
import { outlines } from "../../tools/random_map/outlines.js";
import { makePaperMap } from "../../tools/random_map/paperMap.js";

const recipe = JSON.parse(readFileSync(new URL("../../tools/random_map/recipe.json", import.meta.url), "utf8"));
const rules = await loadRules();
const quick = { ...recipe, starts: { ...recipe.starts, steps: 3000 }, dealing: { ...recipe.dealing, steps: 4000 } };

const maps = [13, 26, 48].map((n) => makePaperMap(n, recipe, rules.terrain)); // fair ones, one of each kind

test("the three maps checked here are fair, one of each kind", () => {
  for (const m of maps) assert.ok(m.fair, `${m.number}: ${m.failed ?? m.report.filter((r) => !r.ok).map((r) => r.id)}`);
  assert.equal(new Set(maps.map((m) => m.kind)).size, 3);
});

test("the same number gives the same map, another number another one", () => {
  const made = (n) => JSON.stringify(makePaperMap(n, quick, rules.terrain));
  assert.equal(made(1), made(1));
  assert.notEqual(made(1), made(4));
});

test("a map without room or in the wrong shape says why", () => {
  const failed = Array.from({ length: 8 }, (_, i) => makePaperMap(3 * i + 2, { ...quick, starts: { steps: 0, tries: 1 }, dealing: { ...quick.dealing, steps: 0 } }, rules.terrain)).filter((m) => m.failed);
  assert.ok(failed.length > 0);
  for (const m of failed) assert.match(m.failed, /not two lands|not connected|no room/);
});

test("ten realms of five connected provinces, one capital each, and 25 independent ones", () => {
  for (const m of maps) {
    assert.equal(m.owner.length, 75);
    assert.equal(m.owner.filter((o) => o < 0).length, 25);
    m.groups.forEach((g, r) => {
      assert.equal(new Set(g).size, 5);
      assert.ok(g.includes(m.capitals[r]) && g.every((p) => m.owner[p] === r));
      const seen = new Set([g[0]]);
      for (const p of seen) for (const l of m.links) if (l.kind === "land" && (l.a === p || l.b === p)) { const to = l.a === p ? l.b : l.a; if (g.includes(to)) seen.add(to); }
      assert.equal(seen.size, 5, `realm ${r} of map ${m.number} is in pieces`);
    });
  }
});

test("every province is one piece of land with its town in it", () => {
  for (const m of maps) {
    const beside = neighboursOf(m.size);
    m.towns.forEach((t, p) => {
      assert.equal(m.cells[t], p);
      assert.equal(pieces(beside, (c) => m.cells[c] === p).length, 1);
    });
  }
});

test("a fair map keeps the resource rule by the engine's own profile (GDD §18a)", () => {
  for (const m of maps) {
    const ids = m.provinces.map((_, i) => `prov_${i}`);
    const world = { provinceIds: ids, provinces: Object.fromEntries(m.provinces.map((p, i) => [ids[i], p])), scenario: { diplomacy: {} } };
    const state = { provinces: Object.fromEntries(m.owner.map((o, i) => [ids[i], { owner: `r${o}` }])) };
    const profiles = m.groups.map((_, r) => realmProfile(rules, world, state, `r${r}`));
    profiles.forEach((p, r) => {
      assert.deepEqual(p.deficits, [m.hand[r].missing]);
      assert.ok(p.surpluses.length >= 1 && p.surpluses.length <= 3);
      assert.ok(profiles.filter((q, k) => k !== r && q.surpluses.includes(p.deficits[0])).length >= 2, "two realms can sell it");
      const goods = m.groups[r].map((i) => m.provinces[i].resource);
      assert.equal(new Set(goods).size, 4);
      assert.ok(!goods.includes(m.hand[r].missing) && goods.filter((g) => g === m.hand[r].twice).length === 2);
    });
    for (const p of m.provinces) {
      assert.ok(rules.terrain.production.allowedMainResource[p.terrain].includes(p.resource));
      assert.ok(baseProduction(rules.terrain, p).gold > 0);
    }
  }
});

const row = (n) => Array.from({ length: n }, (_, i) => [i - 1, i + 1].filter((k) => k >= 0 && k < n).map((to) => ({ to, border: 100, kind: "land" })));

test("independent land: the largest group, groups only one realm touches, and who gets there first", () => {
  assert.equal(emptyLand({ near: row(6) }, [0, -1, -1, 1, -1, 1]), 2);
  assert.equal(gifts({ near: row(7) }, [0, -1, 0, -1, 1, -1, -1]), 3, "one inside realm 0, two in the corner behind realm 1");
  assert.deepEqual(firstComers({ near: row(7) }, [0, -1, -1, -1, 1, -1, -1], 2), [{ easy: 1, alone: 1, share: 1.5 }, { easy: 3, alone: 3, share: 3.5 }]);
  assert.deepEqual(firstComers({ near: row(4) }, [0, -1, -1, 1], 2), [{ easy: 1, alone: 0, share: 1 }, { easy: 1, alone: 0, share: 1 }], "the other is one step behind");
});

test("no realm of a fair map has a corner to itself or is a snake", () => {
  for (const m of maps) for (const p of m.places) {
    assert.ok(p.easy <= 2 && p.alone <= 1 && p.share >= 1.5 && p.share <= 3.5);
    assert.ok(p.joints >= 6 && p.heart >= 3 && p.pressed <= 2);
  }
});

test("unfair places cost more", () => {
  const fine = { independents: 3, rivals: 3, border: 100, coastal: 2, toRival: 400, spread: 500, easy: 1, alone: 0, share: 2.5, joints: 6, heart: 3, pressed: 1 }, all = [fine, { ...fine }];
  assert.ok(unfairPlaces(all, 3, 0, recipe.fair) < 1);
  for (const bad of [{ independents: 0 }, { rivals: 6 }, { border: 200 }, { coastal: 0 }, { toRival: 800 }, { easy: 4 }, { alone: 2 }, { share: 5 }, { joints: 4 }, { heart: 1 }, { pressed: 3 }]) assert.ok(unfairPlaces([fine, { ...fine, ...bad }], 3, 0, recipe.fair) > 1, JSON.stringify(bad));
  assert.ok(unfairPlaces(all, 9, 0, recipe.fair) > 1 && unfairPlaces(all, 3, 4, recipe.fair) > 1);
});

test("cells go to the nearest start, and outlines close round every province", () => {
  const size = { columns: 6, rows: 2 }, { owner } = spread(neighboursOf(size), [0, 5], () => 1);
  assert.deepEqual([...owner.slice(0, 6)], [0, 0, 0, 1, 1, 1]);
  const shapes = outlines(maps[0]);
  assert.equal(shapes.provinces.length, 75);
  for (const d of shapes.provinces) assert.match(d, /^(M[^MZ]+Z)+$/);
  assert.ok(shapes.coast.length > 100 && shapes.realms.length > 100);
});
