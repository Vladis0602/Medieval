#!/usr/bin/env node
// Bot-vs-bot balance report (GDD §22, D-160): node tools/bot_games.js [mapId] [scenarioId] [--games 100] [--from 1] [--pace swift] [--years 1] [--write] [--keep file.jsonl] [--deal-works]
//   Plays the matches on all processor cores (a minute or more per match and core) and prints the report;
//   --write puts it in docs/maps/<mapId>/<scenarioId>-bots.md. With --keep every finished match is
//   added to a file, and matches already in it aren't played again: delete it after changing the game.
//   --deal-works deals the kinds of Great Works anew in every match, to compare them (greatWorksCheck.js).

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { loadRules, readJson } from "../host/loadRules.js";
import { loadWorld } from "../host/loadGame.js";
import { dealWorks, withDummy, worksReport } from "./greatWorksCheck.js";
import { botGamesReport, checkBotGames, playBotGame } from "./botGames.js";

const load = async (mapId, scenarioId) => loadWorld(mapId, scenarioId, { rules: await loadRules() });

async function work({ mapId, scenarioId, pace, years, deal }) {
  const loaded = await load(mapId, scenarioId), { world } = loaded;
  const rules = deal ? withDummy(loaded.rules) : loaded.rules;
  parentPort.on("message", (seed) => {
    if (seed === null) return parentPort.close();
    const { state: _, ...game } = playBotGame(rules, deal ? dealWorks(rules, world, seed) : world, seed, pace, years);
    return parentPort.postMessage(game);
  });
  parentPort.postMessage(null); // ready
}

/** @param {number[]} seeds @returns {Promise<any[]>} the finished matches, in any order */
function playAll(seeds, where, onGame) {
  const queue = [...seeds];
  const worker = () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: where });
    w.on("message", (game) => { if (game) onGame(game); w.postMessage(queue.shift() ?? null); });
    w.on("error", fail);
    w.on("exit", done);
  });
  return Promise.all(Array.from({ length: Math.min(availableParallelism(), seeds.length) }, worker));
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args.splice(i, 2)[1]; };
  const [count, from, keep] = [Number(option("--games", 100)), Number(option("--from", 1)), option("--keep", null)];
  const pace = option("--pace", undefined);
  const years = Number(option("--years", 0)) || undefined;
  const write = args.includes("--write"), deal = args.includes("--deal-works");
  const [mapId = "europe_full", scenarioId = "1200"] = args.filter((a) => !a.startsWith("--"));
  const wanted = Array.from({ length: count }, (_, i) => from + i);
  const games = keep && existsSync(keep) ? readFileSync(keep, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((g) => wanted.includes(g.seed)) : [];
  const reused = games.length; // from a run that was cut short, or by mistake from an older game
  const missing = wanted.filter((s) => !games.some((g) => g.seed === s));
  await playAll(missing, { mapId, scenarioId, pace, years, deal }, (g) => {
    games.push(g);
    if (keep) appendFileSync(keep, `${JSON.stringify(g)}\n`);
    process.stderr.write(`${games.length}/${count} seed ${g.seed}: ${g.winners.join("+")} (${g.reason}, day ${g.day})\n`);
  });
  games.sort((a, b) => a.seed - b.seed);
  const [{ world }, targets] = await Promise.all([load(mapId, scenarioId), readJson(new URL("../engine/data/balance_targets.json", import.meta.url))]);
  const report = botGamesReport(games, targets, world);
  if (write && (pace || years || deal)) throw new Error("the report in docs is for the usual pace and length: leave out --pace, --years and --deal-works, or --write");
  if (write) writeFileSync(fileURLToPath(new URL(`../docs/maps/${mapId}/${scenarioId}-bots.md`, import.meta.url)), report);
  console.log(report);
  if (deal) console.log(worksReport(games));
  const checks = checkBotGames(games, targets);
  if (reused) console.log(`WARNING: ${reused} of ${games.length} matches were not played now but taken from ${keep}. Only right if the game hasn't changed since.`);
  console.log(`${checks.filter((c) => c.ok).length}/${checks.length} bot game targets met`);
}

await (isMainThread ? main() : work(workerData));
