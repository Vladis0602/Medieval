// The game's side of the line between the game and the screen (M11, D-157): it owns the player host
// and answers messages. It runs in a Web Worker (host/worker.js), or in the page itself where a
// browser allows no worker. Everything that crosses the line is plain data, and with every answer
// goes what changed in the player's view since the last one, so nothing else needs to be sent.

import { createEngine } from "../engine/index.js";
import { createDelta } from "./delta.js";
import { loadWorld } from "./loadGame.js";
import { createPlayerHost } from "./playerHost.js";
import { checkFits, createSaves } from "../storage/saves.js";
import { wakefulClock } from "./wakefulClock.js";

/**
 * @param {{load?: typeof loadWorld, now?: () => number, saves?: ReturnType<typeof createSaves>}} [o]  for tests
 * @returns {(message: {id: number, call: string, args?: any}) => Promise<any>}  the answer to a message; one at a time
 */
export function createSession({ load = loadWorld, now = wakefulClock(), saves = createSaves() } = {}) {
  let loading = null;
  /** @type {any} */
  let host = null;
  /** The match being played, as its saves are labelled. */
  let match = null;
  const view = createDelta();
  const full = createDelta();
  let fullSent = null;
  let mindSent = "";

  const calls = {
    /** Loading can begin before the player's realm is known. */
    load({ mapId, scenarioId }) { loading = load(mapId, scenarioId); loading.catch(() => {}); },
    /** A new game, or with saveId one that goes on, paused. */
    async start({ saveId, debug, ...fresh }) {
      const { rules, world } = await loading;
      const engine = createEngine(rules, { world });
      const { gameId, game } = saveId ? await loaded(saveId, world) : { gameId: saves.newGameId(), game: begun(engine, fresh) };
      const { state, playerId, lastSeen } = game;
      const speeds = rules.time.gameSpeeds;
      const speed = game.speed === speeds.debugMax && !debug ? speeds.singleplayerFast : game.speed; // its button is a debug tool
      const paused = Boolean(saveId);
      host = createPlayerHost({ engine, state, playerId, debug, lastSeen, paused, ...(speed && { speed }), now });
      const { realmId, difficulty } = state.players[playerId];
      const { name, color } = world.realms[realmId];
      await saves.follow(gameId);
      match = { gameId, mapId: world.mapId, scenarioId: world.scenarioId, realmId, realmName: name, color, difficulty, pace: state.pace, years: state.years };
      return { speed: host.getSpeed(), paused, gameId, ...(debug && { seed: state.gameSeed }) };
    },
    /** Write the game down as it is now. The answer is the save's head: the game itself stays here. */
    save({ kind }) {
      const game = host.toSave();
      return saves.write({ ...match, kind, time: game.state.time, over: Boolean(game.state.result) }, game);
    },
    /** The game as it is now, for a file: unlike save it needs no store of the browser. */
    record() {
      const game = host.toSave();
      return { head: { ...match, kind: "manual", time: game.state.time, over: Boolean(game.state.result) }, game };
    },
    frame() { host.update(); },
    submit(order) { const { ok, ref, code, reason } = host.submit(order); return { ok, ref, code, reason }; },
    advise: () => host.advise(),
    pause() { host.pause(); },
    resume() { host.resume(); },
    setSpeed(s) { host.setSpeed(s); },
    // Only a debug host has these.
    setFullMap(on) { host.setFullMap(on); },
    setFriendlyBots(on) { host.setFriendlyBots(on); },
  };

  const begun = (engine, { gameSeed, realmId, playerId, difficulty, pace, years, speed }) =>
    ({ state: engine.createGame({ gameSeed, pace, years, players: [{ id: playerId, realmId, difficulty }] }), playerId, speed, lastSeen: {} });

  async function loaded(saveId, world) {
    const { head, game } = await saves.read(saveId);
    checkFits(game.state, world);
    return { gameId: head.gameId, game };
  }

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
      // Only starting and saving wait for something; the rest is answered in the order it was asked.
      const value = result instanceof Promise ? await result : result;
      return { id, value, ...(host && { view: view(host.getState()) }), ...(host?.fullState && want && wanted(want)) };
    } catch (err) {
      return { id, error: err?.message ?? String(err) };
    }
  };
}
