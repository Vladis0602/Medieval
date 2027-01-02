// What the look at the rarely seen windows put right (D-326): after the end nothing asks for the player any more, and
// a battle report counts companies like the army bar.

import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../../host/loadGame.js";
import { countText } from "../../ui/map/armies.js";
import { alertsInfo } from "../../ui/panels/alerts.js";
import { nextSeason } from "../../ui/panels/season.js";
import { unitCardHtml } from "../../ui/parts/unitCard.js";

test("once the match is over there are no alerts and no next season", async () => {
  const { world, engine, state } = await createGame("europe_full", "1200", 1);
  const [realmId] = Object.keys(state.realms).filter((id) => !world.realms[id].minor);
  const running = structuredClone(state);
  running.players = { player_1: { id: "player_1", kind: "human", realmId, status: "active", steward: null, realmOrders: [] } };
  running.realms[realmId].upkeepUnpaid = true;
  const over = { ...running, result: { reason: "yearEnd", allianceId: null, winners: [realmId], at: 0 } };
  const alerts = (s) => alertsInfo({ world, engine, state: s, playerId: "player_1" }, () => true);
  assert.ok(alerts(running).length > 0);
  assert.deepEqual(alerts(over), []);
  assert.match(nextSeason(engine.rules, world, running), /begins in/);
  assert.equal(nextSeason(engine.rules, world, over), "");
});

test("a card counts whole companies and shows their strength in percent", () => {
  assert.equal(countText(1.7, 3), "×3 (57%)");
  assert.equal(countText(2), "×2");
  const card = unitCardHtml({ id: "levy_spearmen", name: "Levy Spearmen", picture: "", count: 1.71, lost: 0.6 });
  assert.match(card, /×3 \(57%\)/);
});
