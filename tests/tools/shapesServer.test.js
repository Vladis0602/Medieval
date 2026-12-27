// tools/shapes_server.py (local helper of the shapes editor): its save checks match the editor's
// (tools/shapes/editModel.js), and the HTTP API refuses what it must. Never runs a real rebuild:
// that needs scipy, and would rewrite the map files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { checkSrc } from "../../tools/shapes/editModel.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SERVER = join(ROOT, "tools", "shapes_server.py");
const PYTHON = process.platform === "win32" ? "py" : "python3";
const SRC_PATH = join(ROOT, "map", "europe_full", "shapes_src.json");
const srcText = await readFile(SRC_PATH, "utf8");
const src = JSON.parse(srcText);
const map = JSON.parse(await readFile(join(ROOT, "map", "europe_full", "map.json"), "utf8"));
const ctx = { provinceIds: map.provinces.map((p) => p.id), frame: src.frame };

async function pyCheck(obj) {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  try {
    const file = join(dir, "src.json");
    await writeFile(file, JSON.stringify(obj));
    const r = spawnSync(PYTHON, [SERVER, "--check", file, "--map", "europe_full"], { encoding: "utf8" });
    return { code: r.status, problems: JSON.parse(r.stdout) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("--check: the real source passes, in Python as in JS", async () => {
  const r = await pyCheck(src);
  assert.equal(r.code, 0);
  assert.deepEqual(r.problems, []);
});

test("--check finds the same problems as the editor's checkSrc", async () => {
  const bad = structuredClone(src);
  bad.frame.pixelDeg = 0.05;
  bad.extraSeeds.prov_nowhere = [[1, 50]];
  bad.land.mainland[0] = [99, 50];
  bad.land.Bad_Name = [[1, 50], [2, 50], [1, 51]];
  bad.offMap.italy = [];
  bad.land.rugen[1] = ["x", 54];
  bad.extra = true;
  bad.coastSource = { data: "x", nested: { no: 1 } };
  const r = await pyCheck(bad);
  assert.equal(r.code, 1);
  assert.deepEqual(r.problems, checkSrc(bad, ctx));
  assert.ok(r.problems.length >= 8);
  assert.ok(r.problems.some((m) => m.startsWith("coastSource")));
});

/** Start the helper on a free port; resolves with its port and a stop function. */
function startServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON, [SERVER, "--port", "0"], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    proc.stdout.on("data", (d) => {
      out += d;
      const m = out.match(/127\.0\.0\.1:(\d+)\//);
      if (m) resolve({ port: Number(m[1]), stop: () => proc.kill() });
    });
    proc.on("error", reject);
    proc.on("exit", (code) => reject(new Error(`server exited (${code}): ${out}`)));
  });
}

function request(port, { method = "GET", path, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let data = "";
      res.on("data", (d) => { data += d; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on("error", reject);
    if (body !== undefined) req.end(body); else req.end();
  });
}

test("HTTP API: status, static files, and every refusal; the source file is never touched", async () => {
  const { port, stop } = await startServer();
  try {
    const json = { "Content-Type": "application/json" };
    const post = (path, obj, headers = json) => request(port, { method: "POST", path, headers, body: JSON.stringify(obj) });

    const status = await request(port, { path: "/api/status" });
    assert.equal(status.status, 200);
    const europe = JSON.parse(status.body).maps.find((m) => m.id === "europe_full");
    assert.ok(europe.scenarios.includes("1200"));

    const page = await request(port, { path: "/map/europe_full/shapes_src.json" });
    assert.equal(page.status, 200);
    assert.equal(page.headers["cache-control"], "no-store");

    assert.equal((await request(port, { path: "/api/status", headers: { Host: `evil.example:${port}` } })).status, 403, "wrong Host (DNS rebinding)");
    assert.equal((await post("/api/shapes/europe_full/rebuild", { src }, { ...json, Origin: "https://evil.example" })).status, 403, "foreign page");
    assert.equal((await post("/api/shapes/europe_full/rebuild", { src }, { "Content-Type": "text/plain" })).status, 415);
    assert.equal((await post("/api/shapes/nowhere/rebuild", { src })).status, 404);
    assert.equal((await post("/api/shapes/europe_full/rebuild", { nope: 1 })).status, 400);
    assert.equal((await post("/api/other", {})).status, 404);

    const bad = structuredClone(src);
    bad.extraSeeds.prov_nowhere = [[1, 50]];
    const refused = await post("/api/shapes/europe_full/rebuild", { src: bad }, { ...json, Origin: `http://127.0.0.1:${port}` });
    assert.equal(refused.status, 400);
    assert.deepEqual(JSON.parse(refused.body).errors, ['extraSeeds: bad name "prov_nowhere"']);
  } finally {
    stop();
  }
  assert.equal(await readFile(SRC_PATH, "utf8"), srcText, "a refused save writes nothing");
});

test("a save writes the file exactly as before when nothing changed (49.0 stays 49.0)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  try {
    const file = join(dir, "src.json");
    await writeFile(file, JSON.stringify(src)); // as the browser sends it: whole numbers lose their .0
    const r = spawnSync(PYTHON, [SERVER, "--check", file, "--map", "europe_full", "--print-file"], { encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, srcText);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
