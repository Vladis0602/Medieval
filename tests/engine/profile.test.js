// What realms lack and have plenty of (M10, D-145): the same as realm_profiles in tools/maplib.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createEngine, realmProfile } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";

const { rules, world } = await loadWorld("europe", "1200");
const engine = createEngine(rules, { world });

test("realm profiles match tools/maplib.py on Europe 1200", () => {
  const out = spawnSync("python3", ["-c", [
    "import sys, json; sys.path.insert(0, 'tools')",
    "from maplib import load_json, realm_profiles",
    "p = realm_profiles(load_json('map/europe/map.json'), load_json('map/europe/scenario-1200.json'))",
    "print(json.dumps({r: {k: v[k] for k in ('relative', 'deficits', 'surpluses')} for r, v in p.items()}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const py = JSON.parse(out.stdout);
  const s = engine.createGame({ gameSeed: 1, players: [{ id: "p1", realmId: Object.keys(py)[0] }] });
  for (const [r, want] of Object.entries(py)) {
    const got = realmProfile(rules, world, s, r);
    for (const [res, v] of Object.entries(want.relative)) assert.ok(Math.abs(got.relative[res] - v) <= 0.0051, `${r} ${res}: ${got.relative[res]} vs ${v}`);
    assert.deepEqual([got.deficits, got.surpluses], [want.deficits, want.surpluses], r);
  }
});

test("a profile follows the land a realm holds now; without land there is none", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "p1", realmId: "france" }] }));
  const before = realmProfile(rules, world, s, "france").relative.iron;
  for (const p of Object.values(s.provinces)) if (p.owner === "france") p.owner = "hre";
  assert.equal(realmProfile(rules, world, s, "france"), null);
  assert.equal(typeof before, "number");
});
