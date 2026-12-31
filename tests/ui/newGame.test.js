// The new-game screen and what a game starts from (M12, D-163).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMapList, loadWorld } from "../../host/loadGame.js";
import { difficultyText, newGameHtml, realmChoices, startView, yearsOf } from "../../ui/newGame.js";
import { askedFor, completeSetup, gameUrl, lastSetup, newGameUrl, pickScenario, rememberSetup } from "../../ui/setup.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const { world } = await loadWorld("tiny", "duel", { root: FIXTURE_MAPS, rules });
const MAPS = [{ id: "tiny", name: "Tiny", scenarios: [{ id: "duel", name: "Duel" }] }, { id: "big", name: "Big <map>", scenarios: [{ id: "a", name: "A" }, { id: "b", name: "B" }] }];
const usual = completeSetup(rules, world, []);

test("the first wish that exists wins; without one it is the first scenario", () => {
  assert.deepEqual(pickScenario(MAPS, []), { mapId: "tiny", scenarioId: "duel" });
  assert.deepEqual(pickScenario(MAPS, [{ mapId: null, scenarioId: null }, { mapId: "big", scenarioId: "b" }]), { mapId: "big", scenarioId: "b" });
  assert.deepEqual(pickScenario(MAPS, [{ mapId: "gone", scenarioId: "a" }, { mapId: "big", scenarioId: null }]), { mapId: "big", scenarioId: "a" });
  assert.deepEqual(pickScenario(MAPS, [{ scenarioId: "b" }]), { mapId: "big", scenarioId: "b" });
  assert.throws(() => pickScenario([], []), /no map/);
});

test("a setup is always playable, whatever the address or the browser's memory says", () => {
  assert.deepEqual(usual, { mapId: "tiny", scenarioId: "duel", realmId: "west", difficulty: "normal", pace: "swift", length: null, speed: "singleplayerDefault" });
  const bad = { realmId: "minor_fenmoor", difficulty: "toString", pace: "constructor", length: "toString", speed: "debugMax" };
  assert.deepEqual(completeSetup(rules, world, [bad, null, { realmId: 7 }]), usual);
  const ok = { realmId: "east", difficulty: "hard", pace: "blitz", length: "long", speed: "singleplayerFastest" };
  const playable = world.realms.east.playable;
  assert.deepEqual(completeSetup(rules, world, [bad, ok]), { ...usual, ...ok, realmId: playable ? "east" : "west" });
});

test("a game's address leads back into the same game, the new-game address to the screen", () => {
  const params = new URLSearchParams("debug=1&seed=5&realm=east");
  const setup = { ...usual, difficulty: "easy", pace: "blitz", speed: "singleplayerFast" };
  const url = gameUrl(params, setup);
  assert.deepEqual(askedFor(url), setup);
  assert.equal(gameUrl(params, { ...setup, length: "long" }).get("length"), "long");
  assert.deepEqual([url.get("debug"), url.get("seed")], ["1", "5"]);
  assert.equal(newGameUrl(new URLSearchParams("length=long")).has("length"), false);
  assert.equal(newGameUrl(url).toString(), "debug=1");
});

test("the last choice is remembered; a full or broken store does no harm", () => {
  const kept = {};
  const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  assert.equal(lastSetup(store), null);
  rememberSetup(usual, store);
  assert.deepEqual(lastSetup(store), usual);
  assert.equal(lastSetup({ getItem: () => "{broken" }), null);
  rememberSetup(usual, { setItem() { throw new Error("full"); } });
});

test("the choices show the scenario's own facts; realms you can't play come last", () => {
  const realms = realmChoices(rules, world);
  assert.deepEqual(realms.map((r) => r.playable), realms.map((r) => r.playable).sort((a, b) => b - a));
  const west = realms.find((r) => r.id === "west");
  assert.equal(west.provinces, world.provinceIds.filter((p) => world.scenario.provinces[p].owner === "west").length);
  assert.equal(west.vp, world.provinceIds.filter((p) => world.scenario.provinces[p].owner === "west").reduce((n, p) => n + world.provinces[p].vp, 0));
  assert.equal(startView(world).realms.west.capital, "prov_westmarch");
});

