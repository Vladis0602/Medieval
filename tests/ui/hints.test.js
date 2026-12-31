// Hints for the first game (M12, D-166): which one comes when, and when it is learned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isHungry, lossesNow } from "../../ui/panels/losses.js";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { HINT_IDS, hintHtml, learned, nextHint, restAfter } from "../../ui/panels/hints.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";
import * as sea from "../fixtures/seaWorld.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", IH = "prov_ironhold", FM = "prov_fenmoor";
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const ctx = (state) => ({ world, engine, state: engine.visibleState(state, "player_1"), playerId: "player_1" });
const run = (s, type, payload) => { const r = engine.applyOrder(s, order("player_1", type, payload), s.time); assert.equal(r.ok, true, r.reason); return structuredClone(r.state); };
const hint = (s, seen = ["start"], touch = false) => nextHint(ctx(s), { seen, touch });
const only = (id) => HINT_IDS.filter((x) => x !== id);

test("a new game: the goal first, then one step after the other", () => {
  const s = fresh();
  assert.equal(hint(s, []).id, "start");
  assert.equal(hint(s, []).go, null);
  assert.match(hint(s, []).text, /Space/);
  assert.doesNotMatch(hint(s, [], true).text, /Space/, "no keys on a touch screen");
  assert.deepEqual(hint(s).go, { kind: "build", id: WM });
  assert.equal(hint(s, ["start", "build", "march"]).id, "levies");
  assert.match(hint(s, ["start", "build", "march"]).text, /40% less gold and grain, twice that in Autumn/);
  assert.equal(hint(s, HINT_IDS), null);
});

test("doing it teaches it: building, marching and calling levies", () => {
  let s = fresh();
  assert.deepEqual(learned(ctx(s), []), []);
  s = run(s, "RaiseLevies", { provinceId: WM, units: { levy_spearmen: 1 } });
  assert.deepEqual(learned(ctx(s), []), ["levies"]);
  assert.deepEqual(learned(ctx(s), ["levies"]), []);
  s = run(s, "Move", { armyId: "army_1", provinceId: FM });
  assert.deepEqual(learned(ctx(s), []), ["march", "levies"]);
});

test("what happens now comes before the first steps: supply abroad, a siege, a captured province", () => {
  let s = fresh();
  delete s.armies.army_2; // the army that would relieve it
  s.armies.army_1.location = IH;
  assert.equal(hint(s).id, "hungry");
  s.armies.army_1.units = { men_at_arms: 1 };
  assert.equal(hint(s).id, "supply");
  s = structuredClone(engine.advanceTo(s, days(0.5)).state ?? engine.advanceTo(s, days(0.5)));
  const h = hint(s);
  assert.equal(h.id, "siege");
  assert.deepEqual(h.go, { kind: "army", id: "army_1" });
  assert.match(h.text, /Ironhold/);
  const crowd = structuredClone(s);
  crowd.armies.army_1.units = { men_at_arms: 8 };
  assert.ok(isHungry(lossesNow(crowd.armies.army_1, ctx(crowd))));
  assert.equal(hint(crowd).id, "siege", "a hungry army that starves out a fort isn't told to move on");
  s.provinces[WM].captureChoice = { realm: "west", until: s.time + days(1) };
  assert.equal(hint(s).id, "choice");
});

test("levies standing at home for a day are to be sent back", () => {
  let s = run(fresh(), "RaiseLevies", { provinceId: WM, units: { levy_spearmen: 1 } });
  const later = (d) => { const r = engine.advanceTo(s, days(d)); return structuredClone(r.state ?? r); };
  const early = later(0.5);
  assert.equal(hint(early, only("disband")), null);
  const s2 = later(2);
  for (const p of Object.values(s2.provinces)) if (p.owner === "west") p.occupation = null;
  assert.equal(hint(s2, only("disband"))?.id, "disband");
});

test("no hints under a steward, after a fall or after the end", () => {
  const s = fresh();
  const no = (change) => { const c = ctx(structuredClone(s)); c.state = structuredClone(c.state); change(c.state); assert.equal(nextHint(c, { seen: [] }), null); };
  no((v) => { v.players.player_1.steward = { personality: "x", since: 0 }; });
  no((v) => { v.realms.west.status = "eliminated"; });
  no((v) => { v.result = { reason: "yearEnd", winners: ["east"], at: 0 }; });
});

test("at war with a neighbour: a border fort, until one is begun", () => {
  let s = fresh();
  s.realms.west.resources = { ...s.realms.west.resources, gold: 5000, timber: 5000 };
  s.relations = {};
  assert.equal(hint(s, only("fort")), null, "at peace");
  s = fresh();
  s.realms.west.resources = { ...s.realms.west.resources, gold: 5000, timber: 5000 };
  const h = hint(s, only("fort"));
  assert.equal(h.go.kind, "build");
  assert.match(h.text, /Ironhold/);
  assert.ok(!learned(ctx(s), []).includes("fort"));
  s = run(s, "Build", { provinceId: h.go.id, building: "borderFort", toward: IH });
  assert.ok(learned(ctx(s), []).includes("fort"));
});

