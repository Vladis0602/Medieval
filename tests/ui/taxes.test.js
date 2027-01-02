// Taxes, the size of the realm and forced marches on the screen (M12.7). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { groupBarHtml, groupInfo } from "../../ui/panels/armyGroup.js";
import { courtHtml, courtInfo } from "../../ui/panels/court.js";
import { nextHint, HINT_IDS } from "../../ui/panels/hints.js";
import { pressRealm } from "../../ui/panels/realmPages.js";
import { realmEconomy, resourceTipHtml } from "../../ui/panels/resourceBar.js";
import { taxesInfo } from "../../ui/panels/taxes.js";
import { moraleTipHtml, outputTipHtml } from "../../ui/panels/tips.js";
import { orderFor } from "../../ui/orders.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", I = "prov_ironhold";
const fresh = () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  s.armies.army_1.units = { men_at_arms: 4 };
  delete s.armies.army_2;
  return s;
};
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const does = (s, type, payload, time = s.time) => { const r = engine.applyOrder(s, order("player_1", type, payload), time); assert.ok(r.ok, r.reason); return structuredClone(r.state); };
const bar = (s, target, mode) => armyBarHtml(armyInfo("army_1", target, ctx(s)), { mode });

test("the Court page shows what each tax level brings, and why it can't be changed yet", () => {
  const s = fresh();
  const html = courtHtml(courtInfo(ctx(s)));
  assert.match(html, /data-tax="normal" aria-pressed="true"/);
  const [low, normal, high] = taxesInfo(ctx(s)).levels;
  assert.ok(low.gold < normal.gold && normal.gold < high.gold);
  assert.ok(high.gold < normal.gold * rules.data.economy.taxes.levels.high.gold, "less than at once: morale falls (D-317)");
  assert.ok(low.others > 0 && normal.others === 0 && high.others < 0, "the other goods against normal taxes, in %");
  assert.match(html, /once morale has settled/);
  const taxed = does(s, "SetTaxes", { level: "high" });
  assert.ok(Math.abs(taxesInfo(ctx(taxed)).levels[1].gold - normal.gold) < 1e-9, "the same figures, whatever is chosen");
  assert.match(courtHtml(courtInfo(ctx(taxed))), /data-tax="low" aria-pressed="false" disabled[\s\S]*change them again in 24 h/);
  assert.match(courtHtml(courtInfo(ctx(s)), { taxNotice: "No <b>" }), /No &lt;b&gt;/);
});

test("pressing a level sends the order", () => {
  const sent = [];
  assert.ok(pressRealm({ dataset: { tax: "high" } }, { orders: { give: (o) => sent.push(o) } }));
  assert.deepEqual(sent, [{ type: "SetTaxes", payload: { level: "high" }, section: "taxes" }]);
});

test("tooltips tell of taxes and of a realm too large to rule", () => {
  const s = does(fresh(), "SetTaxes", { level: "high" });
  assert.match(moraleTipHtml(W, ctx(s)), /High taxes<\/dt><dd>−10/);
  assert.match(outputTipHtml(W, "gold", ctx(s)), /High taxes/);
  assert.doesNotMatch(outputTipHtml(W, "grain", ctx(s)), /taxes/);
  const [gold] = realmEconomy(world, rules, s, "west");
  assert.match(resourceTipHtml(gold, rules.data.economy.taxes.levels.high), /High taxes/);
  for (const p of Object.values(s.provinces)) p.owner = "west";
  assert.match(moraleTipHtml(W, ctx(s)), /Realm too large to rule<\/dt><dd>−3/);
  assert.match(courtHtml(courtInfo(ctx(s))), /5 of 3 provinces: morale −3 everywhere[\s\S]*too large to rule with ease/);
});

test("a hint about taxes comes when gold runs out", () => {
  const s = fresh();
  const seen = HINT_IDS.filter((id) => id !== "taxes");
  assert.equal(nextHint(ctx(s), { seen }), null);
  s.realms.west.upkeepUnpaid = true;
  assert.equal(nextHint(ctx(s), { seen }), null, "higher taxes bring no grain");
  Object.values(s.armies).find((a) => a.owner === "west").units.knights = 40;
  s.realms.west.resources.gold = 0;
  const h = nextHint(ctx(s), { seen });
  assert.deepEqual([h.id, h.go], ["taxes", { kind: "court", id: "" }]);
  assert.match(h.text, /30% more gold[\s\S]*falls by 10/);
});

test("the forced march: a switch where a march is aimed or under way, with its time and its price", () => {
  const s = fresh();
  assert.doesNotMatch(bar(s, null, null), /Forced march/, "not for an army that stands");
  const html = bar(s, G, "move");
  assert.match(html, /Forced march <span class="muted">46 h, not 2 d 21 h; costs about 9% strength/);
  const on = does(does(s, "ForceMarch", { armyId: "army_1" }), "Move", { armyId: "army_1", provinceId: G });
  const later = engine.advanceTo(on, hours(5));
  assert.match(bar(later, null, null), /Hurrying to Greenwood[\s\S]*data-command="force" aria-pressed="true"/);
  assert.match(bar(later, null, null), /it is on a forced march/);
  assert.deepEqual(orderFor("StopForceMarch", "", { province: null, army: "army_1" }), { type: "StopForceMarch", payload: { armyId: "army_1" }, section: "army" });
});

test("in enemy land the switch says it is of no use", () => {
  const s = fresh();
  Object.assign(s.armies.army_1, { location: I });
  assert.match(bar(s, "prov_highcrag", "move"), /data-command="force" aria-pressed="false" disabled[\s\S]*Only in your own and your allies' land/);
});

test("several armies share one switch, and the march says what it costs", () => {
  const s = fresh();
  s.armies.army_9 = { ...structuredClone(s.armies.army_1), id: "army_9", commanderId: null };
  const ids = ["army_1", "army_9"];
  assert.equal(groupInfo(ids, null, ctx(s)).forced, false);
  for (const id of ids) s.armies[id].forced = true;
  const g = groupInfo(ids, { province: G }, ctx(s), { together: true });
  assert.equal(g.forced, true);
  assert.match(groupBarHtml(g, { mode: "move", together: true }), /Forced march: costs each army up to about \d+% of its strength[\s\S]*data-command="force" aria-pressed="true"/);
});
