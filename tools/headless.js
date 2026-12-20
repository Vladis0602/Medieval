#!/usr/bin/env node
// Headless empty game in Node: node tools/headless.js [days] [seed]
// Runs the engine through the local host for `days` game days (default 28 = one match year) and
// checks that frame-by-frame play and a single catch-up jump end in the same state.
// The browser version is tools/headless.html; both must print the same fingerprint.

import { loadRules } from "../host/loadRules.js";
import { runEmptyGame } from "../host/headless.js";

const days = Number(process.argv[2] ?? 28);
const seedArg = process.argv[3] ?? "1";
const gameSeed = /^\d+$/.test(seedArg) ? Number(seedArg) : seedArg;

const rules = await loadRules();
const r = runEmptyGame(rules, { days, gameSeed });
console.log(`Empty game: ${r.days} game days, seed ${r.gameSeed}, speed x${r.speed}`);
console.log(`  frames ${r.frames}, economy ticks ${r.ticks} (expected ${r.expectedTicks}), events ${r.events}`);
console.log(`  fingerprint frame-by-frame ${r.fingerprintStepped}`);
console.log(`  fingerprint one jump       ${r.fingerprintJumped}`);
console.log(`  ${r.match ? "OK" : "MISMATCH"} in ${r.elapsedMs} ms`);
process.exit(r.match ? 0 : 1);
