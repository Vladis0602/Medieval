import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shipPicture, unitPicture } from "../../ui/parts/icons.js";
import { portraitHtml, portraitSymbols } from "../../ui/parts/portraits.js";
import { rules } from "../helpers.js";

const symbols = portraitSymbols();
const drawn = (html) => symbols.includes(`<symbol id="${/href="#([^"]+)"/.exec(html)[1]}"`);

test("every unit and ship has a portrait, a unique unit that of the one it comes from", () => {
  for (const id of Object.keys(rules.units)) {
    assert.match(unitPicture(rules, id), /class="portrait"/, id);
    assert.ok(drawn(unitPicture(rules, id)), id);
  }
  for (const id of Object.keys(rules.sea.units)) assert.ok(drawn(shipPicture(rules, id)), id);
  assert.equal(unitPicture(rules, "chevaliers"), portraitHtml("knights"));
  assert.equal(shipPicture(rules, "longship"), portraitHtml("raider"));
});

test("a unit without a portrait falls back to its icon", () => {
  const more = { ...rules, units: { ...rules.units, camel_riders: { tags: ["Cav"] } } };
  assert.match(unitPicture(more, "camel_riders"), /class="icon icon-lg"/);
});

test("every colour of the portraits is defined", () => {
  const css = readFileSync("ui/manuscript.css", "utf8");
  for (const [, name] of symbols.matchAll(/var\((--art-[a-z]+)\)/g)) assert.ok(css.includes(`${name}:`), name);
});
