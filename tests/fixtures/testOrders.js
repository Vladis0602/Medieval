// Fixture rules for engine-core tests (M1). Real order types arrive with later milestones; these
// exercise the framework: payload schema, rule validation, scheduled events, randomness and ticks.
// They are passed to createEngine as extensions and never ship in the engine.

import { reject } from "../../engine/orders/validate.js";
import { minutes } from "../../engine/time.js";

export const testOrders = {
  /** Add gold to your own realm's test treasury. */
  TestGrant: {
    schema: { amount: { type: "integer", min: 1, max: 1000 } },
    validate(state, order, { player }) {
      if (!state.realms[player.realmId]) return reject("NoRealm", "Player has no realm");
      return null;
    },
    apply(draft, order, ctx) {
      const realm = draft.realms[ctx.player.realmId];
      realm.gold = (realm.gold ?? 0) + order.payload.amount;
    },
  },

  /** Spend gold on a dice roll that resolves after a delay and may repeat. */
  TestRoll: {
    schema: {
      delayMinutes: { type: "integer", min: 0, max: 10_000 },
      repeat: { type: "integer", min: 0, max: 50, optional: true },
      cost: { type: "integer", min: 0, max: 1000 },
    },
    validate(state, order, { player }) {
      const gold = state.realms[player.realmId].gold ?? 0;
      if (gold < order.payload.cost) return reject("NotEnoughGold", `Needs ${order.payload.cost} gold, has ${gold}`);
      return null;
    },
    apply(draft, order, ctx) {
      const { delayMinutes, repeat = 0, cost } = order.payload;
      draft.realms[ctx.player.realmId].gold -= cost;
      ctx.schedule(ctx.time + minutes(delayMinutes), "TestRollDue", {
        realmId: ctx.player.realmId, every: minutes(delayMinutes), left: repeat,
      });
    },
  },
};

export const testScheduled = {
  /** The roll depends on the gold at that moment, so tick order matters to the result. */
  TestRollDue(draft, item, ctx) {
    const { realmId, every, left } = item.payload;
    const realm = draft.realms[realmId];
    const roll = ctx.rng("d6").int(1, 6);
    realm.gold += roll;
    ctx.emit("TestRolled", { realmId, roll, gold: realm.gold });
    if (left > 0) ctx.schedule(ctx.time + Math.max(every, 1), "TestRollDue", { realmId, every, left: left - 1 });
  },
};

export const testTickSystems = [
  /** +1 gold per realm per tick, and a random bonus that uses the tick's own seed. */
  function testIncome(draft, ctx) {
    const rng = ctx.rng("bonus");
    for (const id of Object.keys(draft.realms).sort()) {
      const realm = draft.realms[id];
      realm.gold = (realm.gold ?? 0) + 1 + (rng.chance(0.1) ? 1 : 0);
    }
  },
];

export const testSetup = {
  gameSeed: 1234,
  mapId: "test",
  scenarioId: "test",
  realms: [{ id: "realm_a", name: "Realm A" }, { id: "realm_b", name: "Realm B" }],
  players: [
    { id: "player_1", realmId: "realm_a" },
    { id: "bot_1", realmId: "realm_b", kind: "bot" },
  ],
};