test("the sea: Ports for those with a coast, and raiders while they are there", () => {
  const see = (s) => ({ world: sea.world, engine: sea.engine, state: sea.engine.visibleState(s, "p_west"), playerId: "p_west" });
  const at = (s, id) => nextHint(see(s), { seen: only(id) });
  let s = sea.setup({ wars: [["west", "east"]] });
  assert.deepEqual(at(s, "sea").go, { kind: "build", id: sea.WM });
  assert.equal(at(s, "raiders"), null);
  sea.fleet(s, "east", sea.W, { raider: 2 }, "raid");
  assert.deepEqual(at(s, "raiders").go, { kind: "overview", id: sea.WM });
  s.events.push({ id: "e", time: s.time, type: "ShipBuilt", payload: { realm: "west", provinceId: sea.WM } });
  assert.ok(learned(see(s), []).includes("sea"));
});

test("every realm of the real maps gets a first march, and names are escaped", async () => {
  for (const [mapId, overSea, hemmedIn] of [["europe_full", ["sweden", "norway"], ["portugal", "almohads", "sicily", "leon", "bohemia"]], ["europe", [], []]]) {
    const { world: w } = await loadWorld(mapId, "1200");
    const e = createEngine(rules, { world: w });
    const texts = Object.fromEntries(w.realmIds.filter((r) => !w.realms[r].minor).map((realmId) => {
      const s = e.createGame({ gameSeed: 1, players: [{ id: "p", realmId }] });
      return [realmId, nextHint({ world: w, engine: e, state: e.visibleState(s, "p"), playerId: "p" }, { seen: only("march") })?.text ?? ""];
    }));
    assert.deepEqual(Object.keys(texts).filter((r) => !texts[r]), [], mapId);
    assert.deepEqual(Object.keys(texts).filter((r) => /over the sea/.test(texts[r])), overSea, "no free land next door: by ship (D-238)");
    assert.deepEqual(Object.keys(texts).filter((r) => /Find an ally/.test(texts[r])), hemmedIn, "only realms around: diplomacy (D-242)");
  }
  assert.match(hintHtml({ id: "x", title: "<b>", text: "<i>", go: null }), /&lt;b&gt;[\s\S]*&lt;i&gt;/);
});

test("on a phone a hint is one line until it is tapped (D-226)", () => {
  const h = hint(fresh(), []);
  const folded = hintHtml(h, { fold: true });
  assert.match(folded, /data-hint-more/);
  assert.ok(folded.includes(h.title) && !folded.includes("data-hint-ok"), "the title, and nothing that dismisses it unread");
  assert.equal(hintHtml(h, { fold: true, open: true }), hintHtml(h), "opened it is the whole card");
});

test("a hint nobody follows steps back after a day and leaves room for the next (D-321)", () => {
  const s = fresh();
  assert.equal(restAfter({ id: "build", since: days(2) }, days(2.9)), null);
  assert.deepEqual(restAfter({ id: "build", since: days(2) }, days(3)), { until: days(6), once: false });
  assert.equal(restAfter({ id: "speed", since: 0 }, days(1)).once, true, "said once");
  assert.equal(nextHint(ctx(s), { seen: ["start"], resting: ["build"] }).id, "march");
});

test("orders given and all under way: the faster speeds, once (D-321)", () => {
  let s = run(fresh(), "Move", { armyId: "army_1", provinceId: FM });
  assert.equal(hint(s, only("speed")), null, "nothing is being built yet");
  s.events.push({ id: "e", time: s.time, type: "ConstructionStarted", payload: { realm: "west", provinceId: WM, building: "farmland" } });
  assert.match(hint(s, only("speed")).text, /2 or 4 times as fast[^.]*F2 and F3/);
  assert.doesNotMatch(hint(s, only("speed"), true).text, /F\d/);
  assert.ok(learned({ ...ctx(s), fast: true }, []).includes("speed"));
});

test("levies are spoken of in war only (D-321)", () => {
  const s = fresh();
  assert.equal(hint(s, only("levies")).id, "levies");
  s.relations = {};
  assert.equal(hint(s, only("levies")), null);
});

test("the first Winter: let it pass quickly, once (match rhythm review)", () => {
  const s = fresh();
  const at = (day, more = {}) => nextHint({ ...ctx({ ...s, time: days(day) }), ...more }, { seen: only("winter") });
  assert.equal(at(20), null, "still Autumn");
  assert.match(at(21).text, /F3[^.]*quickly\. With auto-pause on/);
  assert.equal(at(21, { fast: true }), null, "time runs fast already");
  assert.equal(at(28), null, "Spring again");
  assert.equal(restAfter({ id: "winter", since: days(21) }, days(22)).once, true);
});
