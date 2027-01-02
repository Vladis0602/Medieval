// The Build page of the realm (D-183) and number groups (D-184).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, FORT_ID } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { createArmyGroups, groupKey } from "../../ui/armyGroups.js";
import { newWorks, pressWorks, worksHtml, worksInfo } from "../../ui/panels/works.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const G = "prov_greenwood", WM = "prov_westmarch";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const info = (s, o = {}) => worksInfo(ctx(s), { ...newWorks(), ...o });
const html = (s, o = {}, worksNotice = "") => { const works = { ...newWorks(), ...o }; return worksHtml(worksInfo(ctx(s), works), { works, worksNotice }); };

test("a tile per building, with the number of provinces where the engine allows it now", () => {
  const s = fresh();
  const own = Object.values(s.provinces).filter((p) => p.owner === "west").map((p) => p.id);
  const { tiles } = info(s);
  assert.ok(tiles.length > 3 && !tiles.some((t) => t.id === "repair"), "nothing is damaged");
  for (const t of tiles) {
    // Border forts have a row for every border instead (borderForts.test.js).
    const ok = t.id === "borderFort" ? t.rows.filter((r) => !r.blocked) : own.filter((provinceId) => !engine.checkOrder(s, order("player_1", "Build", { provinceId, building: t.id })));
    assert.equal(t.ready, ok.length, t.id);
    assert.ok(t.rows.every((r) => own.includes(r.pid)));
  }
});

test("the list: soonest repaid first, and a full stock changes the buttons but not the places", () => {
  const s = fresh();
  const pick = info(s).tiles.find((t) => t.rows.length > 1 && t.rows.every((r) => Number.isFinite(r.payback)))?.id;
  assert.ok(pick);
  const before = info(s, { pick }).picked.rows;
  assert.ok(before.every((r, i) => !i || r.payback >= before[i - 1].payback));
  for (const r of Object.keys(s.realms.west.resources)) s.realms.west.resources[r] = 0;
  assert.deepEqual(info(s, { pick }).picked.rows.map((r) => r.pid), before.map((r) => r.pid));
  const page = html(s, { pick });
  assert.doesNotMatch(page, /Not possible now \(/, "short of resources is not folded away");
  assert.match(page, new RegExp(`data-works="build:${before[0].pid}:${pick}" disabled`));
});

test("other obstacles are folded with their reason", () => {
  const s = fresh();
  s.provinces[G].recruitment = [];
  const unit = info(s, { kind: "recruit" }).tiles.find((t) => t.rows.some((r) => r.locked));
  assert.ok(unit, "a company that needs a building");
  assert.match(html(s, { kind: "recruit", pick: unit.id }), /Not possible now \(\d\)/);
  assert.doesNotMatch(html(s, { kind: "recruit", pick: unit.id, blocked: false }), /class="blocked">(Needs |Only in)/);
  assert.match(html(s, { kind: "recruit", pick: unit.id, blocked: true }), /class="blocked">(Needs |Only in)/);
});

test("repairs of every kind stand together", () => {
  let s = fresh();
  s.provinces[G].buildings = {};
  s.provinces[G].ruins = { lumber_camp: 1 };
  const t = info(s, { pick: "repair" }).picked;
  assert.deepEqual(t?.rows.map((r) => [r.pid, r.building]), [[G, "lumber_camp"]]);
  assert.match(html(s, { pick: "repair" }), /aria-label="Repair [^"]+ in Greenwood"/);
});

test("the buttons: pick, order, and a double click orders once", () => {
  const given = [];
  const orders = { give: (o) => given.push(o), clearNotice() {} };
  const selection = { works: newWorks() };
  const press = (works, at = 0, extra = {}) => pressWorks(/** @type {any} */ ({ dataset: { works, ...extra }, getAttribute: () => "false" }), { selection, orders, refresh() {}, now: () => at });
  assert.equal(press(undefined), false);
  assert.equal(press("pick:mine"), true);
  assert.equal(selection.works.pick, "mine");
  press(`build:${G}:${FORT_ID}`, 1000);
  press(`build:${WM}:${FORT_ID}`, 1100);
  assert.deepEqual(given, [{ type: "Build", payload: { provinceId: G, building: FORT_ID }, section: "works" }]);
  press("kind:recruit");
  assert.deepEqual([selection.works.kind, selection.works.pick], ["recruit", null]);
  press(`recruit:${G}:archers`, 2000);
  press(`recruit:${G}:archers`, 2100);
  assert.equal(given.length, 3, "two companies: the button stays where it is");
  press(undefined, 0, { fold: "works" });
  assert.equal(selection.works.blocked, true);
  assert.match(html(fresh(), {}, "Too <late>"), /role="alert">Too &lt;late&gt;/);
});

test("number keys: by their place on the keyboard; the number pad only as digits", () => {
  assert.equal(groupKey({ code: "Digit1" }), 1);
  assert.equal(groupKey({ code: "Numpad9", key: "9" }), 9);
  assert.equal(groupKey({ code: "Numpad7", key: "Home" }), null);
  assert.equal(groupKey({ code: "Digit0" }), null);
  assert.equal(groupKey({ code: "Digit1", altKey: true }), null);
  assert.equal(groupKey({ code: "KeyA" }), null);
});

test("number groups: kept for this game only, without armies that are gone", () => {
  const box = new Map();
  const storage = /** @type {any} */ ({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) });
  const g = createArmyGroups("game_1", storage);
  g.set(3, ["army_1", "army_2"]);
  assert.deepEqual(g.get(3, (id) => id !== "army_2"), ["army_1"]);
  assert.deepEqual(g.get(4, () => true), []);
  assert.deepEqual(createArmyGroups("game_1", storage).of("army_2"), ["3"]);
  assert.deepEqual(createArmyGroups("game_2", storage).of("army_2"), []);
  box.set("medieval.armyGroups", "{broken");
  assert.deepEqual(createArmyGroups("game_1", storage).of("army_1"), []);
});

