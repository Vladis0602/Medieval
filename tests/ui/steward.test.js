// The menu's steward part and the strip while one rules (M11, D-158).
import { test } from "node:test";
import assert from "node:assert/strict";
import { stewardBarHtml, stewardHtml, stewardInfo } from "../../ui/panels/steward.js";
import { rules } from "../helpers.js";

const ctx = (steward, extra = {}) => ({ engine: { rules }, playerId: "p", state: { result: null, realms: { west: { status: "active" } }, players: { p: { realmId: "west", steward } }, ...extra } });

test("choosing a steward, and taking the realm back", () => {
  const info = stewardInfo(ctx(null));
  const html = stewardHtml(info, { chosen: "merchant", notice: "<no>" });
  assert.equal(html.match(/<option/g).length, rules.data.bots.stewards.length);
  assert.match(html, /value="merchant" selected[\s\S]*avoids war[\s\S]*data-steward="over">[\s\S]*&lt;no&gt;/);
  assert.equal(stewardBarHtml(info), "");
  const ruled = stewardInfo(ctx({ personality: "defensive", since: 0 }));
  assert.match(stewardHtml(ruled, { chosen: "" }), /Cautious, since Day 1[\s\S]*data-steward="back"/);
  assert.match(stewardBarHtml(ruled), /Cautious[\s\S]*data-steward="back"/);
  assert.match(stewardHtml(stewardInfo(ctx(null, { result: {} })), { chosen: "" }), / disabled>Hand over/);
});
