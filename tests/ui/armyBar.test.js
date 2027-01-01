// The army bar (M5.5, D-108): commands with reasons, splitting, merging and holding a road. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { orderFor } from "../../ui/orders.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
/** A second own army beside army_1. */
function pair() {
  const s = fresh();
  s.armies.army_8 = { ...structuredClone(s.armies.army_1), id: "army_8", commanderId: null };
  return s;
}

test("commands that can't be used stay pressable and say why", () => {
  const a = armyInfo("army_1", null, ctx(fresh()));
  assert.equal(a.blocked.halt, "It isn't marching");
  assert.equal(a.blocked.merge, "No other army of yours is here");
  assert.equal(a.blocked.move, undefined);
  assert.equal(a.blocked.split, undefined);
  const html = armyBarHtml(a);
  assert.match(html, /data-command="halt" aria-disabled="true"/);
  assert.doesNotMatch(html, /data-command="split" aria-disabled/);
  assert.doesNotMatch(html, / disabled/);
});

test("from the army to the province it is in (D-288)", () => {
  const a = armyInfo("army_1", null, ctx(fresh()));
  assert.match(armyBarHtml(a), new RegExp(`data-province="${a.province.id}" aria-label="Open `));
});

test("a marching army must halt before it splits or merges", () => {
  const s = engine.applyOrder(pair(), order("player_1", "Move", { armyId: "army_1", provinceId: GW }), 0).state;
  const a = armyInfo("army_1", null, ctx(s));
  assert.equal(a.blocked.split, "Halt the army first");
  assert.equal(a.blocked.merge, "Halt the army first");
  assert.equal(a.blocked.halt, undefined);
  assert.deepEqual(armyInfo("army_8", null, ctx(s)).together, [], "it has left");
});

test("splitting: whole companies only, one must stay, and the engine accepts what the card offers", () => {
  const s = fresh();
  s.armies.army_1.units = { knights: 2, levy_spearmen: 2.6 };
  const a = armyInfo("army_1", null, ctx(s));
  const none = armyBarHtml(a, { mode: "split" });
  assert.match(none, /data-split-go disabled/);
  assert.match(none, /data-split-unit="levy_spearmen" data-by="1" data-max="2"/);
  assert.match(none, /0 \/ 3/);
  const split = { knights: 2, levy_spearmen: 2 };
  assert.match(armyBarHtml(a, { mode: "split", split }), /data-split-go>.*Split off 4 companies/);
  const o = orderFor("Split", "", { province: null, army: "army_1", split });
  const r = engine.applyOrder(s, order("player_1", o.type, o.payload), 0);
  assert.equal(r.ok, true, r.reason);
  s.armies.army_1.units = { knights: 2 };
  const all = armyBarHtml(armyInfo("army_1", null, ctx(s)), { mode: "split", split: { knights: 2 } });
  assert.match(all, /At least one company must stay/);
  assert.match(all, /data-split-go disabled/);
  s.armies.army_1.units = { knights: 1 };
  assert.equal(armyInfo("army_1", null, ctx(s)).blocked.split, "One company can't be split");
});

test("merging: the other army joins the selected one", () => {
  const s = pair();
  const a = armyInfo("army_1", null, ctx(s));
  assert.deepEqual(a.together.map((b) => b.id), ["army_8"]);
  assert.match(armyBarHtml(a, { mode: "merge" }), /data-merge="army_8"/);
  const full = pair();
  full.armies.army_8.units = { knights: 20 };
  const f = armyInfo("army_1", null, ctx(full));
  assert.match(f.blocked.merge, /at most 20 companies/);
  assert.match(armyBarHtml(f, { mode: "merge" }), /data-merge="army_8" disabled>.*too large together/);
  const o = orderFor("Merge", "army_8", { province: null, army: "army_1" });
  const r = engine.applyOrder(s, order("player_1", o.type, o.payload), 0);
  assert.equal(r.ok, true, r.reason);
  assert.ok(r.state.armies.army_1 && !r.state.armies.army_8);
});

test("the province is the target; holding the road is a choice, short of the border", () => {
  const s = fresh();
  const go = armyInfo("army_1", { province: GW }, ctx(s));
  assert.equal(go.order.target, GW);
  assert.deepEqual(go.holdRoad.road, { a: WM, b: GW, f: 0.45 });
  assert.match(armyBarHtml(go, { mode: "move" }), /data-hold="1" aria-pressed="false"/);
  const hold = armyInfo("army_1", { province: GW }, ctx(s), { hold: true });
  assert.match(hold.order.target, /^road:/);
  assert.match(armyBarHtml(hold, { mode: "move" }), /<h3>Hold the road from Westmarch to Greenwood<\/h3>[\s\S]*Stops on Westmarch's side/);
  const near = { a: WM, b: GW, f: 0.7 };
  assert.deepEqual(armyInfo("army_1", { province: GW }, ctx(s), { near }).holdRoad.road, near, "the spot tapped");
  const stop = armyInfo("army_1", { province: GW }, ctx(s), { near, hold: true });
  assert.match(armyBarHtml(stop, { mode: "move" }), /data-hold="1" aria-pressed="true">[\s\S]*Stop at this point/);
  assert.equal(armyInfo("army_1", { road: near }, ctx(s)).holdRoad, null, "already a road");
});

test("someone else's army: what is seen, no commands", () => {
  const html = armyBarHtml(armyInfo("army_2", null, ctx(fresh())), { mode: "move" });
  assert.match(html, /class="plain unit-cards roster"/);
  assert.doesNotMatch(html, /data-command|data-army-cancel/);
});

test("the roster: a card for every company, the commander first (D-262)", () => {
  const s = fresh(), a = s.armies.army_1;
  a.units = { levy_spearmen: 2.4, knights: 2 };
  a.lost = { levy_spearmen: 0.6 };
  const lord = Object.values(s.characters).find((c) => c.id === a.commanderId) ?? Object.values(s.characters)[0];
  a.commanderId = lord.id;
  const cards = (html) => [...html.matchAll(/<li class="(unit-card[^"]*)"[^>]*?(?:data-tip="([^"]*)"[^>]*)?>/g)].map((m) => m[2] ?? m[1]);
  const info = armyInfo("army_1", null, ctx(s)), html = armyBarHtml(info);
  assert.deepEqual(cards(html), ["unit-card is-single is-commander", ...Array(3).fill("unit:levy_spearmen"), ...Array(2).fill("unit:knights")]);
  assert.equal(html.match(/unit-count">80%/g).length, 3, "companies of a kind share their losses");
  assert.doesNotMatch(html, /×\d/);
  assert.match(html, /class="card-cover" data-command="commander"/);
  a.commanderId = null;
  const without = armyBarHtml(armyInfo("army_1", null, ctx(s)));
  assert.match(without, /is-commander is-empty" data-hint="No commander: −10% damage\. Click to choose one\."[\s\S]*data-command="commander"/, "an empty place to fill (D-342)");
  assert.match(html, /data-tip="unit:knights"[\s\S]*?<span class="sr-only">Knights<\/span>/, "the name is for screen readers and the tooltip");
  assert.doesNotMatch(html, /unit-name/);
});
