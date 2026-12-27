// The siege timing targets (GDD §22, D-127) with the real engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../../host/loadRules.js";
import { loadWorld } from "../../host/loadGame.js";
import { runSiegeTargets } from "../../tools/siegeTargets.js";
import { rules } from "../helpers.js";

const targets = await readJson(new URL("../../engine/data/balance_targets.json", import.meta.url));
const { world } = await loadWorld("europe_full", "1200", { rules });

test("all siege targets pass on All Europe; a Granary holds out longer", () => {
  const res = runSiegeTargets(rules, targets, world);
  assert.ok(res.length >= 3);
  assert.deepEqual(res.filter((r) => !r.ok).map((r) => `${r.id} ${r.status} (${r.value})`), []);
  const v = Object.fromEntries(res.map((r) => [r.id, r.value]));
  const { buildings, fortLevels } = { ...rules, buildings: rules.buildings.buildings };
  assert.ok(Math.abs(v.B2 - v.B1 - fortLevels[2].foodDays * buildings.granary.effects.fortFoodPct) < 0.05);
});

test("the check notices a change: starving that takes twice as long is too slow", () => {
  const slow = structuredClone(rules);
  slow.buildings.fortifications.starvingLossPctPerHour /= 4;
  assert.equal(runSiegeTargets(slow, targets, world).find((r) => r.id === "B1").status, "too high");
});
