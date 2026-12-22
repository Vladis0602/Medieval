// Supply on screen (M6, D-118): the province window, its tooltip, the map mode, the alert, the list
// of the realm and the season's tooltip.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, provinceSupply } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { mapMode } from "../../ui/map/mapModes.js";
import { alertsHtml, alertsInfo } from "../../ui/panels/alerts.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { outlinerHtml, outlinerInfo } from "../../ui/panels/outliner.js";
import { provinceInfo, provincePanelHtml, provinceTooltipHtml } from "../../ui/panels/provinceInfo.js";
import { armyTipHtml, tipHtml } from "../../ui/panels/tips.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", HC = "prov_highcrag";
const fresh = (time = 0) => Object.assign(structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] })), { time });
const crowded = () => { const s = fresh(); s.armies.army_1.units.levy_spearmen = 20; return s; };
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });
const info = (s, pid) => provinceInfo(pid, { world, rules, view: s, realmId: "west" });
const WINTER = days(rules.terrain.seasons.lengthDays * 3) + 1;
const one = (n) => String(Math.round(n * 10) / 10);

test("the province window says how many companies it feeds, how many are here, and when that is too many", () => {
  const s = fresh();
  const now = provinceSupply(rules, world, s, W, "west");
  assert.ok(now.own && now.used > 0 && now.over === 0);
  const html = provincePanelHtml(info(s, W), { own: true });
  assert.match(html, new RegExp(`Feeds <strong>${one(now.limit)}</strong> of your companies<br>Your armies here need ${one(now.used)}`));
  assert.doesNotMatch(html, /Too many|weather/);
  assert.match(provincePanelHtml(info(crowded(), W), { own: true }), /Too many: they lose strength/);
  assert.doesNotMatch(provincePanelHtml(provinceInfo(W, { world, rules, view: s })), /<h3>Supply/, "needs a player");
});

test("hover shows it too; abroad in winter the window warns of the weather", () => {
  assert.match(provinceTooltipHtml(info(fresh(), W)), /Supply: feeds [\d.]+, your armies need [\d.]+/);
  assert.match(provinceTooltipHtml(info(crowded(), W)), /class="warn">Supply/);
  assert.match(provincePanelHtml(info(fresh(WINTER), HC)), /Harsh weather: armies here lose about \d+% strength a day/);
  assert.doesNotMatch(provincePanelHtml(info(fresh(WINTER), W)), /weather/, "not at home");
});

test("the supply tooltip's parts multiply to the limit", () => {
  for (const pid of world.provinceIds) for (const time of [0, WINTER]) {
    const { parts: p, limit } = provinceSupply(rules, world, fresh(time), pid, "west");
    assert.ok(Math.abs((p.terrain + p.river + p.buildings) * p.season * p.owner * p.forage - limit) < 1e-9);
    const html = tipHtml(`supply:${pid}`, ctx(fresh(time)));
    assert.match(html, new RegExp(`Feeds ${one(limit)} companies`));
    assert.doesNotMatch(html, /undefined|NaN|null/);
    assert.equal(/Not your land/.test(html), p.owner !== 1);
  }
});

test("in others' land the window says how long the food lasts, then that it is eaten bare", () => {
  const s = fresh();
  Object.assign(s.armies.army_1, { location: HC, units: { levy_spearmen: 0.5 } });
  assert.match(provincePanelHtml(info(s, HC)), /Their food here lasts about \d+ days/);
  assert.match(armyBarHtml(armyInfo("army_1", null, ctx(s), {}), {}), /The land here feeds it for about \d+ days/);
  assert.equal(armyInfo("army_1", null, ctx(fresh()), {}).food, "", "not at home");
  assert.doesNotMatch(provincePanelHtml(info(fresh(), W), { own: true }), /lasts/);
  s.provinces[HC].foraged = { west: days(9) };
  assert.match(provincePanelHtml(info(s, HC)), /eaten bare: they lose strength/);
  assert.match(tipHtml(`supply:${HC}`, ctx(s)), /Eaten by your armies<\/dt><dd>−86%/);
  assert.match(armyInfo("army_1", null, ctx(s), {}).losing, /the land feeds/);
  s.armies.army_1.location = W;
  assert.match(provincePanelHtml(info(s, HC)), /Eaten bare by your armies, recovering/);
});

test("supply mode: the player's own numbers, darker feeds more, winter lighter", () => {
  const mode = (s) => mapMode("supply", { world, rules, state: s, realmId: "west" });
  const { fills, legend } = mode(fresh());
  const rank = (m, pid) => legend.findIndex((l) => l.color === m.fills[pid]);
  assert.ok(rank({ fills }, W) > rank({ fills }, HC));
  assert.ok(rank(mode(fresh(WINTER)), W) < rank({ fills }, W));
  assert.deepEqual(mode(fresh(WINTER)).legend, legend, "the scale stays the same all year");
});

test("an alert, the list and the army's tooltip point out a hungry army, only the player's", () => {
  const hungry = (s) => alertsInfo(ctx(s)).find((a) => a.id === "hungry");
  assert.equal(hungry(fresh()), undefined);
  const s = crowded();
  s.armies.army_2.units.levy_spearmen = 20;
  assert.deepEqual(hungry(s).cases.map((c) => [c.kind, c.id]), [["army", "army_1"]]);
  assert.match(alertsHtml([hungry(s)]), /aria-label="Armies short of supplies: they lose strength: Army 1"/);
  assert.match(outlinerHtml(outlinerInfo(ctx(s))), /Short of supplies: loses about \d+% a day/);
  assert.doesNotMatch(outlinerHtml(outlinerInfo(ctx(fresh()))), /loses/);
  assert.match(armyTipHtml(armyInfo("army_1", null, ctx(s), {}), rules), /Loses about/);
});

test("weather alone is no alert, but the list says so", () => {
  const s = fresh(WINTER);
  Object.assign(s.armies.army_1, { location: HC, units: { levy_spearmen: 0.2 } });
  assert.equal(alertsInfo(ctx(s)).find((a) => a.id === "hungry"), undefined);
  assert.match(outlinerHtml(outlinerInfo(ctx(s))), /Harsh weather: loses about/);
});

test("the season's tooltip: what it does and when the next one begins", () => {
  assert.match(tipHtml("season:now", ctx(fresh())), /<strong>Spring<\/strong> <span class="muted">Summer in 7 d<\/span><br>Output: grain −20%/);
  assert.match(tipHtml("season:now", ctx(fresh(WINTER + days(6)))), /Winter<\/strong> <span class="muted">Spring in 24 h/);
});
