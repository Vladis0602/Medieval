// Local host: runs the engine for single-player. It owns the clock: game time = game time at the
// last anchor + real time since then × GAME_SPEED. Pause and speed changes are single-player
// conveniences and live here, never in the engine. Multiplayer will use a remote host with the
// same getState / submit interface and no pause or speed control.

import { MS_PER_HOUR } from "../engine/time.js";

/**
 * @typedef {object} LocalHostOptions
 * @property {ReturnType<typeof import("../engine/engine.js").createEngine>} engine
 * @property {import("../engine/state.js").GameState} state  starting state
 * @property {number} [speed]      GAME_SPEED; default rules.time.gameSpeeds.singleplayerDefault
 * @property {boolean} [paused]    start paused (default false)
 * @property {(state: any) => {playerId: string, type: string, payload: any}[]} [bots]  what the bots order now
 *   (bots/lords.js); asked at every full thinkEveryHours of game time, so it doesn't depend on the frames
 * @property {() => number} [now]  real clock in ms (default performance.now); injectable for tests
 */

/**
 * @param {LocalHostOptions} opts
 */
export function createLocalHost({ engine, state, speed, paused = false, bots, now = () => globalThis.performance.now() }) {
  const mode = "singleplayer";
  const speeds = engine.rules.time.gameSpeeds;
  let current = state;
  let gameSpeed = checkSpeed(speed ?? speeds.singleplayerDefault);
  let isPaused = paused;
  let anchorReal = now();
  let anchorGame = current.time;
  let orderCount = 0;
  /** Accepted orders with the game time they took effect: enough to replay the match. */
  const journal = [];

  function checkSpeed(s) {
    if (typeof s !== "number" || !Number.isFinite(s) || s <= 0 || s > speeds.debugMax) {
      throw new RangeError(`localHost: speed must be in (0, ${speeds.debugMax}], got ${s}`);
    }
    return s;
  }

  function requireSingleplayer(what) {
    if (mode !== "singleplayer") throw new Error(`${what} is only available in single-player`);
  }

  /** Current game time (ms) by the real clock. Never goes backwards. */
  function gameTime() {
    if (current.result) return current.time; // the match is over
    if (isPaused) return anchorGame;
    const t = anchorGame + Math.floor((now() - anchorReal) * gameSpeed);
    return Math.max(t, current.time);
  }

  /** Re-anchor the clock at the current game time (before pause, resume or speed change). */
  function reanchor() {
    anchorGame = gameTime();
    anchorReal = now();
  }

  /** Advance the engine to the current game time. Call this every frame or on a timer. */
  function update() {
    const t = gameTime();
    for (let at = nextThink(); bots && !current.result && at <= t; at = nextThink()) {
      current = engine.advanceTo(current, at);
      for (const [i, o] of bots(current).entries()) take({ orderId: `bot_${at}_${i}`, playerId: o.playerId, issuedAt: at, type: o.type, payload: o.payload });
    }
    current = engine.advanceTo(current, t);
    return current;
  }

  /** The next game time after now at which the bots think. */
  function nextThink() {
    const step = engine.rules.data.bots.global.thinkEveryHours * MS_PER_HOUR;
    return (Math.floor(current.time / step) + 1) * step;
  }

  /** Give the engine an order, and remember it if it was accepted. */
  function take(order) {
    const result = engine.applyOrder(current, order, current.time);
    current = result.state;
    if (result.ok) journal.push({ time: current.time, order: structuredClone(order) });
    return result;
  }

  return {
    mode,
    getState: () => current,
    gameTime,
    update,
    getSpeed: () => gameSpeed,
    /** Also true once the match is over: its clock stands still for good. */
    isPaused: () => isPaused || Boolean(current.result),
    journal,

    /**
     * Apply an order now (also while paused).
     * @param {object} order {orderId, playerId, issuedAt, type, payload}
     * @returns {import("../engine/engine.js").OrderResult}
     */
    submit(order) {
      update();
      return take(order);
    },

    /** Build an order envelope with a fresh local id, issued now. */
    makeOrder(playerId, type, payload = {}) {
      orderCount += 1;
      return { orderId: `local_${orderCount}`, playerId, issuedAt: gameTime(), type, payload };
    },

    pause() {
      requireSingleplayer("Pause");
      if (isPaused) return;
      update();
      reanchor();
      isPaused = true;
    },

    resume() {
      requireSingleplayer("Resume");
      if (!isPaused) return;
      anchorReal = now();
      isPaused = false;
    },

    /** @param {number} s new GAME_SPEED */
    setSpeed(s) {
      requireSingleplayer("Speed change");
      checkSpeed(s);
      update();
      reanchor();
      gameSpeed = s;
    },
  };
}
