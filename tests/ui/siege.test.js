// The siege in the army bar, the province window and the news (M7, D-121). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, minutes, pairKey } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { captureInfo, captureSectionHtml } from "../../ui/panels/capture.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { outlinerInfo, outlinerHtml } from "../../ui/panels/outliner.js";
import { orderFor } from "../../ui/orders.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch";
const ctx = (state) => ({ world, engine, state, playerId: "p_east" });
function besieging(units) {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "p_east", realmId: "east" }] }));
  delete s.armies.army_1;
  Object.assign(s.armies.army_2, { location: WM, units, homes: {} });
  return engine.advanceTo(s, minutes(10));
}
const button = (html, id) => html.match(new RegExp(`<button[^>]*data-siege="${id}"[^>]*>`))[0];

test("the army bar shows the siege; Bombard says what it needs", () => {
  const without = armyBarHtml(armyInfo("army_2", null, ctx(besieging({ men_at_arms: 4 }))));
  assert.match(without, /Siege of Westmarch/);
  assert.match(without, /food for 4 days, walls 100%/);
  assert.match(button(without, "bombard"), /disabled/);
  assert.match(without, /Bombarding needs a battering ram or a trebuchet/);
  let s = besieging({ men_at_arms: 4, battering_ram: 2 });
  assert.doesNotMatch(button(armyBarHtml(armyInfo("army_2", null, ctx(s))), "bombard"), /disabled/);
  const o = orderFor("SiegeStance", "bombard", { province: null, army: "army_2" });
  s = engine.applyOrder(s, order("p_east", o.type, o.payload), s.time).state;
  assert.match(armyBarHtml(armyInfo("army_2", null, ctx(s))), /breached about Day/);
  assert.match(captureSectionHtml(captureInfo(WM, ctx(s))), /Walls at 100%, breached about/);
});

test("the assault card shows the forecast, and its button gives an order the engine takes", () => {
  const s = besieging({ men_at_arms: 8 });
  const html = armyBarHtml(armyInfo("army_2", null, ctx(s), { assault: true }), { mode: "assault" });
  assert.match(html, /You win in about|You lose in about/);
  assert.match(html, /The walls cut your damage to \d+%/);
  assert.match(html, /data-assault-go/);
  const o = orderFor("Assault", "", { province: null, army: "army_2" });
  assert.equal(engine.applyOrder(s, order("p_east", o.type, o.payload), s.time).ok, true);
});

test("news: a breach, and an assault that wins or fails, told from each side", () => {
  const say = (type, payload, realmId) => noticeFor({ id: "e", type, time: 0, payload: { provinceId: WM, ...payload } }, { world, rules, realmId });
  assert.equal(say("WallsBreached", { realm: "east", owner: "west" }, "west").pause, true);
  assert.match(say("WallsBreached", { realm: "east", owner: "west" }, "east").title, /walls breached/);
  const sides = { assault: true, attacker: { realm: "east" }, defender: { realm: "west" } };
  assert.match(say("BattleResolved", { ...sides, winnerRealm: "east" }, "east").title, /stormed/);
  assert.match(say("BattleResolved", { ...sides, winnerRealm: "west" }, "east").title, /fails/);
  assert.match(say("BattleResolved", { ...sides, winnerRealm: "west" }, "west").title, /holds/);
  assert.equal(say("BattleStarted", sides, "east").pause, false);
  assert.equal(say("BattleStarted", sides, "west").pause, true);
});

test("the Troops tab says when a weakened garrison is back at full strength, not during a siege", () => {
  const troops = (s) => provincePanelHtml(provinceInfo(WM, { world, rules, view: s }), { own: true, tab: "troops" });
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [] }));
  assert.doesNotMatch(troops(s), /Recovering/);
  Object.values(s.armies).find((a) => a.role === "garrison" && a.location === WM).units.levy_spearmen = 1;
  assert.match(troops(s), /Recovering: full strength in about (1 d|24 h)/);
  const held = structuredClone(besieging({ men_at_arms: 4 }));
  Object.values(held.armies).find((a) => a.role === "garrison" && a.location === WM).units.levy_spearmen = 1;
  assert.doesNotMatch(troops(held), /Recovering/);
});

test("a joint siege: the ally's bar names the leader and leaves it the stance; the province window names both", () => {
  const w = { ...world, realms: { ...world.realms, north: { ...world.realms.east, id: "north", name: "Northern Realm" } } };
  const s = structuredClone(besieging({ men_at_arms: 4 }));
  s.realms.north = { ...structuredClone(s.realms.east), id: "north" };
  s.players.p_north = { ...structuredClone(s.players.p_east), id: "p_north", realmId: "north" };
  s.relations[pairKey("north", "east")] = { status: "alliance" };
  s.armies.army_70 = { ...structuredClone(s.armies.army_2), id: "army_70", owner: "north", units: { battering_ram: 2 } };
  const c = (playerId) => ({ world: w, engine: createEngine(rules, { world: w }), state: s, playerId });
  const helper = armyBarHtml(armyInfo("army_70", null, c("p_north")));
  assert.match(helper, /leads this siege: it picks the stance and gets the province/);
  assert.match(button(helper, "bombard"), /disabled/);
  assert.match(helper, /data-command="assault"/);
  const lead = armyBarHtml(armyInfo("army_2", null, c("p_east")));
  assert.match(lead, /Together with Northern Realm\. You lead/);
  assert.doesNotMatch(button(lead, "bombard"), /disabled/);
  assert.match(captureSectionHtml(captureInfo(WM, c("p_east"))), / with Northern Realm/);
});

