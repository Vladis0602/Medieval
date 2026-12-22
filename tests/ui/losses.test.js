// What hunger and weather cost, in words: the army bar's line and the route warnings (D-117).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { lossText } from "../../ui/panels/losses.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });

test("the text says how much a day and why", () => {
  const l = { pctPerHour: 0, overPct: 0, used: 4, limit: 9 };
  assert.equal(lossText(l, "here"), "");
  assert.equal(lossText({ ...l, pctPerHour: 0.1 }, "here"), "Loses about 2% strength a day here: the weather is harsh");
  assert.equal(lossText({ pctPerHour: 0.125, overPct: 0.125, used: 4.7, limit: 2.25 }, "in X (spring)"), "Loses about 3% strength a day in X (spring): it needs supplies for 4.7, the land feeds 2.3");
  assert.match(lossText({ pctPerHour: 0.03, overPct: 0.01, used: 3, limit: 2.8 }, "here"), /^Loses under 1% .* feeds 2\.8 and the weather is harsh$/);
});

test("the army bar warns about the player's hungry army only, above its companies", () => {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
  const ctx = { world, engine, state: s, playerId: "player_1" };
  assert.doesNotMatch(armyBarHtml(armyInfo("army_1", null, ctx)), /Loses/);
  s.armies.army_1.units.levy_spearmen = 20;
  s.armies.army_2.units.levy_spearmen = 20;
  const html = armyBarHtml(armyInfo("army_1", null, ctx));
  assert.ok(html.indexOf("Loses about") > 0 && html.indexOf("Loses about") < html.indexOf("army-units"));
  assert.equal(armyInfo("army_2", null, ctx).losing, "");
});

test("an army worn down to nothing is urgent news", () => {
  const n = noticeFor({ id: "evt_1", type: "ArmyDestroyed", time: 0, payload: { realm: "west", armyId: "army_1", provinceId: "prov_highcrag", reason: "attrition" } }, { world, rules, realmId: "west" });
  assert.equal(n.level, "urgent");
  assert.match(n.text, /Hunger and weather wore it away at Highcrag/);
});
