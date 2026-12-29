// The engine must stay pure and portable (CLAUDE.md rules 1, 4, 12): no clock, no Math.random, no
// browser or storage APIs, no imports from /ui or /host, and no map-specific ids.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../..", import.meta.url).pathname;

function jsFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "data" ? [] : jsFiles(p);
    return p.endsWith(".js") ? [p] : [];
  });
}

const FORBIDDEN = [
  [/\bDate\.now\b|\bnew Date\b/, "reads the clock"],
  [/\bperformance\./, "reads the clock"],
  [/\bMath\.random\b/, "uses Math.random (use engine/rng.js)"],
  [/\b(window|document|localStorage|sessionStorage|indexedDB|navigator)\b/, "uses a browser API"],
  [/\bfetch\s*\(/, "does I/O"],
  [/\bfrom\s+["'](node:|fs|path)/, "imports a Node module"],
  [/\bfrom\s+["'][./]*\/(ui|host|storage|bots)\//, "imports from /ui, /host, /storage or /bots"],
  [/["']prov_[a-z]/, "names a province id"],
  [/["'](europe|1200)["'\/]/, "names a map or scenario id"],
];

/** The bots may import the engine, but neither the host nor the screen, and must not lift the fog themselves. */
const BOTS_FORBIDDEN = [...FORBIDDEN.slice(0, 6), [/\bfrom\s+["'][./]*\/(ui|host|storage)\//, "imports from /ui, /host or /storage"], ...FORBIDDEN.slice(7)];

test("engine code is pure and portable", () => check("engine", 8, FORBIDDEN));
test("bot code is too", () => check("bots", 3, BOTS_FORBIDDEN));

function check(dir, atLeast, rules) {
  const files = jsFiles(join(ROOT, dir));
  assert.ok(files.length >= atLeast);
  const problems = [];
  for (const f of files) {
    const code = readFileSync(f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, ""); // ignore comments
    for (const [re, why] of rules) if (re.test(code)) problems.push(`${relative(ROOT, f)} ${why}`);
  }
  assert.deepEqual(problems, []);
}

// Tick systems look armies up by province (D-243): the answers must be those of a search through all armies.
test("armies grouped by province give the same answers as all armies of the state", async () => {
  const { armiesByProvince } = await import("../../engine/supply.js");
  const { occupierOf } = await import("../../engine/capture.js");
  const { raiderOf } = await import("../../engine/raids.js");
  const { garrisonOf } = await import("../../engine/garrisons.js");
  const { enemyArmyIn } = await import("../../engine/orders/construction.js");
  const { isLevied, leviedProvinces } = await import("../../engine/raised.js");
  const { readFile } = await import("node:fs/promises");
  const save = JSON.parse(await readFile(new URL("../fixtures/saves/v31.json", import.meta.url), "utf8"));
  const s = save.game.state ?? save.game;
  const pids = Object.keys(s.provinces);
  // Strangers everywhere: standing, raiding and with levies from home.
  const field = Object.values(s.armies).filter((a) => a.role === "field" && !a.move);
  assert.ok(field.length > 1);
  field.forEach((a, i) => { a.location = pids[(i * 7) % pids.length]; a.road = null; a.raiding = i % 2 === 0; if (i % 3 === 0) a.homes = { [pids[i % pids.length]]: { levy_spearmen: 1 } }; });
  const at = armiesByProvince(s);
  const levied = leviedProvinces(s);
  let found = 0;
  for (const pid of pids) {
    const here = at.get(pid) ?? [];
    const { owner } = s.provinces[pid];
    assert.deepEqual(occupierOf(s, pid, here), occupierOf(s, pid), pid);
    assert.deepEqual(raiderOf(s, pid, here), raiderOf(s, pid), pid);
    assert.equal(garrisonOf(s, pid, owner, here), garrisonOf(s, pid, owner), pid);
    assert.equal(enemyArmyIn(s, pid, owner, here), enemyArmyIn(s, pid, owner), pid);
    assert.equal(levied.has(pid), isLevied(s, pid), pid);
    if (occupierOf(s, pid) || raiderOf(s, pid)) found += 1;
  }
  assert.ok(found > 0, "some province is occupied or raided");
});
