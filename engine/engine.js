// The engine: pure game rules. advanceTo and applyOrder take a state and return a new one; the
// input state is never changed. Internally each call works on one private copy ("draft") that
// handlers may change freely. The engine never reads the clock: time is always passed in.

import { visibleState as visibleStateRaw } from "./vision.js";
import { seed } from "./rng.js";
import { isGameTime } from "./time.js";
import { createState as createStateRaw, SCHEMA_VERSION } from "./state.js";
import { appendEvent, scheduleEvent, cancelScheduled, nextId } from "./log.js";
import { checkOrderShape, checkPayload, reject } from "./orders/validate.js";
import { CORE_ORDERS, CORE_SCHEDULED, CORE_TICK_SYSTEMS } from "./orders/index.js";
import { createGame as createGameRaw } from "./game.js";

/** Safety net: this many steps without game time moving means a handler is looping. */
const MAX_STEPS_AT_ONE_TIME = 100_000;

/**
 * @typedef {object} OrderResult
 * @property {import("./state.js").GameState} state  the new state (advanced to `time` even if rejected)
 * @property {boolean} ok        true if the order was accepted and applied
 * @property {string} [ref]      engine-assigned order reference ("ord_<n>") when accepted
 * @property {string} [code]     rejection code when not accepted
 * @property {string} [reason]   rejection explanation when not accepted
 */

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

/** A deep copy of plain JSON data: the state holds nothing else (three times as fast as structuredClone, D-243). */
function copyData(x) {
  if (typeof x !== "object" || x === null) return x;
  if (Array.isArray(x)) return x.map(copyData);
  const out = {};
  for (const k in x) out[k] = copyData(x[k]);
  return out;
}

/** Private writable copy. Logged events are immutable records, so they are shared, not copied; so is the
 *  record of applied orders, which grows all match long: applyOrders puts a new one in its place. What is
 *  scheduled and what is on its way in a trade never changes either (seaRaids.js replaces a plundered one, D-271). */
function cloneState(state) {
  const { events, appliedOrders, ...rest } = state;
  const draft = {};
  for (const k in rest) draft[k] = k === "scheduled" ? rest[k].slice() : k === "shipments" ? { ...rest[k] } : copyData(rest[k]);
  draft.appliedOrders = appliedOrders;
  draft.events = events.slice();
  return draft;
}

function assertState(state, world) {
  if (!state || state.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`engine: state schemaVersion ${state?.schemaVersion} is not ${SCHEMA_VERSION}; migrate it first`);
  }
  if (world && (state.mapId !== world.mapId || state.scenarioId !== world.scenarioId)) {
    throw new Error(`engine: state is for ${state.mapId}/${state.scenarioId}, this engine runs ${world.mapId}/${world.scenarioId}`);
  }
}

function assertTime(state, time) {
  if (!isGameTime(time)) throw new RangeError(`engine: time must be a non-negative integer (game ms), got ${time}`);
  if (time < state.time) throw new RangeError(`engine: time ${time} is before the state time ${state.time}`);
}

/**
 * Create an engine bound to a set of static rules and, for a real match, one world (map +
 * scenario). An engine without a world only runs bare states from createState (M1 tests, tools).
 * @param {import("./rules.js").Rules} rules  from buildRules()
 * @param {object} [extensions]
 * @param {import("./world.js").World} [extensions.world]  from buildWorld(); states must match its mapId/scenarioId
 * @param {Record<string, object>} [extensions.orders]     extra handlers on top of the core ones (test fixtures, tools)
 * @param {Record<string, Function>} [extensions.scheduled]
 * @param {Function[]} [extensions.tickSystems]
 */
