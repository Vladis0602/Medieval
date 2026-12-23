// The game's side of the line between the game and the screen (M11, D-157): it owns the player host
// and answers messages. It runs in a Web Worker (host/worker.js), or in the page itself where a
// browser allows no worker. Everything that crosses the line is plain data, and with every answer
// goes what changed in the player's view since the last one, so nothing else needs to be sent.

import { createEngine } from "../engine/index.js";
import { createDelta } from "./delta.js";
import { loadWorld } from "./loadGame.js";
import { createPlayerHost } from "./playerHost.js";

/**
 * @param {{load?: typeof loadWorld, now?: () => number}} [o]  for tests
 * @returns {(message: {id: number, call: string, args?: any}) => Promise<any>}  the answer to a message; one at a time
 */
export function createSession({ load = loadWorld, now } = {}) {
  let loading = null;
  /** @type {any} */
  let host = null;
  const view = createDelta();
  const full = createDelta();
  let fullSent = null;
  let mindSent = "";

  const calls = {
    /** Loading can begin before the player's realm is known. */
    load({ mapId, scenarioId }) { loading = load(mapId, scenarioId); loading.catch(() => {}); },
    async start({ gameSeed, realmId, playerId, debug, difficulty, speed }) {
      const { rules, world } = await loading;
      const engine = createEngine(rules, { world });
      const state = engine.createGame({ gameSeed, players: [{ id: playerId, realmId, difficulty }] });
      host = createPlayerHost({ engine, state, playerId, debug, ...(speed && { speed }), ...(now && { now }) });
      return { speed: host.getSpeed() };
    },
    frame() { host.update(); },
    submit(order) { const { ok, ref, code, reason } = host.submit(order); return { ok, ref, code, reason }; },
    pause() { host.pause(); },
    resume() { host.resume(); },
    setSpeed(s) { host.setSpeed(s); },
    // Only a debug host has these.
    setFullMap(on) { host.setFullMap(on); },
    setFriendlyBots(on) { host.setFriendlyBots(on); },
  };

  /** What the debug overview asked for, if it is news. */
  function wanted({ full: wantsFull, mind }) {
    const out = {};
    const state = host.fullState();
    if (wantsFull && state !== fullSent) { out.full = full(state); fullSent = state; }
    if (mind) {
      const next = host.botMind(mind);
      const text = JSON.stringify([mind, next]);
      if (text !== mindSent) { out.mind = { realmId: mind, mind: next }; mindSent = text; }
    }
    return out;
  }

  return async ({ id, call, args, want }) => {
    try {
      if (!Object.hasOwn(calls, call)) throw new Error(`session: unknown call "${call}"`);
      const result = calls[call](args);
      // Only starting waits for something; the rest is answered in the order it was asked.
      const value = result instanceof Promise ? await result : result;
      return { id, value, ...(host && { view: view(host.getState()) }), ...(host?.fullState && want && wanted(want)) };
    } catch (err) {
      return { id, error: err?.message ?? String(err) };
    }
  };
}
