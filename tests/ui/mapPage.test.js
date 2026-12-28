// The map page (map.html, D-221) loads only files that exist, and nothing that runs a game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);

test("map.html: every module it needs is there, and no clock, bots or saves among them", () => {
  const html = readFileSync(new URL("map.html", root), "utf8");
  const [, entry] = html.match(/<script type="module" src="([^"]+)"/);
  const seen = new Set(), todo = [new URL(entry, root).href];
  while (todo.length) {
    const url = todo.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    assert.ok(existsSync(new URL(url)), url);
    for (const [, path] of readFileSync(new URL(url), "utf8").matchAll(/^(?:import|export)[^;]*? from "(\.[^"]+)"/gm)) todo.push(new URL(path, url).href);
  }
  const files = [...seen].map((u) => u.slice(root.href.length));
  assert.ok(files.includes("ui/map/mapView.js"));
  assert.deepEqual(files.filter((f) => /^(bots|storage)\/|localHost|gameHost|worker/.test(f)), []);
});
