// Larger text (D-323): the switch in the menu, kept in the browser.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { applyTextSize, mountTextSize, remPx } from "../../ui/textSize.js";

const page = () => { globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} } }); return globalThis.document.documentElement.dataset; };
const store = (kept = {}) => ({ kept, getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } });
afterEach(() => { delete globalThis.document; });

test("the choice is kept and set before anything is drawn", () => {
  const data = page(), storage = store();
  applyTextSize(storage);
  assert.equal(data.text, "normal");
  let press;
  const attrs = {}, btn = /** @type {any} */ ({ setAttribute: (k, v) => { attrs[k] = v; }, addEventListener: (_, fn) => { press = fn; } });
  mountTextSize(btn, storage);
  assert.equal(attrs["aria-pressed"], "false");
  press();
  assert.deepEqual([data.text, attrs["aria-pressed"]], ["large", "true"]);
  const next = page();
  applyTextSize(storage);
  assert.equal(next.text, "large");
});

test("without storage the text is normal, and the switch still works", () => {
  const data = page(), broken = /** @type {any} */ ({ getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } });
  applyTextSize(broken);
  assert.equal(data.text, "normal");
  let press;
  mountTextSize(/** @type {any} */ ({ setAttribute() {}, addEventListener: (_, fn) => { press = fn; } }), broken);
  press();
  assert.equal(data.text, "large");
});

test("the size of the font is read once, and again after the switch", () => {
  page();
  let reads = 0, size = "16px", press;
  globalThis.getComputedStyle = /** @type {any} */ (() => { reads++; return { fontSize: size }; });
  mountTextSize(/** @type {any} */ ({ setAttribute() {}, addEventListener: (_, fn) => { press = fn; } }), store());
  press();
  assert.deepEqual([remPx(2), remPx(10), reads], [32, 160, 1]);
  size = "19px";
  press();
  assert.deepEqual([remPx(2), reads], [38, 2]);
  delete globalThis.getComputedStyle;
});
