#!/usr/bin/env node
// Levy cost and winter loss targets (GDD §22) in Node: node tools/season_sim.js [mapId] [scenarioId]
// The browser version is the second table of tools/simulator.html.

import { loadRules, readJson } from "../host/loadRules.js";
import { loadWorld } from "../host/loadGame.js";
import { runSeasonTargets } from "./seasonTargets.js";

const [mapId = "europe", scenarioId = "1200"] = process.argv.slice(2);
const rules = await loadRules();
const [{ world }, targets] = await Promise.all([loadWorld(mapId, scenarioId, { rules }), readJson(new URL("../engine/data/balance_targets.json", import.meta.url))]);
const results = runSeasonTargets(rules, targets, world);
const pct = (n) => `${n.toFixed(0)}%`;
const line = (d) => Object.entries(d).map(([s, v]) => `${s} ${pct(v.median)} (${pct(v.min)}–${pct(v.max)})`).join(", ");
for (const r of results) {
  console.log(`${r.ok ? "✅" : "❌"} ${r.id}  ${pct(r.value).padStart(4)}  [${r.min}–${r.max}%]  ${r.why}`);
  if (r.detail) console.log(`       production lost: ${line(r.detail)}\n       with the grain they eat: ${line(r.withGrain)}`);
}
const bad = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad}/${results.length} season targets met`);
process.exit(bad ? 1 : 0);
