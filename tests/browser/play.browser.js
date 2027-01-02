// The game in a real browser (D-327): the clicks a player makes in every match, on a PC and once on a phone. It finds
// what the other tests can't: a button that does nothing or lies under a window, a file that isn't there, an error
// while the page runs. Not part of `npm test`: run `npm run browser` (once before: `npm install`, `npx playwright install chromium`).

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
/** Where the pictures of a failed step go. */
const SHOTS = process.env.BROWSER_SHOTS;

let server, browser, home;

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/\/$/, "/index.html");
    try {
      const body = await readFile(join(ROOT, path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  home = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

/** Open the game in a browser of its own, play the steps, and expect no error on the way. */
async function play(name, options, steps) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(15_000);
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("favicon.ico")) errors.push(`${r.status()} ${r.url()}`); });
  try {
    await steps(page);
    assert.deepEqual(errors, []);
  } catch (err) {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
    throw errors.length ? new Error(`${err.message}\nOn the page: ${errors.join("\n")}`) : err;
  } finally { await context.close(); }
}

/** The match is loaded and drawn. */
async function loaded(page) {
  await page.waitForSelector("svg.map .seat", { state: "attached" });
  await page.waitForFunction(() => document.getElementById("clock-time").textContent.startsWith("Day"));
}

/** The middle of a name on the map, once the map has stopped gliding. */
async function spotOf(page, name) {
  const text = page.locator("svg.map text", { hasText: new RegExp(`^${name}$`) }).first();
  for (let last = "", i = 0; i < 40; i++) {
    const box = await text.boundingBox();
    if (box && JSON.stringify(box) === last) return [box.x + box.width / 2, box.y + box.height / 2];
    last = JSON.stringify(box);
    await page.waitForTimeout(250);
  }
  throw new Error(`${name} never stands still on the map`);
}

/** From the start screen into a match as the realm it proposes, paused. */
async function startMatch(page) {
  await page.goto(`${home}?seed=7`);
  await page.click(".ng-start");
  await loaded(page);
  await page.click("#btn-pause");
  await page.waitForSelector("#btn-pause[aria-pressed=true]");
}

const PC = { viewport: { width: 1440, height: 900 } };

test("PC: every window opens and closes", () => play("windows", PC, async (page) => {
  await startMatch(page);
  await page.click("#btn-realm");
  for (const id of ["court", "diplomacy", "trade", "agents", "orders", "works"]) {
    await page.click(`#realm-window [data-page=${id}]`);
    await page.waitForSelector(`#realm-window [data-page=${id}][aria-selected=true]`);
  }
  await page.click("#realm-window [data-close]");
  await page.waitForSelector("#realm-window", { state: "hidden" });
  for (const [key, id] of [["n", "notice-log"], ["k", "chronicle"], ["i", "advisor"]]) {
    await page.keyboard.press(key);
    await page.waitForSelector(`#${id}`, { state: "visible" });
    await page.keyboard.press("Escape");
    await page.waitForSelector(`#${id}`, { state: "hidden" });
  }
  await page.click("#btn-menu");
  await page.click("#btn-victory");
  await page.waitForSelector("#victory-window", { state: "visible" });
}));

test("PC: build, raise levies, march, save and load", () => play("orders", PC, async (page) => {
  await startMatch(page);
  // Time runs on for a moment, then stands still.
  const day = () => page.textContent("#clock-time");
  const start = await day();
  await page.click("#btn-pause");
  await page.waitForFunction((t) => document.getElementById("clock-time").textContent !== t, start);
  await page.click("#btn-pause");

  // An army marches where the player right-clicks.
  const army = page.locator("#outliner [data-go^='army:']").first();
  await army.click();
  await page.waitForSelector("#army-bar [data-command=move]");
  await page.mouse.click(...await spotOf(page, "Transdanubia"), { button: "right" });
  await page.waitForFunction(() => /To Transdanubia/.test(document.querySelector("#outliner [data-go^='army:']").textContent));
  await page.keyboard.press("Escape");

  // A building and a levy in the capital.
  await page.click("#outliner [data-list=provinces]");
  await page.click("#outliner [data-go*=esztergom]");
  await page.click("#province-panel [data-tab=build]");
  const build = page.locator("#province-panel [data-build]:not([disabled])").first();
  const what = /Build (.+) level/.exec(await build.getAttribute("aria-label"))[1];
  await build.click();
  await page.locator("#outliner", { hasText: what }).waitFor();
  await page.click("#province-panel [data-tab=recruit]");
  await page.locator("#province-panel [data-raise]:not([disabled])").first().click();
  await page.click("#outliner [data-list=armies]");
  await page.locator("#outliner", { hasText: "Levies mustering" }).waitFor();

  // Saved, left, and loaded from the start screen: the same orders are still there.
  await page.click("#btn-menu");
  await page.click("#btn-save");
  await page.locator("#save-news", { hasText: "Saved" }).waitFor();
  const saved = await day();
  await page.goto(home);
  await page.locator("[data-load]").first().click();
  await loaded(page);
  assert.equal(await day(), saved);
  await page.locator("#outliner", { hasText: "To Transdanubia" }).waitFor();
}));

