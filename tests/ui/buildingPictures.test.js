import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildingPicture, iconSprite } from "../../ui/parts/icons.js";
import { buildingSymbols } from "../../ui/parts/buildingPictures.js";
import { portraitSymbols } from "../../ui/parts/portraits.js";
import { maxFortLevel } from "../../engine/index.js";
import { rules } from "../helpers.js";

const idOf = (html) => /href="#([^"]+)"/.exec(html)[1];
const { buildings, borderForts } = rules.buildings;

test("every building has its own picture, and it is in the page's sprite", () => {
  const sprite = iconSprite();
  const ids = [...Object.keys(buildings).filter((id) => id !== "fortifications"), "borderFort"];
  const used = ids.map((id) => idOf(buildingPicture(id)));
  assert.equal(new Set(used).size, ids.length);
  for (const id of used) assert.ok(sprite.includes(`<symbol id="${id}"`), id);
});

test("a fort's picture shows its level, in the province and on its borders", () => {
  for (const [building, levels] of [["fortifications", maxFortLevel(rules.buildings)], ["borderFort", borderForts.levels.length]]) {
    const used = Array.from({ length: levels }, (_, i) => idOf(buildingPicture(building, i + 1)));
    assert.equal(new Set(used).size, levels, building);
    for (const id of used) assert.ok(buildingSymbols().includes(`<symbol id="${id}"`), id);
    assert.equal(buildingPicture(building, 0), buildingPicture(building, 1));
  }
});

test("a building without a picture falls back to its icon", () => {
  assert.match(buildingPicture("alchemist"), /class="icon icon-lg"/);
});

test("no picture shares its id with a portrait, and every colour is defined", () => {
  const ids = [...`${portraitSymbols()}${buildingSymbols()}`.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const css = readFileSync("ui/manuscript.css", "utf8");
  for (const [, name] of buildingSymbols().matchAll(/var\((--art-[a-z]+)\)/g)) assert.ok(css.includes(`${name}:`), name);
});
