// Save migrations (CLAUDE.md rule 11): an older state is brought up to SCHEMA_VERSION.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migrate, MIGRATIONS } from "../../storage/migrations/index.js";
import { createEngine, SCHEMA_VERSION, hours } from "../../engine/index.js";
import { rules, testSetup } from "../helpers.js";

const engine = createEngine(rules);

/** A v1 state as M1/M2 created it (no relations). */
function v1State() {
  const { relations, ...rest } = engine.createState(testSetup);
  return { ...rest, schemaVersion: 1 };
}

test("there is a migration step for every older version", () => {
  for (let v = 1; v < SCHEMA_VERSION; v++) assert.equal(typeof MIGRATIONS[v], "function", `missing v${v} → v${v + 1}`);
});

test("v1 → v2 adds relations (everyone at peace) and the engine accepts the result", () => {
  const old = v1State();
  const s = migrate(old);
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(s.relations, {});
  assert.equal(old.schemaVersion, 1, "input unchanged");
  assert.deepEqual(s, engine.createState(testSetup), "same as a fresh v2 state");
  assert.equal(engine.advanceTo(s, hours(1)).tick, 6);
  assert.throws(() => engine.advanceTo(old, hours(1)), /migrate it first/);
});

test("current states pass through; unknown versions are refused", () => {
  const s = engine.createState(testSetup);
  assert.deepEqual(migrate(s), s);
  assert.throws(() => migrate({ ...s, schemaVersion: SCHEMA_VERSION + 1 }), /newer than this game/);
  assert.throws(() => migrate({ ...s, schemaVersion: 0 }), /no valid schemaVersion/);
  assert.throws(() => migrate({}), /no valid schemaVersion/);
});
