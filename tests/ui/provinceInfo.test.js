// Province panel: the facts gathered from world + rules + visible state, and the panel HTML.
// Uses the 5-province test map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../../host/loadGame.js";
import { productionByProvince } from "../../engine/index.js";
import { fortHp } from "../../engine/combat.js";
import { esc, label } from "../../ui/html.js";
import { provinceInfo, provincePanelHtml, provinceTabs } from "../../ui/panels/provinceInfo.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const { world, state } = await createGame("tiny", "duel", 7, { root: FIXTURE_MAPS, rules });
const ctx = { world, rules, view: state };
const buildingName = (id) => rules.data.buildings.buildings[id].name;

test("unknown province: no info", () => {
  assert.equal(provinceInfo("prov_nowhere", ctx), null);
});

test("a capital: owner, badges, fort with full walls, capital buildings, army and lords", () => {
  const p = provinceInfo("prov_westmarch", ctx);
  assert.equal(p.name, "Westmarch");
  assert.equal(p.seat, "Westford");
  assert.deepEqual(p.owner, { id: "west", name: "Kingdom of the West", color: "#2f4f9e", minor: false });
  assert.equal(p.capital, true);
  assert.equal(p.stronghold, true);
  assert.equal(p.vp, 8); // province 1 + capital 5 + stronghold 2
  assert.equal(p.terrain, "plains");
  assert.equal(p.climate, world.provinces.prov_westmarch.climate);
  assert.deepEqual(p.features, ["river"]);
  assert.equal(p.morale, state.provinces.prov_westmarch.morale);
  assert.deepEqual(p.fort, { level: 3, name: rules.fortLevels[2].name, hp: fortHp(rules, 3, "plains"), maxHp: fortHp(rules, 3, "plains"), food: 4, foodMax: 4 });
  assert.match(provincePanelHtml(p), /Food 4 \/ 4 days/);
  assert.deepEqual(p.buildings.map((b) => b.name).sort(), [buildingName("market_town"), buildingName("training_grounds")].sort());
  assert.deepEqual(p.armies.map((a) => a.role), ["field", "garrison"]); // the free garrison of a level-3 fort (D-097)
  const army = p.armies[0];
  assert.equal(army.role, "field");
  assert.equal(army.ownerName, "Kingdom of the West");
  assert.equal(army.commander, null);
  for (const u of army.units) assert.equal(u.name, rules.units[u.id].name);
  const lords = Object.values(state.characters).filter((c) => c.location === "prov_westmarch");
  assert.ok(lords.length >= 1);
  assert.deepEqual(p.lords.map((l) => l.id).sort(), lords.map((c) => c.id).sort());
});

test("a minor: independent owner, garrison, no capital badge", () => {
  const p = provinceInfo("prov_fenmoor", ctx);
  assert.equal(p.owner.minor, true);
  assert.equal(p.capital, false);
  assert.equal(p.stronghold, false);
  assert.equal(p.vp, 1);
  assert.ok(p.armies.every((a) => a.role === "garrison"));
  assert.deepEqual(p.neighbors.map((n) => [n.name, n.link, n.km]), [
    ["Westmarch", "land", 172], ["Greenwood", "land", 205], ["Ironhold", "land", 160], ["Highcrag", "strait", 180],
  ]);
  assert.equal(p.neighbors[0].ownerName, "Kingdom of the West");
});

test("no fort shows None; morale and walls come from the view, not the start values", () => {
  const view = structuredClone(state);
  view.provinces.prov_ironhold.fortHp = 100;
  view.provinces.prov_ironhold.morale = 41;
  const p = provinceInfo("prov_ironhold", { ...ctx, view });
  assert.equal(p.fort.hp, 100);
  assert.equal(p.morale, 41);
  const crag = provinceInfo("prov_highcrag", ctx);
  assert.equal(crag.fort, null);
  assert.match(provincePanelHtml(crag), /<dt>Fort<\/dt><dd>None<\/dd>/);
});

