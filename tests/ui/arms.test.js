// The coats of arms (D-246).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ARMS_IDS, armsIcon, armsSymbols, hasArms, knowArms } from "../../ui/parts/arms.js";
import { iconSprite, realmShield } from "../../ui/parts/icons.js";

const scenarios = ["europe", "europe_full"].map((m) => JSON.parse(readFileSync(`map/${m}/scenario-1200.json`, "utf8")));

test("every realm has arms, and a colour no other realm of its scenario has", () => {
  for (const { realms } of scenarios) {
    for (const r of realms) assert.ok(hasArms(r.id), r.id);
    assert.equal(new Set(realms.map((r) => r.color.toLowerCase())).size, realms.length);
  }
});

test("every coat of arms has its source or reason written down", () => {
  const doc = readFileSync("docs/COATS_OF_ARMS.md", "utf8");
  assert.equal((doc.match(/^\| (?!Realm|-)/gm) ?? []).length, ARMS_IDS.length);
});

test("the sprite holds all that the arms refer to", () => {
  const svg = iconSprite(), ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  for (const [, ref] of armsSymbols().matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(ref), ref);
  for (const id of ARMS_IDS) assert.ok(ids.has(`arms-${id}`), id);
  assert.doesNotMatch(svg, /undefined|NaN/);
});

test("a shield shows the arms of the realm with that colour, or a plain shield", () => {
  knowArms([{ id: "hungary", color: "#3D8B4F" }, { id: "atlantis", color: "#123456" }]);
  assert.match(realmShield("#3d8b4f"), /--realm:#3d8b4f.*#arms-hungary/);
  assert.match(realmShield("#123456"), /#icon-shield/);
  assert.match(realmShield(null), /#icon-shield/);
  assert.equal(armsIcon(undefined), "");
  assert.equal(hasArms("constructor"), false);
});
