// In-place panel updates (D-104): a button that stays must be the very same node, so a click that
// started before an update still counts. Runs on a tiny stand-in for the DOM (no dependencies).
import { test } from "node:test";
import assert from "node:assert/strict";
import { patchChildren } from "../../ui/dom/patch.js";
import { speedIndex } from "../../ui/speedKeys.js";

class FakeNode {
  constructor(name, attrs = {}, kids = []) {
    this.nodeName = name; this.nodeType = name === "#text" ? 3 : 1; this.nodeValue = null;
    this.attrs = new Map(Object.entries(attrs)); this.childNodes = []; this.parent = null; this.detached = 0;
    for (const k of kids) this.insertBefore(typeof k === "string" ? text(k) : k, null);
  }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
  getAttribute(n) { return this.attrs.get(n) ?? null; }
  setAttribute(n, v) { this.attrs.set(n, v); }
  removeAttribute(n) { this.attrs.delete(n); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get nextSibling() { const s = this.parent.childNodes; return s[s.indexOf(this) + 1] ?? null; }
  removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parent = null; n.detached += 1; }
  insertBefore(n, ref) {
    n.parent?.removeChild(n);
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    n.parent = this;
  }
  toString() {
    if (this.nodeType === 3) return this.nodeValue;
    return `<${this.nodeName}${this.attributes.map((a) => ` ${a.name}="${a.value}"`).join("")}>${this.childNodes.join("")}</>`;
  }
}
const text = (v) => { const t = new FakeNode("#text"); t.nodeValue = v; return t; };
const el = (name, attrs, ...kids) => new FakeNode(name, attrs, kids);
const item = (attr, id, label, extra = {}) => el("LI", { class: "build-option" }, label, el("BUTTON", { [attr]: id, ...extra }, "Go"));
const button = (root, attr, id) => {
  const find = (n) => (n.nodeName === "BUTTON" && n.getAttribute(attr) === id ? n : n.childNodes.map(find).find(Boolean));
  return find(root);
};

test("progress text and bar change, the buttons stay the same nodes", () => {
  const version = (pct) => el("DIV", {}, el("UL", {}, el("LI", {}, `${pct}%`, el("SPAN", { style: `width:${pct}%` }), el("BUTTON", { "data-cancel": "job_1" }, "Cancel"))),
    el("UL", {}, item("data-build", "farm", "Farmland")));
  const page = version(10);
  const cancel = button(page, "data-cancel", "job_1");
  const build = button(page, "data-build", "farm");
  patchChildren(page, version(11));
  assert.equal(String(page), String(version(11)));
  assert.equal(button(page, "data-cancel", "job_1"), cancel);
  assert.equal(button(page, "data-build", "farm"), build);
  assert.equal(cancel.detached + build.detached, 0);
});

test("a row that disappears or appears never turns another row's button into its own", () => {
  const list = (...ids) => el("UL", {}, ...ids.map((id) => item("data-build", id, id)));
  const page = list("farm", "mine", "road");
  const mine = button(page, "data-build", "mine");
  const road = button(page, "data-build", "road");
  patchChildren(page, list("mine", "church", "road"));
  assert.equal(String(page), String(list("mine", "church", "road")));
  assert.equal(button(page, "data-build", "mine"), mine);
  assert.equal(button(page, "data-build", "road"), road);
  assert.equal(mine.detached + mine.parent.detached + road.detached + road.parent.detached, 0); // kept in place, not re-inserted
});

test("a new section above leaves the sections below alone; attributes come and go", () => {
  const a = el("DIV", {}, el("SECTION", { id: "build" }, item("data-build", "farm", "Farmland", { disabled: "" })));
  const b = () => el("DIV", {}, el("SECTION", { class: "battle" }, "Battle"), el("SECTION", { id: "build" }, item("data-build", "farm", "Farmland")));
  const farm = button(a, "data-build", "farm");
  patchChildren(a, b());
  assert.equal(String(a), String(b()));
  assert.equal(button(a, "data-build", "farm"), farm);
  assert.equal(farm.getAttribute("disabled"), null);
});

test("reordered and repeated rows end up right", () => {
  const list = (...ids) => el("UL", {}, ...ids.map(([id, label]) => item("data-province", id, label)));
  const page = list(["a", "1"], ["b", "2"], ["a", "3"]);
  const next = () => list(["a", "9"], ["a", "1"], ["c", "4"], ["b", "2"]);
  patchChildren(page, next());
  assert.equal(String(page), String(next()));
});

test("F1, F2 and so on pick a speed; digits and shortcuts don't", () => {
  assert.equal(speedIndex({ key: "F1" }, 3), 0);
  assert.equal(speedIndex({ key: "F3" }, 3), 2);
  assert.equal(speedIndex({ key: "F4" }, 3), null);
  assert.equal(speedIndex({ key: "1" }, 3), null);
  assert.equal(speedIndex({ key: "f" }, 3), null);
  assert.equal(speedIndex({ key: "F1", ctrlKey: true }, 3), null);
});
