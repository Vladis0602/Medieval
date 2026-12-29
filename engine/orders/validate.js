// Order validation framework. Every order is treated as potentially malicious (in multiplayer it
// will come from an untrusted client): the shape, the player and the payload are checked before
// any handler runs, and anything unexpected is rejected with a code and a readable reason.

import { isId } from "../state.js";

/** Largest accepted payload, as JSON text. Guards the engine against oversized orders. */
const MAX_PAYLOAD_CHARS = 4096;

const ORDER_KEYS = ["orderId", "playerId", "issuedAt", "type", "payload"];
const TYPE_RE = /^[A-Z][A-Za-z0-9]{0,47}$/;

/**
 * @typedef {object} Rejection
 * @property {string} code    PascalCase reason code, e.g. "UnknownOrderType"
 * @property {string} reason  human-readable explanation
 * @property {{name: string, level: number}} [needs]  the building that is missing, for "BuildingRequired"
 */

/**
 * @param {string} code
 * @param {string} reason
 * @param {Partial<Rejection>} [facts]  so that the interface needn't read them out of the text
 * @returns {Rejection}
 */
export function reject(code, reason, facts) {
  return { code, reason, ...facts };
}

/** @param {unknown} v */
function isPlainObject(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Check the order envelope {orderId, playerId, issuedAt, type, payload}: exact keys, types,
 * sizes. Does not look at the state.
 * @param {unknown} order
 * @returns {Rejection|null}
 */
export function checkOrderShape(order) {
  if (!isPlainObject(order)) return reject("BadOrder", "Order must be a plain object");
  const o = /** @type {Record<string, unknown>} */ (order);
  const extra = Object.keys(o).filter((k) => !ORDER_KEYS.includes(k));
  if (extra.length) return reject("BadOrder", `Unexpected order field(s): ${extra.join(", ")}`);
  if (!isId(o.orderId)) return reject("BadOrder", "orderId must be a string id (letters, digits, _ or -; max 64)");
  if (!isId(o.playerId)) return reject("BadOrder", "playerId must be a string id");
  if (!Number.isFinite(o.issuedAt) || /** @type {number} */ (o.issuedAt) < 0) {
    return reject("BadOrder", "issuedAt must be a non-negative number");
  }
  if (typeof o.type !== "string" || !TYPE_RE.test(o.type)) return reject("BadOrder", "type must be a PascalCase string");
  if (!isPlainObject(o.payload)) return reject("BadOrder", "payload must be a plain object");
  let text;
  try {
    text = JSON.stringify(o.payload);
  } catch {
    return reject("BadOrder", "payload must be plain JSON");
  }
  if (text.length > MAX_PAYLOAD_CHARS) return reject("BadOrder", `payload is larger than ${MAX_PAYLOAD_CHARS} characters`);
  return null;
}

/**
 * @typedef {object} FieldSpec
 * @property {"id"|"string"|"integer"|"number"|"boolean"|"enum"|"ids"|"stops"|"counts"|"amounts"} type
 *   ids: a list of string ids, at most maxItems; stops: the same, or points on roads {a, b, f};
 *   counts: a plain object of id → positive integer (e.g. companies per unit type), at most maxKeys keys;
 *   amounts: the same with numbers from min to max (e.g. goods per resource)
 * @property {boolean} [optional]
 * @property {number} [min]        integer/number: lowest allowed value
 * @property {number} [max]        integer/number: highest allowed value
 * @property {number} [maxLength]  string: longest allowed length
 * @property {readonly string[]} [values]  enum: allowed values
 * @property {number} [maxItems]   ids: most entries allowed
 * @property {number} [maxKeys]    counts: most keys allowed (default 32)
 */

const isRoadPoint = (v) => isPlainObject(v) && Object.keys(v).length === 3 && isId(v.a) && isId(v.b) && Number.isFinite(v.f) && v.f > 0 && v.f < 1;

function checkField(key, value, spec) {
  switch (spec.type) {
    case "id":
      return isId(value) ? null : `${key} must be a string id`;
    case "ids":
      return Array.isArray(value) && value.length <= spec.maxItems && value.every(isId) ? null : `${key} must be a list of at most ${spec.maxItems} ids`;
    case "stops": // the stops of a march (engine/stops.js): town ids, or points on roads
      return Array.isArray(value) && value.length <= spec.maxItems && value.every((v) => isId(v) || isRoadPoint(v)) ? null : `${key} must be a list of at most ${spec.maxItems} towns or road points`;
    case "string":
      if (typeof value !== "string") return `${key} must be a string`;
      return spec.maxLength !== undefined && value.length > spec.maxLength ? `${key} is longer than ${spec.maxLength}` : null;
    case "boolean":
      return typeof value === "boolean" ? null : `${key} must be true or false`;
    case "enum":
      return spec.values?.includes(value) ? null : `${key} must be one of: ${spec.values?.join(", ")}`;
    case "integer":
    case "number": {
      const ok = spec.type === "integer" ? Number.isSafeInteger(value) : Number.isFinite(value);
      if (!ok) return `${key} must be ${spec.type === "integer" ? "an integer" : "a number"}`;
      if (spec.min !== undefined && value < spec.min) return `${key} must be at least ${spec.min}`;
      if (spec.max !== undefined && value > spec.max) return `${key} must be at most ${spec.max}`;
      return null;
    }
    case "counts":
    case "amounts": {
      if (!isPlainObject(value)) return `${key} must be an object of counts`;
      const entries = Object.entries(value);
      if (!entries.length) return `${key} must not be empty`;
      if (entries.length > (spec.maxKeys ?? 32)) return `${key} has more than ${spec.maxKeys ?? 32} entries`;
      for (const [k, n] of entries) {
        if (!isId(k)) return `${key}: "${k}" is not an id`;
        if (spec.type === "amounts") {
          if (!Number.isFinite(n) || n < spec.min || n > spec.max) return `${key}.${k} must be a number from ${spec.min} to ${spec.max}`;
        } else if (!Number.isSafeInteger(n) || n < 1) return `${key}.${k} must be a whole number of at least 1`;
      }
      return null;
    }
    default:
      throw new Error(`order schema: unknown field type "${spec.type}" for ${key}`);
  }
}

/**
 * Check a payload against a declarative schema. Unknown keys are rejected.
 * @param {Record<string, unknown>} payload
 * @param {Record<string, FieldSpec>} schema
 * @returns {Rejection|null}
 */
export function checkPayload(payload, schema) {
  for (const key of Object.keys(payload)) {
    if (!Object.hasOwn(schema, key)) return reject("BadPayload", `Unexpected payload field "${key}"`);
  }
  for (const [key, spec] of Object.entries(schema)) {
    if (!Object.hasOwn(payload, key) || payload[key] === undefined) {
      if (spec.optional) continue;
      return reject("BadPayload", `Missing payload field "${key}"`);
    }
    const problem = checkField(key, payload[key], spec);
    if (problem) return reject("BadPayload", problem);
  }
  return null;
}

/** Province of the order's realm, or a rejection. */
export function ownProvince(state, ctx, pid) {
  if (!Object.hasOwn(state.provinces, pid)) return { error: reject("UnknownProvince", `Unknown province "${pid}"`) };
  const prov = state.provinces[pid];
  if (prov.owner !== ctx.player.realmId) return { error: reject("NotOwner", `${pid} does not belong to your realm`) };
  return { prov };
}