export function createEngine(rules, extensions = {}) {
  const world = extensions.world ?? null;
  const orders = { ...CORE_ORDERS, ...extensions.orders };
  const scheduledHandlers = { ...CORE_SCHEDULED, ...extensions.scheduled };
  const tickSystems = [...CORE_TICK_SYSTEMS, ...(extensions.tickSystems ?? [])];
  const tickMs = rules.time.economyTickMs;

  /** Handler context; `sourceId` names what is acting and seeds its randomness. */
  function makeCtx(draft, sourceId, extra = {}) {
    return {
      rules,
      world,
      time: draft.time,
      rng: (label = "") => seed(draft.gameSeed, label ? `${sourceId}/${label}` : sourceId),
      emit: (type, payload = {}) => deepFreeze(appendEvent(draft, type, payload)),
      schedule: (at, type, payload = {}) => {
        if (!scheduledHandlers[type]) throw new Error(`engine: no handler for scheduled type "${type}"`);
        return scheduleEvent(draft, at, type, copyData(payload)); // its own copy: it is shared from state to state
      },
      cancel: (id) => cancelScheduled(draft, id),
      nextId: (prefix) => nextId(draft, prefix),
      ...extra,
    };
  }

  /**
   * Resolve everything due up to `time`, in time order. At equal times, scheduled events
   * (in creation order) come before the economy tick.
   */
  function runUntil(draft, time) {
    let steps = 0;
    let lastTime = draft.time;
    while (!draft.result) { // once somebody has won, the match stands still
      const next = draft.scheduled[0];
      if (next && next.at <= time && next.at <= draft.nextTickAt) {
        draft.scheduled.shift();
        draft.time = next.at;
        scheduledHandlers[next.type](draft, next, makeCtx(draft, next.id));
      } else if (draft.nextTickAt <= time) {
        draft.time = draft.nextTickAt;
        const ctx = makeCtx(draft, `tick_${draft.tick + 1}`);
        for (const system of tickSystems) system(draft, ctx);
        draft.tick += 1;
        draft.nextTickAt += tickMs;
      } else {
        break;
      }
      steps = draft.time === lastTime ? steps + 1 : 0;
      lastTime = draft.time;
      if (steps > MAX_STEPS_AT_ONE_TIME) throw new Error(`engine: stuck at time ${draft.time} (a handler keeps scheduling)`);
    }
    draft.time = time;
  }

  function nothingDue(state, time) {
    return Boolean(state.result) || state.nextTickAt > time && !(state.scheduled.length && state.scheduled[0].at <= time);
  }

  /**
   * Advance the game to `time`: every economy tick and scheduled event up to and including
   * `time` is resolved in order. One big jump gives the same result as many small steps.
   * @param {import("./state.js").GameState} state
   * @param {number} time  game ms, ≥ state.time
   * @returns {import("./state.js").GameState}
   */
  function advanceTo(state, time) {
    assertState(state, world);
    assertTime(state, time);
    if (nothingDue(state, time)) return time === state.time ? state : { ...state, time };
    const draft = cloneState(state);
    runUntil(draft, time);
    return draft;
  }

  /** All checks, in order. Returns a Rejection or null. Never changes state. */
  function checkOrder(state, order, time) {
    const shape = checkOrderShape(order);
    if (shape) return shape;
    const handler = orders[order.type];
    if (!handler || !Object.hasOwn(orders, order.type)) return reject("UnknownOrderType", `Unknown order type "${order.type}"`);
    const player = Object.hasOwn(state.players, order.playerId) ? state.players[order.playerId] : null;
    if (!player) return reject("UnknownPlayer", `Unknown player "${order.playerId}"`);
    if (player.status !== "active") return reject("PlayerEliminated", `Player "${order.playerId}" is no longer in the game`);
    if (state.appliedOrders[`${order.playerId}/${order.orderId}`]) {
      return reject("DuplicateOrder", `Order "${order.orderId}" was already applied`);
    }
    if (state.result) return reject("GameOver", "The game is over");
    const payloadProblem = checkPayload(order.payload, handler.schema ?? {});
    if (payloadProblem) return payloadProblem;
    return handler.validate ? handler.validate(state, order, { rules, world, time, player }) ?? null : null;
  }

  /**
   * Validate an order and, if it is legal, apply it at `time`. The state is first advanced to
   * `time`. A rejected order changes nothing else and comes back with a code and a reason.
   * @param {import("./state.js").GameState} state
   * @param {unknown} order  {orderId, playerId, issuedAt, type, payload}; untrusted
   * @param {number} time    game ms when the order takes effect (host/server time, not issuedAt)
   * @returns {OrderResult}
   */
  function applyOrder(state, order, time) {
    const { state: after, results } = applyOrders(state, [order], time);
    return { state: after, ...results[0] };
  }

  /**
   * Several orders at the same moment, one after the other: the same as applyOrder for each in turn, but
   * the state is copied only once (D-271).
   * @param {import("./state.js").GameState} state
   * @param {unknown[]} list
   * @param {number} time
   * @returns {{state: import("./state.js").GameState, results: {ok: boolean, ref?: string, code?: string, reason?: string}[]}}
   */
  function applyOrders(state, list, time) {
    const current = advanceTo(state, time);
    let draft = null;
    const results = list.map((order) => {
      const rejection = checkOrder(draft ?? current, order, time);
      if (rejection) return { ok: false, code: rejection.code, reason: rejection.reason };
      if (!draft) {
        draft = cloneState(current);
        draft.appliedOrders = { ...draft.appliedOrders };
      }
      const o = /** @type {{orderId: string, playerId: string, type: string}} */ (order);
      const ref = nextId(draft, "ord");
      draft.appliedOrders[`${o.playerId}/${o.orderId}`] = true;
      orders[o.type].apply(draft, structuredClone(order), makeCtx(draft, ref, { player: draft.players[o.playerId] }));
      runUntil(draft, time);
      return { ok: true, ref };
    });
    return { state: draft ?? current, results };
  }

  return {
    rules,
    world,
    /** @param {Parameters<typeof createStateRaw>[1]} opts */
    createState: (opts) => createStateRaw(rules, opts),
    /**
     * Initial state of a match on this engine's world.
     * @param {{gameSeed: number|string, players?: import("./game.js").PlayerSetup[]}} opts
     */
    createGame(opts) {
      if (!world) throw new Error("engine: createGame needs an engine created with a world");
      return createGameRaw(rules, world, opts);
    },
    advanceTo,
    applyOrder,
    applyOrders,
    /**
     * What a player may know of the state (engine/vision.js): the UI and bots read only this.
     * @param {import("./state.js").GameState} state
     * @param {string} playerId
     */
    visibleState(state, playerId) {
      if (!world) throw new Error("engine: visibleState needs an engine created with a world");
      return visibleStateRaw(rules, world, state, playerId);
    },
    /**
     * Would this order be accepted now? Runs every check of applyOrder without applying it, so
     * screens can grey out a button with the engine's own reason. `state` must already be at
     * `time` (a host's current state). Changes nothing.
     * @param {import("./state.js").GameState} state
     * @param {unknown} order
     * @param {number} [time]  default state.time
     * @returns {{code: string, reason: string}|null}  null if it would be accepted
     */
    checkOrder: (state, order, time = state.time) => {
      assertState(state, world);
      return checkOrder(state, order, time);
    },
    /** Order types this engine accepts. */
    orderTypes: () => Object.keys(orders),
  };
}
