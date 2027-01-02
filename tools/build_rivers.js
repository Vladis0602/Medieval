// Works out the rivers of the maps as they are drawn (ui/map/crossRivers.js, D-309) and keeps them in
// map/<id>/rivers.json, so that the page needn't at every start (D-324). Run it after any change to a map.json:
//   node tools/build_rivers.js            all maps
//   node tools/build_rivers.js <id> ...   only these
// A test refuses an outdated file; the page would work the rivers out itself then, only slower.

import { readFileSync, writeFileSync } from "node:fs";
import { riversFile } from "../ui/map/crossRivers.js";
import { createMapModel } from "../ui/map/mapSvg.js";

const root = new URL("../map/", import.meta.url), read = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const asked = process.argv.slice(2), ids = asked.length ? asked : read("index.json").maps.map((m) => m.id);
for (const id of ids) {
  const file = riversFile(createMapModel(read(`${id}/map.json`)));
  writeFileSync(new URL(`${id}/rivers.json`, root), `{"key":"${file.key}","rivers":[\n${file.rivers.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`);
  console.log(`map/${id}/rivers.json: ${file.rivers.length} rivers`);
}
