import test from "node:test";
import assert from "node:assert/strict";
import { passValue } from "../../ui/parts/cardDrag.js";
import { passNoteHtml, rosterCards, rosterHtml } from "../../ui/parts/unitCard.js";
import { orderFor } from "../../ui/orders.js";
import { rules } from "../helpers.js";

test("a card passes strength only to a damaged one of its kind", () => {
  assert.equal(passValue("levy_spearmen:c1", "levy_spearmen:c2", true), "levy_spearmen:c1:c2");
  assert.equal(passValue("levy_spearmen:c1", "levy_spearmen:c2", false), "");
  assert.equal(passValue("levy_spearmen:c1", "knights:c2", true), "");
  assert.equal(passValue("levy_spearmen:c1", "levy_spearmen:c1", true), "");
  const pass = { unit: "levy_spearmen", from: "c1", to: "c2" };
  assert.deepEqual(orderFor("PassStrength", "levy_spearmen:c1:c2", { province: null, army: "army_1" }).payload, { armyId: "army_1", ...pass });
  assert.deepEqual(orderFor("PassStrength", "levy_spearmen:c1:c2", { province: null, army: null, fleet: "fleet_1" }).payload, { fleetId: "fleet_1", ...pass });
});

test("the roster shows each company: its strength and its chevrons", () => {
  const army = { units: { levy_spearmen: 1.5 }, lost: { levy_spearmen: 0.5 }, men: { levy_spearmen: [{ id: "c1", hp: 1, xp: 5 }, { id: "c2", hp: 0.5, xp: 0 }] } };
  const cards = rosterCards(rules, army, "levy_spearmen");
  assert.deepEqual(cards.map((c) => c.rank?.name ?? ""), ["Silver", ""]);
  const units = [{ id: "levy_spearmen", name: "Levy Spearmen", count: 1.5, lost: 0.5, cards }];
  const html = rosterHtml(units, { pass: true });
  assert.equal(html.match(/data-company=/g).length, 2);
  assert.equal(html.match(/data-damaged/g).length, 1);
  assert.equal(html.match(/rank-2/g).length, 1);
  assert.match(html, /50%/);
  assert.match(passNoteHtml(units, true), /Drag a card/);
  assert.equal(passNoteHtml(units, false), "");
  assert.doesNotMatch(rosterHtml(units), /data-company/);
});
