// Characters in the province window (M8, D-128). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { characterHtml, characterInfo, traitText } from "../../ui/panels/characters.js";
import { rules } from "../helpers.js";

test("every trait and every one of its effects has words", () => {
  for (const [id, t] of Object.entries(rules.data.traits.traits)) {
    const words = traitText(rules, id).split(", ");
    assert.equal(words.length, Object.keys(t.effects).length + (id === "siege_engineer" ? 1 : 0), id);
    assert.ok(words.every(Boolean));
  }
  assert.equal(traitText(rules, "brave"), "+10% melee damage, +50% risk of being killed or captured");
  assert.match(traitText(rules, "siege_engineer"), /−40% time to build siege engines/);
});

test("a character: name, role, age, martial and traits, names escaped", () => {
  const html = characterHtml(characterInfo(rules, { id: "char_1", name: "A <b>", role: "commander", age: 40, martial: 7, traits: ["cavalry_master"] }));
  assert.match(html, /A &lt;b&gt;/);
  assert.match(html, /<span class="muted">40<\/span>[\s\S]*Martial <\/span>7</);
  assert.match(html, /data-hint="\+15% cavalry damage[^"]*">[\s\S]*Cavalry Master<span class="sr-only">: \+15% cavalry damage/);
});
