// The chronicle (D-257): a page for every day, told from the player's own log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine, days } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { chronicleDays, dayPage, reignPage } from "../../ui/chronicle.js";
import { armsPicture } from "../../ui/parts/arms.js";
import { chronicleHtml, reignShotHtml } from "../../ui/panels/chronicle.js";
import { fit, reignCard, wrap } from "../../ui/reignCard.js";
import { rules } from "../helpers.js";

const files = await loadMapFiles("europe_full", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const start = createEngine(rules, { world }).createGame({ gameSeed: 1, years: 1, players: [{ id: "player_1", realmId: "france" }] });
/** France's view: events as [day, type, payload], in order. */
const ctx = (day, events, more = {}) => ({
  world, rules, realmId: "france",
  state: { ...start, viewer: "france", time: days(day) - 1, events: events.map(([d, type, payload], i) => ({ id: `evt_${i + 1}`, type, time: days(d - 1) + i, payload })), ...more },
});
const own = (c, day) => dayPage(day, c).own.join(" ");
const others = (c, day) => dayPage(day, c).others.join(" ");
const taken = (provinceId, from, to) => ["ProvinceCaptured", { provinceId, from, to }];
const battle = (winner, companies = 5) => ["BattleResolved", {
  provinceId: "prov_paris", attacker: { realm: "england", armies: ["army_2"] }, defender: { realm: "france", armies: ["army_1"] }, winner, winnerRealm: winner === "a" ? "england" : "france",
  start: { a: { levy_spearmen: companies }, b: { levy_spearmen: companies } }, end: { a: {}, b: {} },
}];
const minor = world.realmIds.find((id) => world.realms[id].minor);

test("an ordinary day: battles, conquests, the court and the works, each once", () => {
  const c = ctx(3, [
    [2, "WarDeclared", { a: "england", b: "france", cause: "declared" }], [2, ...battle("b")], [2, ...battle("b", 1)],
    [2, ...taken("prov_london", "england", "france")], [2, ...taken("prov_wales", minor, "france")],
    [2, "BuildingCompleted", { realm: "france", provinceId: "prov_paris" }],
  ]);
  const text = own(c, 2);
  assert.match(text, /England declared war on us\./);
  assert.match(text, /The Army of Paris won the Battle of .+ against England\. There was one small fight\./);
  assert.match(text, /We took (Home Counties from England and Wales|Wales and Home Counties from England)\./);
  assert.match(text, /At home 1 building was finished\./);
  assert.deepEqual(dayPage(2, c).battles.map((b) => b.id), ["evt_2"]);
  assert.match(own(c, 1), /^Here begins the chronicle of France\./);
  assert.ok(own(c, 3).length > 20, "a day without news has its sentence too");
});

test("land that comes back the same day, and a battle fought twice, are told once", () => {
  const c = ctx(2, [[2, ...taken("prov_paris", "france", "england")], [2, ...taken("prov_paris", "england", "france")], [2, ...battle("a")], [2, ...battle("b")]]);
  assert.match(own(c, 2), /changed hands twice and is ours again\./);
  assert.match(own(c, 2), /against England was fought twice, and we won once\./);
  assert.doesNotMatch(own(c, 2), /We (took|lost)/);
});

test("news of the others stays apart; whoever is called joins a war", () => {
  const c = ctx(2, [
    [2, "WarDeclared", { a: "byzantium", b: "bulgaria", cause: "declared" }], [2, "WarDeclared", { a: "byzantium", b: "serbia", cause: "callToArms", caller: "bulgaria" }],
    [2, "WarDeclared", { a: "hungary", b: "bulgaria", cause: "callToArms", caller: "byzantium" }], [2, "WarDeclared", { a: "england", b: "scotland", cause: "callToArms", caller: "france" }],
  ]);
  assert.match(others(c, 2), /The Byzantine Empire declared war on Bulgaria\. Serbia joined the war of Bulgaria against the Byzantine Empire\. Hungary joined the war of the Byzantine Empire against Bulgaria\./);
  assert.doesNotMatch(own(c, 2), /Bulgaria/);
});

test("pages only up to today; the standing compares with the day before", () => {
  const c = ctx(3, [[3, ...taken("prov_london", "england", "france")]]);
  assert.deepEqual(chronicleDays(c), { days: 3, over: false });
  assert.match(dayPage(3, c).standing, /^So far today we hold \d+ victory points, \d+ more than the day before/);
  assert.match(dayPage(2, c).standing, /^At nightfall we held/);
  const h = chronicleHtml(3, c);
  assert.match(h, /data-page="2"/);
  assert.match(h, /data-page="4" disabled/);
});

test("the end belongs to the last day, and the reign gets its own page", () => {
  const end = days(28);
  const c = ctx(28, [[3, ...taken("prov_wales", minor, "france")], [4, ...battle("b", 6)]], { time: end, result: { reason: "yearEnd", allianceId: null, winners: ["byzantium"], at: end } });
  assert.deepEqual(chronicleDays(c), { days: 28, over: true });
  const page = reignPage(c), text = page.own.join(" ");
  assert.match(text, /France began with (\d+) provinces and ended with \d+\./);
  assert.match(text, /The first conquest was Wales, on day 3\. The greatest battle was the Battle of .+ on day 4, with 12 companies in the field\. We won it\./);
  assert.match(page.standing, /^The Byzantine Empire won\./);
  assert.match(chronicleHtml(29, c), /The whole reign/);
});

test("the reign as a picture: the last page and three numbers", () => {
  const c = ctx(28, [[3, ...taken("prov_wales", minor, "france")], [4, ...battle("b", 6)], [5, ...battle("a", 3)]], { result: { reason: "yearEnd", winners: ["byzantium"] } });
  const card = reignCard(c);
  assert.equal(card.title, world.realms.france.name);
  assert.equal(card.lead, "The Byzantine Empire won.");
  assert.match(card.text, /The first conquest was Wales/);
  assert.deepEqual(card.facts.slice(1), [["1", "battle won"], ["1", "province taken"]]);
  assert.match(card.facts[0].join(" "), /^\d+(st|nd|rd|th) of \d+ realms$/);
  assert.deepEqual([card.scene, card.file], ["defeat", "restless-crowns-france.png"]);
  assert.match(chronicleHtml(29, c), /data-keep/);
  assert.doesNotMatch(chronicleHtml(28, c), /data-keep/);
});

test("the text of the picture is broken into lines and shrinks until it fits", () => {
  assert.deepEqual(wrap("one two three four", (s) => s.length, (n) => (n ? 10 : 7)), ["one two", "three four"]);
  assert.deepEqual(wrap("unbreakable", (s) => s.length, () => 3), ["unbreakable"]);
  assert.deepEqual(wrap("", (s) => s.length, () => 3), []);
  assert.deepEqual(fit((s) => Array(s).fill("x"), { most: 9, least: 2, height: 25, leading: 1 }).size, 5);
  assert.equal(fit((s) => Array(s).fill("x"), { most: 9, least: 7, height: 25, leading: 1 }).size, 7, "never smaller than can be read");
});

test("the window of the picture: save always, send only where the device can", () => {
  const shot = { url: "blob:x", alt: "France <won>", file: { name: "a.png" } };
  assert.match(reignShotHtml(shot, { share: true }), /download="a\.png"[\s\S]*data-share/);
  assert.doesNotMatch(reignShotHtml(shot, { share: false }), /data-share|<won>/);
  assert.match(reignShotHtml("failed", { share: false }), /role="alert"/);
  for (const id of ["france", "nobody"]) assert.equal(armsPicture(id, "#123456").includes(encodeURIComponent(`href="#arms-${id}"`)), id === "france");
});

test("a day on which many swear alliances: one sentence for the others, our own in full", () => {
  const swear = (allianceId, ...members) => [2, "AllianceFormed", { allianceId, members, cause: "agreed" }];
  const four = [swear("al_1", "england", "scotland"), swear("al_2", "hungary", "serbia", "venice"), swear("al_3", "sweden", "norway"), swear("al_4", "france", "aragon")];
  const c = ctx(2, [...four, [2, "PeaceMade", { a: "kiev", b: "poland" }]]);
  assert.match(others(c, 2), /^3 alliances were sworn among the other realms, the largest by Hungary, Serbia and Venice\. Kiev and Poland made peace\.$/);
  assert.match(own(c, 2), /We swore an alliance with Aragon\./);
  assert.match(others(ctx(2, four.slice(0, 2)), 2), /England swore an alliance with Scotland\. Hungary swore/);
});
