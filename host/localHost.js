// Local host: runs the engine for single-player. It owns the clock: game time = game time at the
// last anchor + real time since then × GAME_SPEED. Pause and speed changes are single-player
// conveniences and live here, never in the engine. Multiplayer will use a remote host with the
// same getState / submit interface and no pause or speed control.

import { MS_PER_HOUR } from "../engine/time.js";
import { lastOrderNumber } from "./orderIds.js";

/** How many thoughts of each bot are kept (debug). */
const THOUGHTS_KEPT = 60;

/**
 * @typedef {object} LocalHostOptions
 * @property {ReturnType<typeof import("../engine/engine.js").createEngine>} engine
 * @property {import("../engine/state.js").GameState} state  starting state
 * @property {number} [speed]      GAME_SPEED; default rules.time.gameSpeeds.singleplayerDefault
 * @property {boolean} [paused]    start paused (default false)
 * @property {{ids: (state: any) => string[], think: (state: any, playerId: string) => import("../bots/index.js").Thought[]}} [bots]
 *   the bot players (bots/index.js). Each thinks once every thinkEveryHours of game time, one after
 *   the other, spread evenly over it: at fixed game times, so it doesn't depend on the frames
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
  let orderCount = Math.max(0, ...Object.keys(state.players).map((id) => lastOrderNumber(state, id)));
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

  /** What each bot did lately and why, newest last. @type {Record<string, any[]>} */
  const thoughts = {};
  /** Bot orders that were wrong from the start: there should be none (D-161). */
  const refused = [];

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
    for (let next = nextThink(); next && !current.result && next.at <= t; next = nextThink()) {
      const { at, playerId } = next;
      current = engine.advanceTo(current, at);
      if (current.result) break;
      const before = current;
      const thoughtsNow = bots.think(before, playerId);
      const orders = thoughtsNow.map(({ type, payload }, i) => ({ orderId: `bot_${at}_${i}`, playerId, issuedAt: at, type, payload }));
      for (const [i, r] of take(orders).entries()) {
        const { type, payload, why } = thoughtsNow[i], order = orders[i];
        // Overtaken by the bot's own orders just before it (a war declared, a commander sent off): dropped.
        if (!r.ok && !engine.checkOrder(before, order)) continue;
        if (!r.ok) refused.push({ time: at, playerId, type, reason: r.reason });
        remember(playerId, { time: at, type, payload, why, ok: r.ok, reason: r.reason ?? "" });
      }
    }
    current = engine.advanceTo(current, t);
    return current;
  }

  /** Which bot thinks next after now, and when. */
  function nextThink() {
    const ids = bots?.ids(current) ?? [];
    const step = engine.rules.data.bots.global.thinkEveryHours * MS_PER_HOUR;
    let next = null;
    for (const [i, playerId] of ids.entries()) {
      const offset = Math.floor((i * step) / ids.length);
      const at = (Math.floor((current.time - offset) / step) + 1) * step + offset;
      if (!next || at < next.at) next = { at, playerId };
    }
    return next;
  }

  /** Keep a thought; one that only repeats the last is counted, not listed again. */
  function remember(playerId, thought) {
    const list = (thoughts[playerId] ??= []);
    const last = list.at(-1);
    const same = last && ["type", "why", "ok", "reason"].every((k) => last[k] === thought[k]) && JSON.stringify(last.payload) === JSON.stringify(thought.payload);
    if (same) list[list.length - 1] = { ...thought, times: last.times + 1 };
    else list.push({ ...thought, times: 1 });
    if (list.length > THOUGHTS_KEPT) list.shift();
  }

  /** Give the engine orders, one after the other, and remember those that were accepted. */
  function take(orders) {
    const { state: after, results } = engine.applyOrders(current, orders, current.time);
    current = after;
    for (const [i, r] of results.entries()) if (r.ok) journal.push({ time: current.time, order: structuredClone(orders[i]) });
    return results;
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
    refused,
    /** What a bot did lately and why (debug). */
    thoughts: (playerId) => thoughts[playerId] ?? [],

    /**
     * Apply an order now (also while paused).
     * @param {object} order {orderId, playerId, issuedAt, type, payload}
     * @returns {import("../engine/engine.js").OrderResult}
     */
    submit(order) {
      update();
      const [result] = take([order]);
      return { state: current, ...result };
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
