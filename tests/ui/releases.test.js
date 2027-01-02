// The version and "What's new" (D-348).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasNews, whatsNewHtml } from "../../ui/panels/whatsNew.js";
import { RELEASES, VERSION } from "../../ui/releases.js";

const number = (v) => v.split(".").reduce((n, x) => n * 1000 + Number(x), 0);

test("versions are numbered and dated, newest first, and each says what is new", () => {
  assert.equal(VERSION, RELEASES[0].version);
  for (const [i, r] of RELEASES.entries()) {
    assert.match(r.version, /^\d+\.\d+\.\d+$/);
    assert.equal(new Date(`${r.date}T00:00:00Z`).toISOString().slice(0, 10), r.date);
    assert.ok(r.title && r.points.length);
    if (i) assert.ok(number(r.version) < number(RELEASES[i - 1].version) && r.date <= RELEASES[i - 1].date, r.version);
  }
});

test("the window names the version that runs and escapes its text", () => {
  const html = whatsNewHtml([{ version: "1.2.3", date: "2027-02-01", title: "A & B", points: ["<b>"] }]);
  assert.match(html, /You are playing 1\.2\.3[\s\S]*A &amp; B[\s\S]*1 February 2027[\s\S]*&lt;b&gt;/);
});

test("news is marked for who has played before and not opened it yet", () => {
  const store = (seen) => /** @type {any} */ ({ getItem: () => seen });
  assert.deepEqual([hasNews(false, store(null)), hasNews(true, store(null)), hasNews(false, store("0.0.1")), hasNews(true, store(VERSION)), hasNews(true, null)], [false, true, true, false, true]);
});
