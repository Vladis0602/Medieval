// tools/import_regions.py: the real regional units import (D-080). Runs on a small made-up GeoJSON in a
// temp folder (no download): units cut to the frame, tiny and outside pieces dropped, hand assignments
// kept (and dropped when their unit is gone), one unit per line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TOOL = join(ROOT, "tools", "import_regions.py");
const PYTHON = process.platform === "win32" ? "py" : "python3";

const frame = { lonMin: 0.0, lonMax: 10.0, latMin: 40.0, latMax: 50.0, pixelDeg: 0.05 };
const square = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const unit = (code, name, admin, coordinates, type = "Polygon") =>
  ({ type: "Feature", properties: { adm1_code: code, name, admin }, geometry: { type, coordinates } });
const geo = {
  type: "FeatureCollection",
  features: [
    unit("AAA-1", "West", "Aland", [square(-2, 41, 6, 4)]),                 // crosses the frame edge: cut at lon 0
    unit("AAA-2", "East", "Aland", [[square(4, 41, 3, 4)], [square(6, 48, 0.02, 0.02)]], "MultiPolygon"), // + an islet (dropped)
    unit("BBB-1", "Far", "Bland", [square(30, 45, 2, 2)]),                  // outside the frame
    { type: "Feature", properties: { adm1_code: "CCC-1" }, geometry: null }, // no geometry
  ],
};
const oldFile = { schemaVersion: 1, assign: { "AAA-2": "prov_x", "ZZZ-9": ["prov_x", "prov_y"] }, regions: {} };

async function run(args) {
  const dir = await mkdtemp(join(tmpdir(), "regions-"));
  try {
    await mkdir(join(dir, "map", "t"), { recursive: true });
    await writeFile(join(dir, "map", "t", "shapes_src.json"), JSON.stringify({ frame }));
    await writeFile(join(dir, "map", "t", "regions_src.json"), JSON.stringify(oldFile));
    await writeFile(join(dir, "units.geojson"), JSON.stringify(geo));
    const r = spawnSync(PYTHON, [TOOL, "t", "--source", "units.geojson", ...args], { cwd: dir, encoding: "utf8" });
    return { ...r, text: await readFile(join(dir, "map", "t", "regions_src.json"), "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("import_regions: without --write it changes nothing", async () => {
  const r = await run([]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 units/);
  assert.match(r.stdout, /ZZZ-9/, "reports assignments whose unit is gone");
  assert.deepEqual(JSON.parse(r.text), oldFile);
});

test("import_regions --write: units cut to the frame, islets dropped, assignments kept, one unit per line", async () => {
  const r = await run(["--write"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.text);
  assert.deepEqual(Object.keys(out.regions), ["AAA-1", "AAA-2"]);
  assert.deepEqual(out.regions["AAA-1"], { name: "West", country: "Aland", rings: [[[0.0, 41.0], [4.0, 41.0], [4.0, 45.0], [0.0, 45.0]]] });
  assert.equal(out.regions["AAA-2"].rings.length, 1, "the islet is too small");
  assert.deepEqual(out.assign, { "AAA-2": "prov_x" }, "kept; the one for a vanished unit is dropped");
  assert.equal(out.source.tool, "tools/import_regions.py");
  const lines = r.text.split("\n");
  assert.ok(lines.some((l) => l.startsWith('  "AAA-1": {')) && lines.some((l) => l.startsWith('  "AAA-2": {')), "one unit per line");
  assert.ok(r.text.endsWith("}\n"));
});
