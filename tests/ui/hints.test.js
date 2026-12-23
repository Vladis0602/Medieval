// Hints for the first game (M12, D-166): which one comes when, and when it is learned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles, loadWorld } from "../../host/loadGame.js";
import { HINT_IDS, hintHtml, learned, nextHint } from "../../ui/panels/hints.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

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

test("every realm of the real map gets a first march, and names are escaped", async () => {
  const { world: europe } = await loadWorld("europe", "1200");
  const e = createEngine(rules, { world: europe });
  const without = europe.realmIds.filter((r) => !europe.realms[r].minor).filter((realmId) => {
    const s = e.createGame({ gameSeed: 1, players: [{ id: "p", realmId }] });
    return nextHint({ world: europe, engine: e, state: e.visibleState(s, "p"), playerId: "p" }, { seen: only("march") }) === null;
  });
  assert.deepEqual(without, []);
  assert.match(hintHtml({ id: "x", title: "<b>", text: "<i>", go: null }), /&lt;b&gt;[\s\S]*&lt;i&gt;/);
});
