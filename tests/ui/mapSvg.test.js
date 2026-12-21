// The map SVG: provinces in realm colours, realm vs internal borders, terrain hints, escaping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createGame } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { buildMapSvg, createMapModel, mixColor, ownerBorders, PALETTE, provinceFill } from "../../ui/map/mapSvg.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const state = createGame(rules, world, { gameSeed: 1 });
const model = createMapModel(files.map);

const count = (s, re) => (s.match(re) ?? []).length;

test("every province is drawn once, filled with its owner's colour", () => {
  const svg = buildMapSvg(model, world, state);
  assert.equal(count(svg, /class="province"/g), 5);
  const fill = (id) => svg.match(new RegExp(`data-province="${id}" fill="(#[0-9a-f]{6})"`))[1];
  assert.equal(fill("prov_westmarch"), mixColor("#2f4f9e", PALETTE.parchment, PALETTE.tintShare));
  assert.equal(fill("prov_westmarch"), fill("prov_greenwood"), "same realm, same colour");
  assert.notEqual(fill("prov_westmarch"), fill("prov_ironhold"));
  assert.equal(fill("prov_fenmoor"), mixColor(PALETTE.neutral, PALETTE.parchment, PALETTE.tintShare), "minors are neutral");
});

test("terrain hints: a pattern per terrain that has one; plains have none", () => {
  const svg = buildMapSvg(model, world, state);
  for (const t of ["forest", "marsh", "hills", "mountains"]) assert.match(svg, new RegExp(`fill="url\\(#terrain-${t}\\)"`));
  assert.equal(count(svg, /class="terrain"/g), 4, "Westmarch is plains");
});

test("capitals get the capital mark; every seat gets a dot", () => {
  const svg = buildMapSvg(model, world, state);
  assert.equal(count(svg, /class="capital"/g), 2);
  assert.equal(count(svg, /class="capital-dot"/g), 2);
  assert.equal(count(svg, /class="seat"/g), 3);
});

test("realm borders follow ownership; borders inside a realm are drawn as internal", () => {
  const owner = (s) => (id) => s.provinces[id].owner;
  const before = ownerBorders(model, owner(state));
  // Internal: Westmarch–Greenwood (West) and Ironhold–Highcrag (East). The other four separate owners.
  assert.equal(count(before.internal, /M/g), 2);
  assert.equal(count(before.realm, /M/g), 4);
  const conquered = structuredClone(state);
  conquered.provinces.prov_fenmoor.owner = "west";
  const after = ownerBorders(model, owner(conquered));
  assert.equal(count(after.internal, /M/g), 4, "Fenmoor's borders with West's two provinces are now internal");
  assert.equal(count(after.realm, /M/g), 2, "only Greenwood–Ironhold and Fenmoor–Ironhold remain");
});

test("debug mode shows province ids", () => {
  assert.doesNotMatch(buildMapSvg(model, world, state), /prov_westmarch<\/tspan>/);
  assert.match(buildMapSvg(model, world, state, { debug: true }), /prov_westmarch<\/tspan>/);
});

test("names and colours from data files are escaped or checked", () => {
  const map = structuredClone(files.map);
  map.provinces[0].name = `<script>alert(1)</script> & "co"`;
  const scenario = structuredClone(files.scenario);
  scenario.realms[0].color = `red" onload="alert(1)`;
  const w = buildWorld(rules, map, scenario);
  const svg = buildMapSvg(createMapModel(map), w, createGame(rules, w, { gameSeed: 1 }));
  assert.doesNotMatch(svg, /<script>|onload=/);
  assert.match(svg, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;co&quot;/);
  assert.equal(provinceFill(w, "west"), mixColor(PALETTE.neutral, PALETTE.parchment, PALETTE.tintShare), "a bad colour falls back to neutral");
});

test("the Europe map builds: 73 provinces, coasts and off-map land", async () => {
  const eu = await loadMapFiles("europe", "1200");
  const w = buildWorld(rules, eu.map, eu.scenario);
  const svg = buildMapSvg(createMapModel(eu.map), w, createGame(rules, w, { gameSeed: 1 }));
  assert.equal(count(svg, /class="province"/g), 73);
  assert.match(svg, /class="coast" d="M/);
  assert.ok(svg.length < 400_000, `SVG is ${svg.length} bytes`);
});

test("mixColor", () => {
  assert.equal(mixColor("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mixColor("#2f4f9e", "#efe3c8", 1), "#2f4f9e");
});

test("terrain marks are fixed to the land: power-of-two tiles that change only out of bounds", async () => {
  const { terrainTile, SCREEN } = await import("../../ui/map/mapSvg.js");
  const isPow2 = (t) => Number.isInteger(Math.log2(t));
  for (const ppu of [0.3, 0.65, 1, 2.7, 8]) {
    const t = terrainTile(ppu);
    assert.ok(isPow2(t), `${t} at ppu ${ppu}`);
    assert.ok(t * ppu >= SCREEN.terrainTileMinPx && t * ppu <= SCREEN.terrainTileMaxPx, `${t * ppu} px on screen`);
  }
  // Zooming in a little keeps the tile, so the marks just grow with the land…
  const t = terrainTile(1);
  assert.equal(terrainTile(1.3, t), t);
  // …until the tile gets too large on screen: then it halves (the lattice nests, so marks stay put).
  assert.equal(terrainTile(SCREEN.terrainTileMaxPx / t + 0.5, t), t / 2);
  // During a drag or pinch the bounds are wider.
  assert.equal(terrainTile(SCREEN.terrainTileMaxPx / t + 0.5, t, true), t);
  const past = terrainTile(SCREEN.terrainTileGestureMaxPx / t + 0.5, t, true);
  assert.ok(past < t && isPow2(past), "a smaller power of two: every mark already drawn stays");
});
