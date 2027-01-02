// Figurines of the armies (D-284): which one stands for an army, and how shields and figurines change over.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { armyLook, armyMarkers, FIGURES_PPU, MARKER, markerAt } from "../../ui/map/armies.js";
import { FIGURE_KINDS, figureKind, figureSvg, figureSymbols } from "../../ui/parts/figures.js";
import { iconSprite } from "../../ui/parts/icons.js";
import { rules } from "../helpers.js";

const kind = (units, commanderId = null) => figureKind(rules.units, { units, commanderId });

test("an army shows its commander, else the unit with the most companies", () => {
  assert.equal(kind({ knights: 5 }, "char_1"), "commander");
  assert.equal(kind({ levy_spearmen: 3, light_cavalry: 5 }), "rider");
  assert.equal(kind({ levy_spearmen: 5, light_cavalry: 3 }), "spear");
  assert.equal(kind({ levy_spearmen: 1.9, knights: 2 }), "knight", "a damaged company counts as one, and the better unit wins a tie");
});

test("an army too far away to make out is a hooded man, with or without a commander", () => {
  assert.equal(figureKind(rules.units, { units: null, commanderId: null }), "unknown");
  assert.equal(figureKind(rules.units, undefined), "unknown");
});

test("every unit has a figure, a unique one like the unit it comes from", () => {
  for (const id of Object.keys(rules.units)) assert.ok(FIGURE_KINDS.includes(kind({ [id]: 1 })) && kind({ [id]: 1 }) !== "unknown", id);
  assert.equal(kind({ genoese_crossbowmen: 1 }), "crossbow");
  assert.equal(kind({ longbowmen: 1 }), "bow");
  assert.equal(kind({ trebuchet: 1 }), "siege");
  assert.equal(kind({ men_at_arms: 1 }), "sword");
});

test("every figure is in the page's sprite once, and its colours are defined", () => {
  const sprite = iconSprite(), css = readFileSync("ui/manuscript.css", "utf8");
  for (const k of FIGURE_KINDS) assert.equal(sprite.split(`<symbol id="${/href="#([^"]+)"/.exec(figureSvg(k, "#123456"))[1]}"`).length, 2, k);
  for (const [, name] of figureSymbols().matchAll(/var\((--art-[a-z]+)\)/g)) assert.ok(css.includes(`${name}:`), name);
});

test("shields from afar, figurines near by, which grow and need more room", () => {
  const far = armyLook(FIGURES_PPU - 0.01), near = armyLook(FIGURES_PPU), close = armyLook(9);
  assert.deepEqual([far.figures, far.height, far.spacing], [false, MARKER.height, MARKER.spacing]);
  assert.ok(near.figures && near.spacing > far.spacing && close.scale > near.scale && close.scale < 1.3);
  const army = (id) => ({ id, owner: "west", role: "field", location: "p", units: { knights: 1 }, move: null, road: null });
  const at = armyMarkers({ p: [0, 0] }, { armies: { a: army("a"), b: army("b") } }, 0, undefined, 0, near.spacing);
  assert.equal(at[1].dx - at[0].dx, near.spacing);
});

test("a figurine is caught by its head and its feet", () => {
  const m = { id: "a", x: 0, y: 0, dx: 0, dy: 0, height: 52 }, same = (x, y) => [x, y];
  for (const y of [-52, -26, 0]) assert.equal(markerAt([m], same, 0, y, MARKER.hitMouse), "a", String(y));
  assert.equal(markerAt([m], same, 30, -26, MARKER.hitMouse), null);
});

test("on a road or a sea route, not in a town, an army is marked as on its way (D-341)", () => {
  const ways = { at: (_a, _b, f) => [f * 10, 0] }, army = (id, more) => ({ id, owner: "x", role: "field", location: "p", units: { men_at_arms: 1 }, move: null, road: null, ...more });
  const leg = { a: "p", b: "q", fromFrac: 0, toFrac: 1, startAt: 0, endAt: 10, departAt: 0, arriveAt: 10 };
  const at = armyMarkers({ p: [0, 0], q: [10, 0] }, { armies: { a: army("a"), b: army("b", { road: { a: "p", b: "q", f: 0.3 } }), c: army("c", { move: { leg } }) } }, 5, ways);
  assert.deepEqual(at.map((m) => m.onWay), [false, true, true]);
  const css = readFileSync(new URL("../../ui/manuscript.css", import.meta.url), "utf8");
  assert.ok(figureSymbols().includes(`id="feet"`) && css.includes("url(#feet)"), "the fade at the feet is in the sprite");
});
