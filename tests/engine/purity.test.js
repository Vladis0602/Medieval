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