test("PC: a match goes into a file and comes back from it; what's new and feedback open", () => play("files", { ...PC, permissions: ["clipboard-read", "clipboard-write"] }, async (page) => {
  await startMatch(page);
  const day = await page.textContent("#clock-time");
  await page.click("#btn-menu");
  const [kept] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save-file")]);
  assert.match(kept.suggestedFilename(), /^restless-crowns-hungary-day-\d+\.crowns$/);
  const path = await kept.path();
  await page.click("#btn-whats-new");
  await page.waitForSelector("dialog.whats-new[open]");
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.whats-new", { state: "detached" });

  await page.click("#btn-feedback");
  await page.fill("#feedback-words", "The <ram> is slow.");
  await page.waitForSelector("#btn-pause[aria-pressed=true]");
  await page.click("[data-copy]");
  await page.locator(".feedback-news", { hasText: "Copied" }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /The <ram> is slow\.[\s\S]*Version \d[\s\S]*Kingdom of Hungary[\s\S]*Day 1[\s\S]*Screen: pc/);
  await page.click(".feedback [data-close]");
  await page.waitForSelector("dialog", { state: "detached" });

  // Another computer: no saves, only the file.
  await page.goto("about:blank");
  await page.goto(`${home}ui/theme.css`);
  await page.evaluate(() => new Promise((done) => { const r = indexedDB.deleteDatabase("medieval"); r.onsuccess = r.onerror = r.onblocked = done; }));
  await page.goto(home);
  await page.waitForSelector("[data-from-file]");
  assert.equal(await page.locator("[data-load]").count(), 0);
  const pick = async (file) => { const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("[data-from-file]")]); await chooser.setFiles(file); };
  await pick({ name: "x.crowns", mimeType: "text/plain", buffer: Buffer.from("not a save") });
  await page.locator(".ng-go [role=status]", { hasText: "isn't a saved game" }).waitFor();
  await pick(path);
  await page.locator(".ng-go [role=status]", { hasText: "Loaded from the file" }).waitFor();
  const [again] = await Promise.all([page.waitForEvent("download"), page.locator("[data-file]").first().click()]);
  assert.match(again.suggestedFilename(), /hungary/);
  await page.locator("[data-load]").first().click();
  await loaded(page);
  assert.equal(await page.textContent("#clock-time"), day);
}));

test("PC: sounds are made after the first click, play, and can be switched off", () => play("sounds", PC, async (page) => {
  // Every sound that starts is noted; the browser of the test has no loudspeaker.
  await page.addInitScript(() => {
    globalThis.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { globalThis.played.push(this.buffer.duration); return start.apply(this, a); };
  });
  const made = page.waitForEvent("worker", (w) => w.url().endsWith("sound/worker.js"));
  await startMatch(page);
  const worker = await made;
  if (page.workers().includes(worker)) await worker.waitForEvent("close");
  await page.locator("#outliner [data-go^='army:']").first().click();
  await page.waitForSelector("#army-bar [data-command=move]");
  await page.mouse.click(...await spotOf(page, "Transdanubia"), { button: "right" });
  await page.waitForFunction(() => globalThis.played.some((d) => d < 1)); // the knock for an order
  await page.click("#btn-menu");
  await page.waitForSelector("#menu-volume", { state: "visible" });
  await page.locator("#menu-volume input").fill("80");
  await page.waitForFunction(() => globalThis.played.length === 2);
  await page.click("#btn-sound");
  await page.waitForSelector("#menu-volume", { state: "hidden" });
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem("medieval.sound"), localStorage.getItem("medieval.volume")]), ["0", "80"]);
}));

test("phone: a match starts and the main sheets open", () => play("phone", devices["Pixel 7"], async (page) => {
  await startMatch(page);
  for (const [tab, sheet] of [["Realm", "#realm-sheet"], ["News", "#notice-log"], ["Menu", "#menu"]]) {
    await page.locator("#tabbar button", { hasText: tab }).tap();
    await page.waitForSelector(sheet, { state: "visible" });
  }
  await page.locator("#tabbar button", { hasText: "Map" }).tap();
  await page.waitForSelector("#menu", { state: "hidden" });
}));
