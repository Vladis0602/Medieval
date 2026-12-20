// Engine-internal helpers that write to a private draft of the state (see engine.js):
// stable ids, the append-only event log and the scheduled-event queue.
// Never call these on a state object that someone else holds.

import { isGameTime } from "./time.js";

/**
 * Next stable id for a prefix, e.g. nextId(draft, "army") → "army_1".
 * @param {import("./state.js").GameState} draft
 * @param {string} prefix
 * @returns {string}
 */
export function nextId(draft, prefix) {
  const n = draft.nextIds[prefix] ?? 1;
  draft.nextIds[prefix] = n + 1;
  return `${prefix}_${n}`;
}

/**
 * Append an event to the log. The log is append-only: existing entries are never changed.
 * @param {import("./state.js").GameState} draft
 * @param {string} type     PascalCase event type
 * @param {object} [payload]
 * @returns {import("./state.js").GameEvent}
 */
export function appendEvent(draft, type, payload = {}) {
  const event = { id: nextId(draft, "evt"), type, time: draft.time, payload };
  draft.events.push(event);
  return event;
}

/**
 * Queue an event to resolve at game time `at` (≥ now). Equal times resolve in creation order.
 * @param {import("./state.js").GameState} draft
 * @param {number} at
 * @param {string} type
 * @param {object} [payload]
 * @returns {string} the scheduled event id ("sch_<n>")
 */
export function scheduleEvent(draft, at, type, payload = {}) {
  if (!isGameTime(at) || at < draft.time) {
    throw new RangeError(`scheduleEvent: time ${at} is invalid or before now (${draft.time})`);
  }
  const seq = draft.nextIds.sch ?? 1;
  const id = nextId(draft, "sch");
  const item = { id, seq, at, type, payload };
  const q = draft.scheduled;
  let i = q.length;
  while (i > 0 && (q[i - 1].at > at || (q[i - 1].at === at && q[i - 1].seq > seq))) i--;
  q.splice(i, 0, item);
  return id;
}

/**
 * Remove a scheduled event before it fires.
 * @param {import("./state.js").GameState} draft
 * @param {string} id
 * @returns {boolean} true if it was queued
 */
export function cancelScheduled(draft, id) {
  const i = draft.scheduled.findIndex((s) => s.id === id);
  if (i < 0) return false;
  draft.scheduled.splice(i, 1);
  return true;
}
