import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { landPictureHtml, sceneHtml } from "../../ui/parts/pictures.js";

const file = (html) => /src="([^"]+)"/.exec(html)[1];
const { terrains } = JSON.parse(readFileSync("engine/data/terrain.json", "utf8"));

test("every terrain, a capital and every scene has its picture, and none is left over", () => {
  const all = [...terrains.map((terrain) => landPictureHtml({ terrain })), landPictureHtml({ terrain: "plains", capital: true }), ...["battle", "storm", "sea", "victory", "defeat"].map(sceneHtml)].map(file);
  for (const f of all) assert.ok(existsSync(f), f);
  assert.equal(new Set(all).size, readdirSync("ui/assets/pictures").length);
});

test("a terrain without a picture shows none, and pictures are only decoration", () => {
  assert.equal(landPictureHtml({ terrain: "desert" }), "");
  assert.match(landPictureHtml({ terrain: "forest" }), / alt=""/);
  assert.match(sceneHtml("sea"), / alt=""/);
});