test("panel HTML: title, a button per neighbour, a close button; debug shows the id", () => {
  const p = provinceInfo("prov_greenwood", ctx);
  const html = provincePanelHtml(p);
  assert.match(html, /<h2 id="panel-title">Greenwood<\/h2>/);
  assert.equal((html.match(/data-province="/g) ?? []).length, p.neighbors.length);
  assert.match(html, /data-province="prov_ironhold"/);
  assert.match(html, /Pass · 178 km/);
  assert.match(html, /data-close/);
  assert.doesNotMatch(html, /debug-id/);
  assert.match(provincePanelHtml(p, { debug: true }), /debug-id">prov_greenwood/);
});

test("panel HTML escapes names and ignores colours that aren't #rrggbb", () => {
  const p = provinceInfo("prov_greenwood", ctx);
  const evil = { ...p, name: `<img src=x onerror="alert(1)">`, owner: { ...p.owner, name: "A & B", color: "red;background:url(x)" } };
  const html = provincePanelHtml(evil);
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /A &amp; B/);
  assert.ok(!html.includes("url(x)"));
  assert.equal(esc(`'"`), "&#39;&quot;");
  assert.equal(label("middle_eastern"), "Middle eastern");
});

test("tooltip: name, owner, land, morale and fort, troop count; escaped", async () => {
  const { provinceTooltipHtml } = await import("../../ui/panels/provinceInfo.js");
  const p = provinceInfo("prov_westmarch", ctx);
  const html = provinceTooltipHtml(p);
  const companies = p.armies.reduce((n, a) => n + a.units.reduce((m, u) => m + u.count, 0), 0);
  assert.match(html, /<strong>Westmarch<\/strong> <span class="muted">Capital · Stronghold<\/span>/);
  assert.match(html, /Kingdom of the West/);
  assert.match(html, /Plains · Grain · River/);
  assert.match(html, new RegExp(`Morale ${p.morale}% · Fort: ${p.fort.name}`));
  assert.match(html, new RegExp(`Troops: ${companies} companies`));
  assert.match(html, /Click for details/);
  assert.match(provinceTooltipHtml(provinceInfo("prov_highcrag", ctx)), /Fort: none/);
  const empty = { ...p, armies: [], name: "<b>x</b>" };
  assert.match(provinceTooltipHtml(empty), /No troops seen/);
  assert.match(provinceTooltipHtml(empty), /&lt;b&gt;x&lt;\/b&gt;/);
});

test("the four key numbers are on every tab, and production is the engine's", () => {
  const p = provinceInfo("prov_westmarch", ctx);
  const made = productionByProvince(rules, world, state).prov_westmarch;
  assert.deepEqual(p.production, made);
  for (const tab of ["overview", "build", "troops"]) {
    const html = provincePanelHtml(p, { own: true, tab, content: "<p>content</p>" });
    assert.match(html, new RegExp(`<dt>Gold / h</dt><dd>\\+${made.gold.toFixed(1)}</dd>`));
    assert.match(html, /<dt>VP<\/dt><dd>8<\/dd>/);
    assert.match(html, /<dt>Fort · 100%<\/dt><dd>Level 3<\/dd>/);
    assert.equal(html.includes("<p>content</p>"), tab === "build");
  }
});

test("tabs: Build and Recruit only for your own province; trouble shows on the other tabs too", () => {
  const p = provinceInfo("prov_westmarch", ctx);
  assert.deepEqual(provinceTabs(p, true).map((t) => t.id), ["overview", "build", "recruit", "troops"]);
  assert.deepEqual(provinceTabs(p, false).map((t) => t.id), ["overview", "troops"]);
  assert.match(provincePanelHtml(p, { own: true, tab: "build", alert: "Besieged by <x>" }), /class="alert-strip" data-tab="overview">.*Besieged by &lt;x&gt;/);
  assert.doesNotMatch(provincePanelHtml(p, { own: true, alert: "Besieged" }), /alert-strip/);
});