test("the assault card says who carries on if the assault fails", () => {
  const src = (allies) => {
    const s = structuredClone(besieging({ men_at_arms: 4 }));
    const w = { ...world, realms: { ...world.realms, north: { ...world.realms.east, id: "north", name: "Northern Realm" } } };
    if (allies) {
      s.relations[pairKey("north", "east")] = { status: "alliance" };
      s.armies.army_70 = { ...structuredClone(s.armies.army_2), id: "army_70", owner: "north", units: { men_at_arms: 2 } };
    }
    return armyBarHtml(armyInfo("army_2", null, { world: w, engine: createEngine(rules, { world: w }), state: s, playerId: "p_east" }), { mode: "assault" });
  };
  assert.match(src(true), /your allies carry on the siege/);
  assert.match(src(false), /the siege ends/);
});

test("the engines card: price and time here, what is missing, the queue; the order it gives is accepted", () => {
  const card = (s) => armyBarHtml(armyInfo("army_2", null, ctx(s)), { mode: "engines" });
  let s = structuredClone(besieging({ men_at_arms: 3 }));
  assert.match(card(s), /Needs Siege Workshop 1 in any of your provinces/);
  assert.match(card(s), /data-build-engine="battering_ram" disabled/);
  s.provinces.prov_ironhold.buildings.siege_workshop = 1;
  Object.assign(s.realms.east.resources, { gold: 9000, timber: 9000, manpower: 900 });
  assert.doesNotMatch(card(s), /data-build-engine="battering_ram" disabled/);
  assert.match(card(s), /one alone breaches these walls in/);
  for (let i = 0; i < 2; i++) {
    const o = orderFor("BuildEngine", "battering_ram", { province: null, army: "army_2" });
    s = engine.applyOrder(s, order("p_east", o.type, o.payload), s.time).state;
  }
  assert.match(card(s), /2 of 4/);
  assert.match(card(s), /Cancel Battering Ram \(75% back\)[^]*Cancel Battering Ram \(100% back\)/);
  assert.match(armyBarHtml(armyInfo("army_2", null, ctx(s))), /Building Battering Ram: \d+ h left, 1 more waiting/);
  assert.match(outlinerHtml(outlinerInfo(ctx(s)), { army: null, province: null }), /data-go="army:army_2"[^>]*data-job="eng_1"/);
  const job = s.provinces[WM].occupation.works[1].id;
  const c = orderFor("CancelEngine", job, { province: null, army: "army_2" });
  assert.equal(engine.applyOrder(s, order("p_east", c.type, c.payload), s.time).ok, true);
});

test("the besieged owner sees the sally with its forecast; the besieger doesn't; news for both", () => {
  const s = structuredClone(besieging({ battering_ram: 3, men_at_arms: 1 }));
  s.players.p_west = { ...structuredClone(s.players.p_east), id: "p_west", realmId: "west" };
  const west = (state) => captureSectionHtml(captureInfo(WM, { world, engine, state, playerId: "p_west" }));
  assert.match(west(s), /data-sally>/);
  assert.match(west(s), /One hour of fighting, then back behind the walls/);
  assert.match(west(s), /Their losses: .*Battering Ram −/);
  assert.match(west(s), /Their siege engines are exposed in melee/);
  assert.doesNotMatch(captureSectionHtml(captureInfo(WM, ctx(s))), /data-sally/);
  const o = orderFor("Sally", "", { province: WM, army: null });
  const r = engine.applyOrder(s, order("p_west", o.type, o.payload), s.time);
  assert.equal(r.ok, true);
  assert.match(west(r.state), /recovering from its last sally: ready in 12 h/);
  assert.match(west(r.state), /data-sally disabled/);
  const e = r.state.events.find((x) => x.type === "SallyFought");
  assert.match(noticeFor(e, { world, rules, realmId: "west" }).text, /Your garrison lost \d\.\d companies, the besiegers/);
  assert.equal(noticeFor(e, { world, rules, realmId: "east" }).pause, true);
});

test("the Orders card and the march card set what the army does at a castle", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: [{ id: "p_east", realmId: "east" }] }));
  const card = armyBarHtml(armyInfo("army_2", null, ctx(s)), { mode: "orders" });
  const pressed = (html) => html.match(/data-siege-order="(\w+)" aria-pressed="true"/)[1];
  assert.equal(pressed(card), "blockade");
  assert.match(card, /Stand and fight/);
  assert.match(card, /data-command="retreat"/);
  const o = orderFor("SetSiegeOrder", "assault", { province: null, army: "army_2" });
  const r = engine.applyOrder(s, order("p_east", o.type, o.payload), s.time);
  assert.equal(r.ok, true);
  const after = armyBarHtml(armyInfo("army_2", null, ctx(r.state)), { mode: "orders" });
  assert.equal(pressed(after), "assault");
  assert.match(after, /at least 70% of your strength left/);
  assert.match(armyBarHtml(armyInfo("army_2", null, ctx(r.state))), /Standing order: storm castles when it would win/);
  const standing = { provinceId: WM, realm: "east", owner: "west", stance: "bombard" };
  assert.equal(noticeFor({ type: "SiegeStanceSet", payload: standing }, { world, rules, realmId: "east" }), null);
  assert.match(noticeFor({ type: "SiegeStanceSet", payload: { ...standing, standing: true } }, { world, rules, realmId: "east" }).text, /as ordered/);
});
