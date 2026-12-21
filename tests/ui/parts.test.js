// The shared look (M5.5, D-105): icons for all game data, prices, window headers, tabs, tooltips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { loadRules } from "../../host/loadRules.js";
import { RESOURCES } from "../../engine/index.js";
import { buildingIcon, icon, ICONS, iconSprite, resourceIcon, unitIcon } from "../../ui/parts/icons.js";
import { costHtml } from "../../ui/parts/cost.js";
import { nextTab, tabsHtml, windowHead } from "../../ui/parts/window.js";
import { placeBeside } from "../../ui/parts/tooltip.js";
import { resourceTipHtml } from "../../ui/panels/resourceBar.js";

const rules = await loadRules();
const ROOT = new URL("../../", import.meta.url);

test("every resource, building and unit has a drawing; core ones each have their own", () => {
  for (const r of RESOURCES) assert.notEqual(resourceIcon(r), "", r);
  const buildings = [...Object.keys(rules.buildings.buildings), "fortifications"].map((id) => buildingIcon(id));
  assert.equal(new Set(buildings).size, buildings.length);
  assert.ok(!buildings.includes(icon("build")), "no building falls back to the hammer");
  const core = Object.values(rules.units).filter((u) => !u.baseUnit).map((u) => unitIcon(rules, u.id));
  assert.equal(new Set(core).size, core.length);
  for (const u of Object.values(rules.units)) if (u.baseUnit) assert.equal(unitIcon(rules, u.id), unitIcon(rules, u.baseUnit), u.id);
});

test("new data without a drawing still gets a sensible one; unknown names show nothing", () => {
  assert.equal(buildingIcon("alchemist"), icon("build"));
  assert.equal(unitIcon({ units: { x: { tags: ["Cav"] } } }, "x"), icon("rider"));
  assert.equal(icon("nope"), "");
  assert.equal(icon("toString"), "");
});

test("every icon named in the interface exists, and the sprite holds them all", () => {
  const files = readdirSync(new URL("ui/", ROOT), { recursive: true }).filter((f) => String(f).endsWith(".js"));
  const text = files.map((f) => readFileSync(new URL(`ui/${String(f).replaceAll("\\", "/")}`, ROOT), "utf8")).join("\n");
  const used = [...text.matchAll(/\bicon\("([a-z]+)"/g), ...text.matchAll(/\b(?:urgent|news|info)\("([a-z]+)"/g),
    ...readFileSync(new URL("index.html", ROOT), "utf8").matchAll(/href="#icon-([a-z]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 30);
  for (const name of used) assert.ok(Object.hasOwn(ICONS, name), name);
  for (const name of Object.keys(ICONS)) assert.ok(iconSprite().includes(`id="icon-${name}"`));
});

test("no emoji in the interface: they look different on every device", () => {
  const files = readdirSync(new URL("ui/", ROOT), { recursive: true }).filter((f) => /\.js$/.test(String(f)));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`ui/${String(f).replaceAll("\\", "/")}`, ROOT), "utf8"), /\p{Extended_Pictographic}/u, String(f));
});

test("a price marks only what the realm is short of", () => {
  const html = costHtml({ gold: 1050, iron: 150 }, { gold: 2000, iron: 149 });
  assert.match(html, /<span class="cost-item"><svg[^>]*><use href="#icon-gold"\/><\/svg>1,050<span class="sr-only"> Gold<\/span>/);
  assert.match(html, /class="cost-item short".*150<span class="sr-only"> Iron \(not enough\)/);
  assert.doesNotMatch(costHtml({ gold: 5 }), /short/);
});

test("window header and tabs: escaped, labelled, one tab in the tab order", () => {
  const head = windowHead({ titleId: "t", title: "<b>", closeLabel: "Close it" });
  assert.match(head, /<h2 id="t">&lt;b&gt;<\/h2>/);
  assert.match(head, /data-close aria-label="Close it"/);
  const tabs = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const html = tabsHtml(tabs, "b", "Province");
  assert.match(html, /data-tab="b" aria-controls="tab-body" aria-selected="true" tabindex="0"/);
  assert.equal(html.match(/tabindex="-1"/g).length, 2);
  assert.equal(nextTab("ArrowRight", tabs, "c"), "a");
  assert.equal(nextTab("ArrowLeft", tabs, "a"), "c");
  assert.equal(nextTab("End", tabs, "a"), "c");
  assert.equal(nextTab("x", tabs, "a"), null);
});

test("resource tooltip adds up; tooltips beside things stay in the window", () => {
  const html = resourceTipHtml({ id: "gold", stock: 1200.9, income: 20, upkeep: 24.5, net: -4.5 });
  assert.match(html, /Gold.*1,200.*\+20\.0\/h.*−24\.5\/h.*class="bad">−4\.5\/h/s);
  assert.equal(resourceTipHtml(undefined), "");
  const tip = { width: 200, height: 100 };
  assert.deepEqual(placeBeside({ left: 50, top: 10, bottom: 40 }, tip, { width: 800, height: 600 }), { x: 50, y: 46 });
  assert.deepEqual(placeBeside({ left: 700, top: 560, bottom: 590 }, tip, { width: 800, height: 600 }), { x: 594, y: 454 });
});
