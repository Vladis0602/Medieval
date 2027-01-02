// What a bot's realm earns and spends, worked out once per view (D-271): the same as asking the engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, days, realmIncome, realmUpkeep } from "../../engine/index.js";
import { harvestIn, incomeOf, upkeepOf } from "../../bots/ledger.js";
import { loadWorld } from "../../host/loadGame.js";

const { rules, world } = await loadWorld("europe_full", "1200");
const engine = createEngine(rules, { world });
const s = engine.createGame({ gameSeed: 1, players: [] });
const bot = (state) => { const p = Object.values(s.players)[0]; return { rules, world, realmId: p.realmId, state: engine.visibleState(state, p.id) }; };

test("income, upkeep and the coming harvest are the engine's, asked twice too", () => {
  const b = bot(s), later = { ...b.state, time: days(8) };
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(incomeOf(b), realmIncome(rules, world, b.state)[b.realmId]);
    assert.deepEqual(upkeepOf(b), realmUpkeep(rules, world, b.state)[b.realmId]);
    assert.equal(harvestIn(b, 8 * 24), realmIncome(rules, world, later)[b.realmId].grain);
  }
});

test("a new view is reckoned anew, and a state that is no view is never kept", () => {
  const b = bot(s), was = incomeOf(b).gold, s2 = structuredClone(s);
  for (const p of Object.values(s2.provinces)) p.morale = 10;
  assert.ok(incomeOf(bot(s2)).gold < was);
  const open = { ...b, state: s2 }, low = incomeOf(open).gold;
  for (const p of Object.values(s2.provinces)) p.morale = 90;
  assert.ok(incomeOf(open).gold > low);
});
