// What realms lack and have plenty of (M10, D-145): the same as realm_profiles in tools/maplib.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createEngine, landProfile, realmProfile } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";

const { rules, world } = await loadWorld("europe", "1200");
const engine = createEngine(rules, { world });

test("realm profiles match tools/maplib.py on Europe 1200", () => {
  const out = spawnSync("python3", ["-c", [
    "import sys, json; sys.path.insert(0, 'tools')",
    "from maplib import load_json, realm_profiles, home_terrain_fit",
    "m, s = load_json('map/europe/map.json'), load_json('map/europe/scenario-1200.json')",
    "p = realm_profiles(m, s)",
    "print(json.dumps({r: {'fit': home_terrain_fit(m, s, r), **{k: v[k] for k in ('relative', 'deficits', 'surpluses', 'terrain', 'climate')}} for r, v in p.items()}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const py = JSON.parse(out.stdout);
  const s = engine.createGame({ gameSeed: 1, players: [{ id: "p1", realmId: Object.keys(py)[0] }] });
  for (const [r, want] of Object.entries(py)) {
    const got = realmProfile(rules, world, s, r);
    for (const [res, v] of Object.entries(want.relative)) assert.ok(Math.abs(got.relative[res] - v) <= 0.0051, `${r} ${res}: ${got.relative[res]} vs ${v}`);
    assert.deepEqual([got.deficits, got.surpluses], [want.deficits, want.surpluses], r);
    const land = landProfile(rules, world, s, r);
    for (const [cls, v] of Object.entries(want.fit)) assert.ok(Math.abs(land.fit[cls] - v) <= 0.0051, `${r} ${cls}: ${land.fit[cls]} vs ${v}`);
    assert.deepEqual([Object.keys(land.fit).length, land.terrain, land.climate], [Object.keys(want.fit).length, want.terrain, want.climate], r);
  }
});

test("a profile follows the land a realm holds now; without land there is none", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "p1", realmId: "france" }] }));
  const before = realmProfile(rules, world, s, "france").relative.iron;
  for (const p of Object.values(s.provinces)) if (p.owner === "france") p.owner = "hre";
  assert.equal(realmProfile(rules, world, s, "france"), null);
  assert.equal(landProfile(rules, world, s, "france"), null);
  assert.equal(typeof before, "number");
});

test("the land profile: classes above and below 1, and passes and straits only while someone else holds the far side", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "p1", realmId: "france" }] }));
  for (const r of world.realmIds) {
    const land = landProfile(rules, world, s, r);
    assert.ok(land.favours.every((c, i, a) => land.fit[c] > 1 && (!i || land.fit[c] <= land.fit[a[i - 1]])), r);
    assert.ok(land.hinders.every((c, i, a) => land.fit[c] < 1 && (!i || land.fit[c] >= land.fit[a[i - 1]])), r);
    for (const c of land.chokepoints) {
      assert.deepEqual([s.provinces[c.pid].owner, s.provinces[c.to].owner], [r, c.owner]);
      assert.notEqual(c.owner, r);
      assert.ok(world.provinces[c.pid].neighbors.some((n) => n.id === c.to && n.link === c.link && n.link !== "land"));
    }
  }
  const [realm, c] = world.realmIds.map((r) => [r, landProfile(rules, world, s, r).chokepoints[0]]).find(([, x]) => x);
  s.provinces[c.to].owner = realm;
  assert.ok(!landProfile(rules, world, s, realm).chokepoints.some((x) => x.pid === c.pid && x.to === c.to));
});
