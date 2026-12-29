// The succession crisis in the list, the alerts, the province window and the news (M8, D-132).
import { test } from "node:test";
import assert from "node:assert/strict";
import { guardText } from "../../ui/panels/succession.js";
import { createEngine, buildWorld, days } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { outlinerHtml, outlinerInfo } from "../../ui/panels/outliner.js";
import { alertsInfo } from "../../ui/panels/alerts.js";
import { moraleTipHtml } from "../../ui/panels/tips.js";
import { provinceInfo, provincePanelHtml } from "../../ui/panels/provinceInfo.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const G = "prov_greenwood";
function state(crisis, morale = 20) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  if (crisis) s.realms.west.deeds = [{ deed: "succession", until: days(3), moraleAdd: -15 }];
  s.provinces[G].morale = morale;
  return s;
}
const ctx = (s) => ({ world, engine, state: s, playerId: "player_1" });
const list = (s) => outlinerHtml(outlinerInfo(ctx(s)), { sections: ["crisis"] });
const panel = (s) => provincePanelHtml(provinceInfo(G, { world, rules, view: s, realmId: "west" }), { own: true });

test("in a crisis the player sees how long, how bad and where", () => {
  const s = state(true);
  assert.match(list(s), /Succession crisis[\s\S]*Aldric the Fair[\s\S]*15 lower[\s\S]*data-go="overview:prov_greenwood"[\s\S]*Revolt: 20% in/);
  assert.match(list(s), /out-count">1</);
  assert.deepEqual(alertsInfo(ctx(s), () => false).find((a) => a.id === "revolt").cases.map((c) => c.id), [G]);
  assert.match(panel(s), /Unrest[\s\S]*20% chance/);
  assert.match(moraleTipHtml(G, ctx(s)), /Succession crisis/);
});

test("no crisis, or loyal provinces: no alarm", () => {
  assert.equal(list(state(false)), "");
  assert.doesNotMatch(panel(state(false)), /Unrest/);
  assert.match(list(state(true, 70)), /No province could revolt now/);
  assert.ok(!alertsInfo(ctx(state(true, 70)), () => false).some((a) => a.id === "revolt"));
});

test("what is still missing to prevent a revolt (D-294)", () => {
  const say = (missing, cause = "conquest") => guardText({ missing, cause }, 3);
  assert.equal(say(3), "3 companies in the city prevent it");
  assert.equal(say(2), "2 more companies in the city prevent it");
  assert.equal(say(1), "1 more company in the city prevents it");
  assert.equal(say(1, "crisis"), "An army in the city prevents it");
});
