// Makes a paper map into a playable one (D-281): writes map/<id>/map.json and scenario-equal.json, then has the
// Python tools draw the roads, the ports, the coast roads and the land picture, and check it all.
//
//   node tools/random_map/make_map.js --number 81 --id random_14 --name "Random map 14 (trial)"
//
// Needs numpy, scipy and Pillow, like those tools; --python says which Python has them. About a minute.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { finishMap } from "./finish.js";
import { makePaperMap } from "./paperMap.js";

const ROOT = new URL("../../", import.meta.url), read = (path) => JSON.parse(readFileSync(new URL(path, ROOT), "utf8"));
const option = (name, or) => { const i = process.argv.indexOf(name); return i < 0 ? or : process.argv[i + 1]; };
const number = Number(option("--number")), id = option("--id"), name = option("--name", id), python = option("--python", "python3");
if (!Number.isInteger(number) || !/^random_\w+$/.test(id ?? "")) throw new Error("usage: make_map.js --number <seed> --id random_<n> [--name <name>] [--python <path>]");

const recipe = read("tools/random_map/recipe.json"), paper = makePaperMap(number, recipe, read("engine/data/terrain.json"), { rivers: true });
if (paper.failed || !paper.fair) throw new Error(`map ${number} is not fair: ${paper.failed ?? paper.report.filter((r) => !r.ok).map((r) => `${r.id} ${r.value}`).join(", ")}`);
const europe = read("map/europe_full/map.json"), like = read("map/europe_full/scenario-1200.json");
const { map, scenario, tangled } = finishMap(paper, recipe, read("tools/random_map/names.json"), { id, name, characters: read("engine/data/names.json"), taken: europe.provinces.flatMap((p) => [p.name, p.seat ?? ""]) });
if (tangled) throw new Error(`${tangled} stretches of border cut through each other`);
const { asymmetry } = like.diplomacy;
Object.assign(scenario, {
  defaults: like.defaults, victory: like.victory, startingWars: [],
  minors: { behavior: like.minors.behavior, garrisons: { default: like.minors.garrisons.default } },
  diplomacy: { maxAllianceSize: recipe.scenario.allianceSize, startingAlliances: [], affinities: [], asymmetry },
});

const dir = new URL(`map/${id}/`, ROOT), write = (file, data) => writeFileSync(new URL(file, dir), `${JSON.stringify(data, null, 1)}\n`);
mkdirSync(dir, { recursive: true });
if (!existsSync(new URL("routes_src.json", dir))) write("routes_src.json", { schemaVersion: 1, notes: "Routes drawn by hand in the route editor (map.html, D-278).", roads: {}, lanes: {}, shores: {} });
write("map.json", map);
write("scenario-equal.json", scenario);
for (const tool of ["build_ways.py", "build_shores.py", "build_land.py"]) execFileSync(python, [`tools/${tool}`, id, "--write"], { cwd: ROOT, stdio: "inherit" });
execFileSync(process.execPath, ["tools/build_rivers.js", id], { cwd: ROOT, stdio: "inherit" });
execFileSync(python, ["tools/validate_map.py", id], { cwd: ROOT, stdio: "inherit" });
