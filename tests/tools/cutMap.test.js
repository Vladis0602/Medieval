// The smaller maps are cut-outs of the big one (D-239): the land they share is the same, and one that is
// out of date is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PYTHON = process.platform === "win32" ? "py" : "python3";
const json = async (...path) => JSON.parse(await readFile(join(ROOT, "map", ...path), "utf8"));
const cuts = (await readdir(join(ROOT, "map"))).filter((id) => existsSync(join(ROOT, "map", id, "cut.json")));

test("the smaller 1200 map is a cut-out", () => assert.ok(cuts.includes("europe")));

for (const id of cuts) {
  test(`${id}: every province, road and shore is as on the big map`, async () => {
    const spec = await json(id, "cut.json");
    const [small, big] = [await json(id, "map.json"), await json(spec.from, "map.json")];
    const of = new Map(big.provinces.map((p) => [p.id, p]));
    assert.deepEqual(small.provinces.map((p) => p.id), spec.provinces);
    const ids = new Set(spec.provinces);
    for (const { neighbors, ...land } of small.provinces) {
      const { neighbors: all, ...same } = of.get(land.id);
      assert.deepEqual(land, same, land.id);
      assert.deepEqual(neighbors, all.filter((n) => ids.has(n.id)), land.id);
      assert.ok(neighbors.length || !all.length, `${land.id} has a neighbour`);
    }
    for (const [k, way] of Object.entries(small.ways)) assert.deepEqual(way, big.ways[k], k);
    for (const [k, shore] of Object.entries(small.seas.shores)) assert.deepEqual(shore, big.seas.shores[k], k);
  });

  test(`${id}: a realm that starts on the big map in the same year holds the same land here`, async () => {
    const spec = await json(id, "cut.json");
    for (const f of (await readdir(join(ROOT, "map", id))).filter((x) => x.startsWith("scenario-"))) {
      if (!existsSync(join(ROOT, "map", spec.from, f))) continue;
      const [small, big] = [await json(id, f), await json(spec.from, f)];
      const here = new Set(small.realms.map((r) => r.id));
      for (const [pid, p] of Object.entries(small.provinces)) {
        const there = big.provinces[pid];
        // a realm that isn't on this map leaves its land to an independent owner
        if (here.has(there.owner) || there.owner.startsWith("minor_")) assert.deepEqual(p, there, pid);
        else assert.ok(p.owner.startsWith("minor_"), pid);
      }
    }
  });
}

test("a cut-out that no longer matches the big map is refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cut-"));
  try {
    for (const id of ["europe", "europe_full"]) await cp(join(ROOT, "map", id), join(dir, "map", id), { recursive: true });
    const check = () => spawnSync(PYTHON, [join(ROOT, "tools", "cut_map.py"), "--check"], { cwd: dir, encoding: "utf8" });
    assert.equal(check().status, 0);
    const file = join(dir, "map", "europe_full", "map.json");
    const big = JSON.parse(await readFile(file, "utf8"));
    big.provinces.find((p) => p.id === "prov_paris").resource = "iron";
    await writeFile(file, JSON.stringify(big));
    const r = check();
    assert.equal(r.status, 1);
    assert.match(r.stdout, /europe: OUT OF DATE/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