test("companies nobody can train yet: what to build is said once, with a way there (D-316)", () => {
  const s = fresh();
  for (const p of Object.values(s.provinces)) if (p.owner === "west") p.buildings = {};
  const page = html(s, { kind: "recruit" });
  assert.match(page, /Build first, for better soldiers/);
  const { needs, tiles } = info(s, { kind: "recruit" });
  assert.ok(needs.length && needs.every((n) => n.units.length), "every need is for somebody");
  assert.equal(new Set(needs.map((n) => n.text)).size, needs.length);
  const [first] = needs, one = html(s, { kind: "recruit", pick: first.units[0].id });
  assert.equal(one.match(/data-works="need:/g).length, 1);
  assert.match(one, new RegExp(`data-works="build:${first.pid}:${first.building}"`));
  assert.doesNotMatch(one, /class="blocked">Needs /, "the provinces' reasons stay folded");
  const selection = { works: newWorks() };
  pressWorks(/** @type {any} */ ({ dataset: { works: `need:${first.building}` }, getAttribute: () => null }), { selection, orders: { clearNotice() {} }, refresh() {} });
  assert.deepEqual([selection.works.kind, selection.works.pick], ["build", first.building]);
  for (const p of Object.values(s.provinces)) if (p.owner === "west") p.buildings = Object.fromEntries(Object.keys(rules.buildings.buildings).map((b) => [b, 3]));
  assert.deepEqual(info(s, { kind: "recruit" }).needs, []);
  assert.ok(tiles[0].levy);
});

test("levies of the whole realm can be raised from the page (D-316)", () => {
  const s = fresh(), given = [];
  const t = info(s, { kind: "recruit" }).tiles.find((x) => x.levy && x.ready);
  const r = t.rows.find((x) => !x.blocked);
  assert.match(html(s, { kind: "recruit", pick: t.id }), new RegExp(`data-works="raise:${r.pid}:${t.id}:1"`));
  const selection = { works: newWorks() };
  const press = () => pressWorks(/** @type {any} */ ({ dataset: { works: `raise:${r.pid}:${t.id}:1` }, getAttribute: () => null }), { selection, orders: { give: (o) => given.push(o), clearNotice() {} }, refresh() {}, now: () => 9e6 });
  press();
  press();
  assert.equal(given.length, 1, "a double click raises once");
  assert.equal(engine.checkOrder(s, order("player_1", given[0].type, given[0].payload)), null);
});
