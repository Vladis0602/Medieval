// Battle forecast on screen (M5, D-101): the words built from engine/forecast.js, shown in the
// route tooltip and the army bar's Move option. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, forecastBattle } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { forecastInfo, forecastHtml } from "../../ui/panels/forecast.js";
import { routePreviewInfo, routeTooltipHtml, routeDetailsHtml } from "../../ui/panels/routePreview.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const GW = "prov_greenwood", IH = "prov_ironhold", HC = "prov_highcrag";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];

function setup() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = GW;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id];
  return s;
}
const ctx = (state) => ({ world, engine, state, playerId: "player_1" });

test("a battle forecast in words: result, both sides, losses and the effects that matter", () => {
  const s = setup();
  const f = forecastBattle(rules, world, s, "army_1", { province: GW });
  const info = forecastInfo(f, { world, rules });
  assert.equal(info.kind, "battle");
  assert.equal(info.outcome, f.winner === "attacker" ? "win" : f.winner === "defender" ? "loss" : "draw");
  assert.match(info.headline, /^You (win|lose) in about \d+ h$/);
  assert.match(info.lines[0], /^You, Kingdom of the West: 5 companies, \d+% strength left$/);
  assert.match(info.lines[1], /^Them, Duchy of the East: 4 companies/);
  assert.ok(info.modifiers.some((m) => /Your Knights fight at ×0\.\d\d in forest/.test(m)), info.modifiers.join(" | "));
  assert.ok(info.modifiers.some((m) => /They defend in forest: \d+% less damage taken/.test(m)));
  assert.ok(info.modifiers.length <= 5);
  assert.match(info.modifiers[0], /^They defend in forest/, "the terrain bonus leads");
  assert.ok(info.modifiers.includes("Levy Bowmen fight at ×0.70 in forest (both sides)"), info.modifiers.join(" | "));
  const tip = forecastHtml(info);
  assert.match(tip, /class="forecast (win|loss|draw)"/);
  assert.match(tip, /Expected result with no luck either way/);
  assert.doesNotMatch(tip, /Your losses/, "the tooltip is short");
  assert.match(forecastHtml(info, { full: true }), /Your losses: [^<]*Levy Spearmen −/);
});

test("units with an ability of their own are named among the effects (D-232)", () => {
  const f = forecastBattle(rules, world, setup(), "army_1", { province: GW });
  const own = [{ kind: "holdsOut", side: "attacker", value: 0.15 }, { kind: "fortUnit", side: "defender", unit: "naffatun", value: 20 }];
  const { modifiers } = forecastInfo({ ...f, modifiers: [...own, ...f.modifiers] }, { world, rules });
  assert.ok(modifiers.includes("You hold out until 15% strength"), modifiers.join(" | "));
  assert.ok(modifiers.includes("Their Naffatun: +20 armour in the border fort"), modifiers.join(" | "));
});

test("the route tooltip and the army bar carry the forecast; own land has none", () => {
  const s = setup();
  const r = routePreviewInfo("army_1", GW, ctx(s));
  assert.ok(r.forecast, "hostile army in Greenwood");
  assert.match(routeTooltipHtml(r), /Right-click: Move to Greenwood[\s\S]*class="forecast/);
  assert.match(routeDetailsHtml(r), /class="forecast[\s\S]*Your losses/);
  assert.match(armyBarHtml(armyInfo("army_1", GW, ctx(s)), { mode: "move" }), /<h3>Attack Greenwood<\/h3>[\s\S]*You (win|lose) in about/);
  delete s.armies.army_2;
  assert.equal(routePreviewInfo("army_1", GW, ctx(s)).forecast, null);
});

test("a garrison behind walls: no battle, a blockade (or none while raiding)", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = HC;
  const info = forecastInfo(forecastBattle(rules, world, s, "army_1", { province: IH }), { world, rules });
  assert.equal(info.kind, "walls");
  assert.equal(info.headline, "No battle: the garrison stays behind its walls");
  assert.match(info.lines[0], /^Duchy of the East: 3 companies in the /);
  assert.match(info.lines[1], /will besiege it/);
  const raiding = forecastInfo(forecastBattle(rules, world, s, "army_1", { province: IH }), { world, rules, raiding: true });
  assert.match(raiding.lines[1], /raiding: it won't blockade/);
  assert.match(forecastHtml(info), /#icon-castle"/);
});

test("approaching enemies are a warning; text is escaped", () => {
  const f = {
    kind: "busy", provinceId: GW, road: null, busyRealms: ["west", "east"],
    approaching: [{ armyId: "army_9", realm: "east" }, { armyId: "army_8", realm: "east" }],
  };
  const info = forecastInfo(f, { world, rules });
  assert.equal(info.headline, "Battle under way there: Kingdom of the West against Duchy of the East");
  assert.deepEqual(info.warnings, ["2 enemy armies are marching there (Duchy of the East), not counted"]);
  const odd = forecastHtml({ ...info, headline: "<b>&" });
  assert.match(odd, /&lt;b&gt;&amp;/);
});

test("the remembered forecast is reused until the troops there change", async () => {
  const { cachedForecast } = await import("../../ui/panels/forecast.js");
  const s = setup();
  const a = cachedForecast(rules, world, s, "army_1", { province: GW });
  assert.equal(cachedForecast(rules, world, structuredClone(s), "army_1", { province: GW }), a, "same troops: same result");
  const t = structuredClone(s);
  t.armies.army_2.units.levy_spearmen = 1;
  const b = cachedForecast(rules, world, t, "army_1", { province: GW });
  assert.notEqual(b, a);
  assert.deepEqual(b, forecastBattle(rules, world, t, "army_1", { province: GW }));
});

test("damaged companies count as companies, as in the army bar (D-320)", () => {
  const s = setup(), units = s.armies.army_1.units, id = Object.keys(units)[0], n = units[id];
  s.armies.army_1.lost = { [id]: n / 2 };
  units[id] = n / 2;
  assert.match(forecastInfo(forecastBattle(rules, world, s, "army_1", { province: GW }), { world, rules, state: s }).lines[0], /: 5 companies, /);
});
