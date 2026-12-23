// The bots (M11, GDD §18, D-146): what one bot player orders now, and why. Every bot sees only
// visibleState and answers with orders like a player's; the host sends them (host/localHost.js).
// Pure: no clock, no dice of its own, nothing remembered between two thinks.
//
// A behaviour is a function (bot) => Thought[]. To add one, write it in its own file and list it in
// BEHAVIOURS: the first come first, so what matters most gets the gold.

import { builder } from "./builder.js";
import { levies } from "./levies.js";
import { lords } from "./lords.js";
import { personalityOf } from "./personality.js";

/**
 * @typedef {object} Bot  what a behaviour gets
 * @property {any} engine
 * @property {import("../engine/rules.js").Rules} rules
 * @property {import("../engine/world.js").World} world
 * @property {any} state      what the bot may see (visibleState)
 * @property {string} playerId
 * @property {string} realmId
 * @property {Record<string, number>} weights  its personality
 * @property {(type: string, payload: any) => boolean} allowed  would the engine accept this order now?
 */
/** @typedef {{type: string, payload: any, why: string}} Thought  an order, and the reason in plain words */

/** @type {((bot: Bot) => Thought[])[]} */
const BEHAVIOURS = [lords, levies, builder];

/**
 * @param {ReturnType<typeof import("../engine/engine.js").createEngine>} engine  with a world
 * @param {{behaviours?: typeof BEHAVIOURS}} [o]
 */
export function createBots(engine, { behaviours = BEHAVIOURS } = {}) {
  const { rules, world } = engine;
  return {
    /** The players run by bots, fallen ones too: their turns keep their place in the hour. */
    ids: (state) => Object.values(state.players).filter((p) => p.kind === "bot").map((p) => p.id),
    /**
     * @param {any} state  the real state; only the bot's view of it goes further
     * @param {string} playerId
     * @returns {Thought[]}
     */
    think(state, playerId) {
      const { realmId } = state.players[playerId];
      if (state.realms[realmId].status !== "active") return [];
      const view = engine.visibleState(state, playerId);
      const allowed = (type, payload) => !engine.checkOrder(view, { orderId: "bot_check", playerId, issuedAt: view.time, type, payload });
      const bot = { engine, rules, world, state: view, playerId, realmId, weights: personalityOf(rules, world, realmId).weights, allowed };
      return behaviours.flatMap((b) => b(bot));
    },
  };
}
