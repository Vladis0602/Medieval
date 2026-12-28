// The levy cost and winter loss targets (GDD §22, D-119) with the real engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../../host/loadRules.js";
import { loadWorld } from "../../host/loadGame.js";
import { median } from "../../tools/balance.js";
import { levySeasonCost, runSeasonTargets, weatherLoss } from "../../tools/seasonTargets.js";
import { rules } from "../helpers.js";

const targets = await readJson(new URL("../../engine/data/balance_targets.json", import.meta.url));
const { world } = await loadWorld("europe_full", "1200", { rules });

test("all levy and season targets pass on All Europe", () => {
  const res = runSeasonTargets(rules, targets, world);
  assert.ok(res.length >= 6);
  assert.deepEqual(res.filter((r) => !r.ok).map((r) => `${r.id} ${r.status} (${r.value})`), []);
  for (const r of res.filter((x) => x.withGrain)) for (const s of r.seasons) assert.ok(r.withGrain[s].median > r.detail[s].median);
});

test("the check notices a change: twice the penalty costs too much, no penalty costs almost nothing", () => {
  const harsher = structuredClone(rules);
  Object.assign(harsher.data.economy.levies.whileRaised.productionPct, { gold: 0.8, grain: 0.8 });
  const { max } = targets.seasonTargets.find((t) => t.id === "L1");
  const lost = (r) => Object.values(Object.values(levySeasonCost(r, world, { seasons: 1 }))[0]).map((c) => c.lost);
  assert.ok(median(lost(harsher)) > max);
  const free = structuredClone(rules);
  Object.assign(free.data.economy.levies.whileRaised, { productionPct: { gold: 0, grain: 0 }, morale: 0 });
  for (const n of lost(free)) assert.ok(Math.abs(n) < 1, `${n}`);
});

test("weather loss compounds hour by hour", () => {
  const week = weatherLoss(rules, { terrain: "hills", climate: "continental", season: "winter", forDays: 7 });
  const two = weatherLoss(rules, { terrain: "hills", climate: "continental", season: "winter", forDays: 14 });
  assert.ok(Math.abs(two - 100 * (1 - (1 - week / 100) ** 2)) < 1e-9);
});
