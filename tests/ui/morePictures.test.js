// Faces, seasons, arms in the news, pictures of advice, icons of traits and goods (D-285).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adviceList } from "../../ui/advice.js";
import { noticeSign } from "../../ui/notifications/view.js";
import { otherRealm } from "../../ui/notifications/rules.js";
import { advisorHtml } from "../../ui/panels/advisor.js";
import { traitIcon } from "../../ui/panels/characters.js";
import { goodsHtml } from "../../ui/parts/goods.js";
import { iconSprite } from "../../ui/parts/icons.js";
import { peopleSymbols, personHtml } from "../../ui/parts/people.js";
import { seasonHtml, seasonSymbols } from "../../ui/parts/seasonPictures.js";
import { rules } from "../helpers.js";

const sprite = iconSprite(), ref = (html) => /href="#([^"]+)"/.exec(html)?.[1];
const drawn = (html) => sprite.split(`<symbol id="${ref(html)}"`).length === 2;
const world = { realms: { me: { name: "Me", color: "#111111" }, foe: { name: "Foe", color: "#222222" }, pal: { name: "Pal", color: "#333333" } } };

test("a lord keeps his face, faces differ, and age turns the hair grey", () => {
  const ids = Array.from({ length: 40 }, (_, i) => `char_${i}`), face = (id, age = 30) => personHtml({ id, role: "commander", age });
  assert.equal(face("char_1"), face("char_1", 31));
  assert.ok(new Set(ids.map((id) => face(id))).size >= 8);
  assert.match(face("char_1", 60), /--hair:var\(--art-white\)/);
  for (const id of ids) for (const role of ["ruler", "commander"]) for (const captive of [false, true]) assert.ok(drawn(personHtml({ id, role }, { captive })), id);
  assert.notEqual(ref(personHtml({ id: "a", role: "ruler" })), ref(personHtml({ id: "a", role: "ruler" }, { captive: true })));
  assert.doesNotMatch(personHtml({ id: "a", role: "ruler" }, { color: `red" onload="x` }), /onload/);
});

test("every season has a picture, and every colour used is defined", () => {
  for (const s of Object.keys(rules.terrain.seasons.movement.plains)) assert.ok(drawn(seasonHtml(s)), s);
  assert.equal(seasonHtml("monsoon"), "");
  const css = readFileSync("ui/manuscript.css", "utf8");
  for (const [, name] of (peopleSymbols() + seasonSymbols()).matchAll(/var\((--art-[a-z]+)\)/g)) assert.ok(css.includes(`${name}:`), name);
});

test("every trait has an icon", () => {
  for (const id of Object.keys(rules.data.traits.traits)) assert.ok(drawn(traitIcon(id)), id);
  assert.equal(traitIcon("unheard_of"), "");
});

test("news shows the arms of the other realm, never the player's own", () => {
  const of = (payload) => otherRealm(payload, { world, realmId: "me" })?.id;
  assert.equal(of({ attacker: { realm: "me" }, defender: { realm: "foe" } }), "foe");
  assert.equal(of({ attacker: { realms: ["foe", "pal"] }, defender: { realms: ["me"] } }), "foe");
  assert.equal(of({ from: "me", to: "pal" }), "pal");
  assert.equal(of({ realm: "me", provinceId: "prov_x" }), undefined);
  assert.equal(of({ winners: ["me", "pal"] }), undefined, "the player's victory is his own");
  assert.match(noticeSign({ icon: "swords", realm: { id: "foe", color: "#222222" } }), /has-arms.*--realm:#222222.*icon-swords/);
  assert.match(noticeSign({ icon: "clock", season: "winter" }), /class="portrait"/);
  assert.doesNotMatch(noticeSign({ icon: "build" }), /has-arms/);
});

test("advice shows what it is about", () => {
  const state = { armies: {}, characters: {}, proposals: {}, provinces: { p: { fortLevel: 1, borderForts: { q: { level: 2 } } } } };
  const ctx = { world: { realms: world.realms, provinces: { p: { name: "Place" }, q: { name: "There" } }, seas: { zones: {} } }, engine: { rules }, state, playerId: "x" };
  const sign = (type, payload) => advisorHtml(adviceList([{ type, payload, why: "Farmland 2 in Place: good" }], [], ctx), "", { rules, world });
  assert.match(sign("Build", { provinceId: "p", building: "fortifications" }), /fort_2/);
  assert.match(sign("Build", { provinceId: "p", building: "borderFort", toward: "q" }), /border_3/);
  assert.match(sign("Recruit", { provinceId: "p", unit: "longbowmen" }), /portrait-levy_bowmen/);
  assert.match(sign("BuildShip", { provinceId: "p", ship: "cog" }), /portrait-cog/);
  assert.match(sign("DeclareWar", { realmId: "foe" }), /--realm:#222222/);
  assert.match(sign("SetTaxes", { level: "low" }), /icon-gold/);
});

test("goods stand as icon and word", () => {
  assert.match(goodsHtml(["iron"]), /icon-iron.*iron/);
  assert.equal(goodsHtml([]), "nothing");
});
