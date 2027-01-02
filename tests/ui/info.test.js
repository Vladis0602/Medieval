// Explanations sit behind a small "i" and in tooltips (D-287): what moved there must stay reachable.
import test from "node:test";
import assert from "node:assert/strict";
import { infoHtml } from "../../ui/parts/info.js";
import { goodIconsHtml, amountsHtml } from "../../ui/parts/goods.js";
import { skillsHtml } from "../../ui/panels/characters.js";

test("the mark: a tooltip for the mouse, focus for the keyboard, words for a screen reader; nothing without a text", () => {
  const html = infoHtml(`A "rule" <b>`);
  assert.match(html, /tabindex="0" data-hint="A &quot;rule&quot; &lt;b&gt;" aria-label="A &quot;rule&quot; &lt;b&gt;"/);
  assert.equal(infoHtml(""), "");
});

test("goods as icons alone still have their names", () => {
  assert.match(goodIconsHtml(["iron"]), /data-hint="Iron"[\s\S]*sr-only">iron</);
  assert.equal(goodIconsHtml([]), "nothing");
  assert.match(amountsHtml({ gold: 5 }, String), /5<span class="sr-only"> gold</);
});

test("a trait's effect is its tooltip, on every chip", () => {
  const html = skillsHtml({ martial: 7, winsToGo: 1, traits: [{ id: "just", name: "Just", text: "+5 morale" }] }, "+10% damage");
  assert.match(html, /Martial 8 after 1 more victory/);
  assert.match(html, /tabindex="0" data-hint="\+5 morale"/);
});
