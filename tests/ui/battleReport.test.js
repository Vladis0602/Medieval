// The report of a battle (D-229): read from the event log the player may see. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { battleReport, battleReportHtml } from "../../ui/panels/battleReport.js";
import { collectNotices } from "../../ui/notifications/rules.js";
import { logHtml } from "../../ui/notifications/view.js";
import { homeHtml } from "../../ui/pc/homePanel.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const GW = "prov_greenwood";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];
const view = (s, realmId = "west") => ({ world, rules, state: engine.visibleState(s, realmId === "west" ? "player_1" : "player_2"), realmId });

/** West's army_1 marches into Greenwood, where east's army_2 stands, and they fight it out. */
function fought() {
  let s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = GW;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id];
  const r = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: GW }), 0);
  s = engine.advanceTo(r.state, r.state.armies.army_1.move.leg.endAt);
  while (Object.keys(s.battles).length) s = engine.advanceTo(s, s.time + 3_600_000);
  return s;
}
const done = fought();
const event = done.events.find((e) => e.type === "BattleResolved");

test("both sides see the same battle, each with its own side first", () => {
  const w = battleReport(event.id, view(done)), e = battleReport(event.id, view(done, "east"));
  assert.deepEqual([w.sides.map((x) => x.key), e.sides.map((x) => x.key)], [["a", "b"], ["b", "a"]]);
  assert.ok(w.sides[0].mine && !w.sides[1].mine);
  assert.deepEqual(w.sides[0].cards, e.sides[1].cards);
  assert.equal(w.sides.filter((x) => x.outcome === "won").length, 1);
  assert.equal(w.rounds, event.payload.rounds.length);
  assert.deepEqual(w.course.map((c) => c.length), [w.rounds + 1, w.rounds + 1]);
});

test("the cards hold what the event says: what came, and what was left", () => {
  const r = battleReport(event.id, view(done));
  for (const s of r.sides) {
    assert.deepEqual(s.cards.map((u) => u.id).sort(), Object.keys(event.payload.start[s.key]).sort());
    for (const u of s.cards) {
      assert.ok(Math.abs(u.count + u.lost - event.payload.start[s.key][u.id]) < 1e-9);
      assert.equal(u.gone, event.payload.end[s.key][u.id] < rules.combat.companyGoneBelow);
    }
  }
  const html = battleReportHtml(r);
  assert.match(html, /<h2 id="report-title">[^<]*Greenwood/);
  assert.match(html, /class="unit-card/);
  assert.match(html, new RegExp(`data-show="${GW}"`));
  assert.match(html, /role="img" aria-label="Strength after \d+ rounds: /);
});

test("the news and the overview open it; a battle of others, or no battle, has none", () => {
  const { notices } = collectNotices(view(done).state, 0, view(done));
  const n = notices.find((x) => x.id === event.id);
  assert.equal(n.report, event.id);
  assert.match(logHtml({ items: [n], unread: 0 }, { autoPause: true }), new RegExp(`data-report="${event.id}"[\\s\\S]*Battle report`));
  assert.match(homeHtml({ day: 1, days: 28, race: [] }, { alerts: [], news: [n], open: true }), new RegExp(`data-news="report:${event.id}"`));
  assert.equal(notices.filter((x) => x.report).length, 1, "only battles");
  assert.equal(battleReport(event.id, { ...view(done), realmId: "nobody" }), null);
  assert.equal(battleReport("evt_none", view(done)), null);
  const old = structuredClone(view(done).state);
  delete old.events.find((x) => x.id === event.id).payload.start; // what others hear of it
  assert.equal(battleReport(event.id, { ...view(done), state: old }), null);
});

/** A state with one event more, right after the battle or instead of it. */
const withEvents = (...events) => ({ ...view(done), state: { ...view(done).state, events } });

test("commanders: only what was told right after this battle", () => {
  const fate = (type, name, time = event.time) => ({ id: `evt_${name}`, type, time, payload: { realm: "east", characterId: "c", name, role: "commander", provinceId: GW, by: "west" } });
  const r = battleReport(event.id, withEvents(event, fate("CommanderCaptured", "Sir <Odo>"), fate("CommanderKilled", "Later", event.time + 1)));
  assert.deepEqual(r.fates, [`Sir <Odo> of ${world.realms.east.name}: captured`]);
  assert.match(battleReportHtml(r), /Sir &lt;Odo&gt;/);
});

test("a storm, a sally, a draw and a battle at sea", () => {
  const like = (type, more) => ({ ...event, type, payload: { ...event.payload, ...more } });
  const outcomes = (e) => battleReport(e.id, withEvents(e)).sides.map((s) => s.outcome);
  const end = structuredClone(event.payload.start);
  assert.deepEqual(outcomes(like("BattleResolved", { assault: true, winnerRealm: "west", end })), ["won", "destroyed"]);
  assert.deepEqual(outcomes(like("BattleResolved", { winnerRealm: null, end })), ["fell back", "fell back"]);
  assert.deepEqual(outcomes(like("SallyFought", { besiegersBroke: true, winnerRealm: undefined, end, defender: { ...event.payload.defender, realms: ["east"] } })), ["back behind the walls", "fell back"]);
  const [ship] = Object.keys(rules.sea.units);
  const sea = like("SeaBattleResolved", {
    zoneId: "x", provinceId: undefined, winnerRealm: "west", decided: true, attacker: { realm: "west", realms: ["west"], fleets: [] }, defender: { realm: "east", realms: ["east"], fleets: [] },
    start: { a: { [ship]: 3 }, b: { [ship]: 2 } }, end: { a: { [ship]: 2.5 }, b: { [ship]: 0 } },
  });
  const r = battleReport(sea.id, withEvents(sea));
  assert.deepEqual(r.sides.map((s) => s.outcome), ["won", "destroyed"]);
  assert.match(battleReportHtml(r, true), new RegExp(`is-gone" data-tip="ship:${ship}"`));
  assert.match(battleReportHtml(r, true), /2.5 of 3 ships left/);
});
