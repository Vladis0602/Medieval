// The commander targets (GDD §22, D-134) with the real engine: appointed, marched and fought.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../../host/loadRules.js";
import { loadWorld } from "../../host/loadGame.js";
import { runCommanderTargets } from "../../tools/commanderTargets.js";
import { runAllTargets } from "../../tools/balance.js";
import { rules } from "../helpers.js";

const targets = await readJson(new URL("../../engine/data/balance_targets.json", import.meta.url));
const { world } = await loadWorld("europe_full", "1200", { rules });

test("all commander targets pass, and a battle in the game agrees with the combat formulas (C1)", () => {
  const res = runCommanderTargets(rules, targets, world);
  assert.deepEqual(res.map((r) => r.id), ["C3", "C4", "C5"]);
  assert.deepEqual(res.filter((r) => !r.ok).map((r) => `${r.id} ${r.status} (${r.value})`), []);
  const c1 = runAllTargets(rules, { ...targets, matchups: [], terrainTargets: [], otherTargets: targets.otherTargets.filter((t) => t.id === "C1") }).find((r) => r.id === "C1");
  assert.ok(Math.abs(res[0].value - c1.value) < 0.08, `${res[0].value} in the game, ${c1.value} in the formulas`);
});

test("the check notices a change: martial that counts for nothing, or for three times as much", () => {
  const with_ = (pct) => {
    const r = structuredClone(rules);
    r.combat.martialPctPerPointFromFive = pct;
    return Object.fromEntries(runCommanderTargets(r, { commanderTargets: targets.commanderTargets.map((t) => ({ ...t, seeds: 5 })) }, world).map((x) => [x.id, x.status]));
  };
  assert.deepEqual([with_(0).C3, with_(0).C4], ["too low", "too low"]);
  const strong = with_(3 * rules.combat.martialPctPerPointFromFive);
  assert.deepEqual([strong.C3, strong.C5], ["too high", "too high"]);
});
