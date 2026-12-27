// Shapes editor edit model: point edits on shapes_src.json and the save checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addSeed, checkSrc, getPoint, insertCoastPoint, movePoint, nearestCoastSegment, removePoint, round } from "../../tools/shapes/editModel.js";

const frame = { lonMin: 0, lonMax: 10, latMin: 40, latMax: 50, pixelDeg: 0.025 };
const ctx = { provinceIds: ["prov_a", "prov_b"], frame };
const base = () => ({
  schemaVersion: 1,
  notes: "test",
  frame: { ...frame },
  land: { mainland: [[1, 41], [9, 41], [9, 49], [1, 49]] },
  extraSeeds: { prov_a: [[2, 42]] },
  offMap: { east: [[8.5, 45]] },
});

test("a valid source has no problems", () => {
  assert.deepEqual(checkSrc(base(), ctx), []);
});

test("edits return a new source, rounded to 0.01°, and leave the old one alone", () => {
  const src = base();
  const moved = movePoint(src, { kind: "seed", owner: "prov_a", i: 0 }, [3.14159, 43.987]);
  assert.deepEqual(getPoint(moved, { kind: "seed", owner: "prov_a", i: 0 }), [3.14, 43.99]);
  assert.deepEqual(src.extraSeeds.prov_a[0], [2, 42]);
  assert.equal(moved.land, src.land, "untouched sections are shared, not copied");
  assert.equal(round(-0.001), 0);
  assert.ok(Object.is(round(-0.001), 0), "no -0 in the file");
});

test("channels (D-250) may be left out; a line of water needs two points", () => {
  const ctx = { provinceIds: ["prov_a", "prov_b"], frame: base().frame };
  const only = (channels) => checkSrc({ ...base(), channels }, ctx).filter((e) => e.includes("channels"));
  assert.deepEqual(only(undefined), []);
  assert.deepEqual(only({ strait: [[2, 42], [3, 43]] }), []);
  assert.equal(only({ strait: [[2, 42]] }).length, 1);
});

test("addSeed: a province without extra seeds gets a list; off-map groups too", () => {
  const { src, ref } = addSeed(base(), "seed", "prov_b", [5, 45]);
  assert.deepEqual(ref, { kind: "seed", owner: "prov_b", i: 0 });
  assert.deepEqual(src.extraSeeds.prov_b, [[5, 45]]);
  const off = addSeed(src, "offmap", "east", [8.8, 46]);
  assert.deepEqual(off.src.offMap.east, [[8.5, 45], [8.8, 46]]);
  assert.equal(off.ref.i, 1);
});

test("removePoint: a province's last extra seed removes its entry; limits hold", () => {
  const r = removePoint(base(), { kind: "seed", owner: "prov_a", i: 0 });
  assert.equal(r.error, null);
  assert.equal("prov_a" in r.src.extraSeeds, false);
  assert.match(removePoint(base(), { kind: "offmap", owner: "east", i: 0 }).error, /at least one seed/);
  const tri = { ...base(), land: { islet: [[1, 41], [2, 41], [1, 42]] } };
  assert.match(removePoint(tri, { kind: "coast", owner: "islet", i: 0 }).error, /at least 3 points/);
  const four = removePoint(base(), { kind: "coast", owner: "mainland", i: 2 });
  assert.deepEqual(four.src.land.mainland, [[1, 41], [9, 41], [1, 49]]);
  assert.match(removePoint(base(), { kind: "seed", owner: "prov_b", i: 0 }).error, /No such point/);
});

test("nearestCoastSegment and insertCoastPoint add a vertex on the closest edge", () => {
  const kx = Math.cos((45 * Math.PI) / 180);
  const near = nearestCoastSegment(base(), [5, 41.3], kx);
  assert.equal(near.owner, "mainland");
  assert.equal(near.after, 0); // the bottom edge, (1,41) → (9,41)
  assert.ok(Math.abs(near.at[0] - 5) < 1e-9 && Math.abs(near.at[1] - 41) < 1e-9);
  const { src, ref } = insertCoastPoint(base(), near.owner, near.after, near.at);
  assert.deepEqual(src.land.mainland, [[1, 41], [5, 41], [9, 41], [9, 49], [1, 49]]);
  assert.deepEqual(ref, { kind: "coast", owner: "mainland", i: 1 });
  // The closing edge (last point → first) counts too.
  assert.equal(nearestCoastSegment(base(), [0.9, 45], kx).after, 3);
});

test("checkSrc refuses what a save must never write", () => {
  const bad = (edit) => { const s = base(); edit(s); return checkSrc(s, ctx); };
  assert.match(bad((s) => { s.frame.pixelDeg = 0.05; }).join(), /frame must not change/);
  assert.match(bad((s) => { s.extraSeeds.prov_zz = [[2, 42]]; }).join(), /bad name "prov_zz"/);
  assert.match(bad((s) => { s.land["Main Land"] = [[1, 41], [2, 41], [1, 42]]; }).join(), /bad name/);
  assert.match(bad((s) => { s.land.mainland[0] = [11, 41]; }).join(), /outside the map frame/);
  assert.match(bad((s) => { s.land.mainland[0] = ["1", 41]; }).join(), /not a \[lon, lat\] pair/);
  assert.match(bad((s) => { s.land.mainland = s.land.mainland.slice(0, 2); }).join(), /at least 3/);
  assert.match(bad((s) => { s.offMap.east = []; }).join(), /at least 1/);
  assert.match(bad((s) => { s.extra = 1; }).join(), /unknown key extra/);
  assert.match(bad((s) => { s.schemaVersion = 2; }).join(), /schemaVersion/);
  assert.deepEqual(checkSrc([], ctx), ["not an object"]);
});

test("the real map sources pass the save checks", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const root = new URL("../../map/", import.meta.url);
  for (const id of await readdir(root)) {
    let src;
    try { src = JSON.parse(await readFile(new URL(`${id}/shapes_src.json`, root), "utf8")); } catch { continue; }
    const map = JSON.parse(await readFile(new URL(`${id}/map.json`, root), "utf8"));
    assert.deepEqual(checkSrc(src, { provinceIds: map.provinces.map((p) => p.id), frame: src.frame }), [], id);
  }
});

test("formatSrc writes the real file byte for byte, after a trip through JSON", async () => {
  const { readFile } = await import("node:fs/promises");
  const { formatSrc } = await import("../../tools/shapes/editModel.js");
  const text = await readFile(new URL("../../map/europe_full/shapes_src.json", import.meta.url), "utf8");
  assert.equal(formatSrc(JSON.parse(text)), text);
  assert.match(formatSrc({ ...base(), notes: "é \"q\"" }), /"notes": "é \\"q\\""/);
});
