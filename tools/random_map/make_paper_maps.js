// Round 1 of the random maps (docs/RANDOM_MAPS_PLAN.md, D-279): makes many paper maps, keeps those that are fair
// in every measure, and writes a page with the best of each kind of land.
//
//   node tools/random_map/make_paper_maps.js [--maps 300] [--show 12] [--from 1]
//
// Writes docs/random_maps/paper-maps.html. The same numbers always give the same maps.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { ICONS } from "../../ui/parts/icons.js";
import { makePaperMap } from "./paperMap.js";
import { outlines } from "./outlines.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const recipe = JSON.parse(read("recipe.json")), terrain = JSON.parse(read("../../engine/data/terrain.json"));

/** What the page needs of a map, and no more. */
function forPage(m) {
  const { columns } = m.size, spot = (c) => [(c % columns) + 0.5, Math.floor(c / columns) + 0.5], shapes = outlines(m);
  return {
    number: m.number, kind: m.kind, report: m.report, outline: shapes,
    towns: m.towns.map(spot), owner: m.owner, capitals: m.capitals, terrain: m.provinces.map((p) => p.terrain), resource: m.provinces.map((p) => p.resource),
    straits: m.links.filter((l) => l.kind === "strait").map((l) => [l.a, l.b]),
    realms: m.places.map((p, r) => ({ lacks: m.realms[r].lacks, twice: m.hand[r].twice, independents: p.independents, rivals: p.rivals, coastal: p.coastal, first: p.share, easy: p.easy, joints: p.joints, worth: m.realms[r].worth })),
  };
}

/** The best of each kind in turn: those whose land suits itself best (mountains high up, marsh low down). */
function choose(maps, show) {
  const lists = recipe.land.kinds.map((kind) => maps.filter((m) => m.fair && m.kind === kind).sort((a, b) => a.looks - b.looks)), out = [];
  while (out.length < show && lists.some((l) => l.length)) for (const l of lists) if (l.length && out.length < show) out.push(l.shift());
  return out.sort((a, b) => recipe.land.kinds.indexOf(a.kind) - recipe.land.kinds.indexOf(b.kind) || a.number - b.number);
}

/** What a worker hands back: a fair map ready for the page. */
const summary = (m) => ({ number: m.number, kind: m.kind, failed: m.failed, fair: m.fair, looks: m.looks, report: m.report, page: m.fair ? forPage(m) : null });

async function main() {
  const option = (name, or) => { const i = process.argv.indexOf(name); return i < 0 ? or : Number(process.argv[i + 1]); };
  const count = option("--maps", 300), show = option("--show", 12), from = option("--from", 1);
  const waiting = Array.from({ length: count }, (_, i) => from + i), maps = [];
  await Promise.all(Array.from({ length: Math.min(count, availableParallelism()) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { paperMaps: true } });
    const next = () => { if (waiting.length) worker.postMessage(waiting.shift()); else { worker.terminate(); done(); } };
    worker.on("message", (m) => { maps.push(m); if (maps.length % 50 === 0) process.stderr.write(`${maps.length}/${count}\n`); next(); });
    worker.on("error", fail);
    next();
  })));
  const best = choose(maps, show), broken = {};
  for (const m of maps) for (const id of m.failed ? [m.failed] : m.report.filter((r) => !r.ok).map((r) => r.id)) broken[id] = (broken[id] ?? 0) + 1;
  const fair = maps.filter((m) => m.fair).length;
  const data = { made: count, fair, columns: recipe.size.columns, rows: recipe.size.rows, firstName: option("--name", 1), maps: best.map((m) => m.page) };
  const page = read("paper_page.html").replace("<!--SPRITE-->", () => `<svg width="0" height="0"><defs>${[...recipe.resources, ...Object.keys(terrain.production.multiplier)].map((n) => `<symbol id="i-${n}" viewBox="0 0 24 24">${ICONS[n]}</symbol>`).join("")}</defs></svg>`).replace("/*DATA*/null", () => JSON.stringify(data));
  mkdirSync(new URL("../../docs/random_maps/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../../docs/random_maps/paper-maps.html", import.meta.url), page);
  console.log(`${count} maps made, ${fair} fair in every measure. Shown: ${best.map((m) => m.number).join(", ")}`);
  console.log("Rejected for (a map can have several reasons):", broken);
}

if (isMainThread) await main();
else if (workerData?.paperMaps) parentPort.on("message", (n) => parentPort.postMessage(summary(makePaperMap(n, recipe, terrain))));