test("the screen: the chosen realm is unfolded, options are pressed, names are escaped", () => {
  const realms = realmChoices(rules, world).map((r) => ({ ...r, intro: "<b>rich</b>" }));
  const html = newGameHtml({ rules, world, maps: MAPS, setup: { ...usual, difficulty: "easy" }, realms, note: "" });
  assert.match(html, /data-realm="west" aria-pressed="true"/);
  assert.equal(html.match(/ng-details/g).length, 1);
  assert.match(html, /&lt;b&gt;rich/);
  assert.match(html, /data-difficulty="easy" aria-pressed="true"/);
  assert.match(html, /<option value="tiny\/duel" selected>/);
  assert.match(html, /Big &lt;map&gt;/);
  assert.doesNotMatch(newGameHtml({ rules, world, maps: MAPS.slice(0, 1), setup: usual, realms }), /<select/); // nothing to choose
});

test("a newcomer reads what the game is and finds realms for a first game, one of them chosen (D-316)", () => {
  const plain = newGameHtml({ rules, world, maps: MAPS, setup: usual, realms: realmChoices(rules, world) });
  assert.match(plain, /Rule a realm of the Middle Ages for .*most victory points wins\./);
  assert.doesNotMatch(plain, /first game/, "a scenario that names none has one plain list");
  const w = { ...world, scenario: { ...world.scenario, firstGame: ["nobody", "west"] } };
  assert.equal(completeSetup(rules, w, []).realmId, "west");
  const html = newGameHtml({ rules, world: w, maps: MAPS, setup: usual, realms: realmChoices(rules, w) });
  assert.ok(html.indexOf("Good for a first game") < html.indexOf('data-realm="west"') && html.indexOf('data-realm="west"') < html.indexOf("All other realms"));
  assert.equal(html.match(/data-realm="west"/g).length, 1);
});

test("the length of the match: the scenario's own unless you choose another (D-308)", () => {
  assert.equal(yearsOf(rules, world, usual), world.scenario.victory.matchYears, "no named length: the scenario's");
  assert.equal(yearsOf(rules, world, { length: "short" }), 1);
  const two = { ...world, scenario: { ...world.scenario, victory: { ...world.scenario.victory, matchYears: 2 } } };
  const setup = completeSetup(rules, two, []);
  assert.equal(setup.length, "standard");
  assert.equal(completeSetup(rules, two, [{ length: "long" }]).length, "long");
  const say = (length) => newGameHtml({ rules, world: two, maps: MAPS, setup: { ...setup, length }, realms: realmChoices(rules, two) });
  assert.match(say("standard"), /data-length="standard" aria-pressed="true"/);
  assert.match(say("standard"), /About 8 hours a game/);
  assert.match(say("short"), /About 4 hours a game/);
});

test("difficulty is told in plain words, from the data", () => {
  assert.equal(difficultyText({ startResourcesPct: 150, startMoraleAdd: 10 }), "You start with 50% more gold and goods and 10 more morale; the others start as usual.");
  assert.equal(difficultyText({ startResourcesPct: 70, startMoraleAdd: 0 }), "You start with 30% less gold and goods; the others start as usual.");
  assert.match(difficultyText(rules.data.difficulty.levels.normal), /as the scenario sets it/);
});

test("map/index.json lists every map and scenario file there is, the main map first", async () => {
  const { existsSync, readdirSync, readFileSync } = await import("node:fs");
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  const files = readdirSync("map", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => existsSync(`map/${a}/cut.json`) - existsSync(`map/${b}/cut.json`) || (a < b ? -1 : 1)).map((dir) => ({
    id: dir, name: read(`map/${dir}/map.json`).name,
    scenarios: readdirSync(`map/${dir}`).filter((f) => /^scenario-.*\.json$/.test(f)).sort().map((f) => { const s = read(`map/${dir}/${f}`); return { id: s.id, name: s.name }; }),
  }));
  assert.deepEqual(await loadMapList(), files, "run python3 tools/build_docs.py");
  assert.equal(pickScenario(files, []).mapId, "europe_full", "a new game starts on All Europe (D-239)");
  assert.equal(pickScenario(files, [{ mapId: "europe" }]).mapId, "europe", "the last choice counts");
});
