// M0 placeholder tests: the suite runs, data files parse, the layout rule holds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pickLayout } from "../ui/layout.js";

const ROOT = new URL("..", import.meta.url).pathname;

test("test runner works", () => {
  assert.equal(1 + 1, 2);
});

test("every engine data file is valid JSON", () => {
  const dir = join(ROOT, "engine/data");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length > 0, "no data files found");
  for (const f of files) {
    assert.doesNotThrow(() => JSON.parse(readFileSync(join(dir, f), "utf8")), f);
  }
});

test("every map folder has a valid map.json and at least one scenario", () => {
  const mapsDir = join(ROOT, "map");
  const maps = readdirSync(mapsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  assert.ok(maps.length > 0, "no maps found");
  for (const { name } of maps) {
    const dir = join(mapsDir, name);
    assert.ok(existsSync(join(dir, "map.json")), `${name}: map.json missing`);
    JSON.parse(readFileSync(join(dir, "map.json"), "utf8"));
    const scenarios = readdirSync(dir).filter((f) => /^scenario-.+\.json$/.test(f));
    assert.ok(scenarios.length > 0, `${name}: no scenario files`);
    for (const s of scenarios) JSON.parse(readFileSync(join(dir, s), "utf8"));
  }
});

test("layout is chosen by viewport width; input type is reported separately", () => {
  assert.deepEqual(pickLayout({ width: 1440, finePointer: true }), { layout: "pc", input: "mouse", sheets: "bottom" });
  assert.deepEqual(pickLayout({ width: 980, finePointer: false }), { layout: "pc", input: "touch", sheets: "bottom" }); // phone in desktop mode
  assert.deepEqual(pickLayout({ width: 412, height: 839, finePointer: false }), { layout: "mobile", input: "touch", sheets: "bottom" });
  assert.equal(pickLayout({ width: 863, height: 360, finePointer: false }).sheets, "side"); // a phone held sideways
  assert.equal(pickLayout({ width: 1200, height: 450, finePointer: true }).sheets, "bottom"); // a low PC window
});

test("game time is shown as day and clock time", async () => {
  const { formatGameTime } = await import("../ui/format.js");
  assert.equal(formatGameTime(0), "Day 1 · 00:00");
  assert.equal(formatGameTime(((2 * 24 + 14) * 60 + 5) * 60_000 + 59_999), "Day 3 · 14:05");
});
