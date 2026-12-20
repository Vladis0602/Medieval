// tools/import_coast.py: the real coastline import. Runs on a small made-up GeoJSON in a temp
// folder (no download): cut to the frame, small islands dropped, polygons named, file format kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSrc, formatSrc } from "../../tools/shapes/editModel.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TOOL = join(ROOT, "tools", "import_coast.py");
const PYTHON = process.platform === "win32" ? "py" : "python3";

const frame = { lonMin: 0.0, lonMax: 10.0, latMin: 40.0, latMax: 50.0, pixelDeg: 0.05 };
const src = {
  schemaVersion: 1, notes: "test", frame,
  land: { mainland: [[0.0, 40.0], [10.0, 40.0], [10.0, 45.0], [0.0, 45.0]], bigisle: [[5.0, 47.0], [6.0, 47.0], [6.0, 48.0], [5.0, 48.0]] },
  extraSeeds: { prov_a: [] },
  offMap: { east: [[9.5, 44.0]] },
};
const provinces = [
  { id: "prov_a", lon: 2.0, lat: 42.0 },
  { id: "prov_b", lon: 8.0, lat: 48.5 },
];
const square = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const geo = {
  type: "FeatureCollection",
  features: [
    // a continent much larger than the frame, with a wiggly northern coast (simplified away)
    { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-5, 30], [15, 30], [15, 44], [10, 44], [5, 44.001], [-5, 44], [-5, 30]]] } },
    { type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: [
      [square(5.2, 47.2, 0.5, 0.5)],      // ~1,400 km²: keeps the old name "bigisle" (its middle is inside)
      [square(7.5, 48.3, 0.3, 0.2)],      // ~370 km²: a new island near prov_b
      [square(2.0, 48.0, 0.05, 0.05)],    // ~20 km²: too small
      [square(30.0, 45.0, 2.0, 2.0)],     // outside the frame
    ] } },
  ],
};

async function run(args) {
  const dir = await mkdtemp(join(tmpdir(), "coast-"));
  try {
    await mkdir(join(dir, "map", "t"), { recursive: true });
    await writeFile(join(dir, "map", "t", "shapes_src.json"), formatSrc(src));
    await writeFile(join(dir, "map", "t", "map.json"), JSON.stringify({ provinces }));
    await writeFile(join(dir, "land.geojson"), JSON.stringify(geo));
    const r = spawnSync(PYTHON, [TOOL, "t", "--source", "land.geojson", ...args], { cwd: dir, encoding: "utf8" });
    return { ...r, text: await readFile(join(dir, "map", "t", "shapes_src.json"), "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("import_coast: without --write it changes nothing", async () => {
  const r = await run([]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /3 land polygons/);
  assert.equal(r.text, formatSrc(src));
});

test("import_coast --write: land cut to the frame, small islands dropped, names kept, same file format", async () => {
  const r = await run(["--write", "--min-island-km2", "100"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.text);
  assert.deepEqual(Object.keys(out.land), ["mainland", "bigisle", "isle_b"]);
  assert.deepEqual(out.land.mainland, [[0.0, 40.0], [10.0, 40.0], [10.0, 44.0], [0.0, 44.0]], "cut to the frame; the tiny wiggle simplified away");
  assert.equal(out.land.bigisle.length, 4);
  assert.deepEqual(out.extraSeeds, src.extraSeeds);
  assert.deepEqual(out.offMap, src.offMap);
  assert.equal(out.coastSource.tool, "tools/import_coast.py");
  assert.equal(out.coastSource.minIslandKm2, 100);
  assert.equal(r.text, formatSrc(out), "written exactly as the editor and the helper write it");
  assert.deepEqual(checkSrc(out, { provinceIds: provinces.map((p) => p.id), frame }), []);
});
