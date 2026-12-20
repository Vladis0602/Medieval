// Deterministic randomness. Every random roll in the engine goes through seed(gameSeed, eventId).
// Pure integer maths (Math.imul, >>>), so results are identical in every JS runtime.
//
// Security: in multiplayer the gameSeed is secret (never sent to clients), and eventId must be
// assigned by the engine (e.g. "sch_12/roll"), never taken from player-chosen values such as
// orderId, or a player could pick ids that give good rolls.

/**
 * cyrb128 string hash: four 32-bit unsigned integers.
 * @param {string} str
 * @returns {[number, number, number, number]}
 */
function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * Hash a string to a 32-character hex digest (not cryptographic). Used for state fingerprints.
 * @param {string} str
 * @returns {string}
 */
export function hashString(str) {
  return cyrb128(str).map((h) => h.toString(16).padStart(8, "0")).join("");
}

/**
 * sfc32 generator: returns floats in [0, 1).
 * @returns {() => number}
 */
function sfc32(a, b, c, d) {
  return function next() {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/** Rounds discarded after seeding so similar seeds give unrelated streams. */
const WARM_UP_ROUNDS = 15;

/**
 * @typedef {object} Rng
 * @property {() => number} next              float in [0, 1)
 * @property {(min: number, max: number) => number} int    integer in [min, max], both inclusive
 * @property {(min: number, max: number) => number} range  float in [min, max)
 * @property {(p: number) => boolean} chance  true with probability p
 * @property {<T>(items: T[]) => T} pick      one element, uniformly
 */

/**
 * Create the random stream for one event. The same (gameSeed, eventId) always gives the same stream.
 * @param {number|string} gameSeed  the match seed (safe integer or non-empty string)
 * @param {string} eventId          stable, engine-assigned id of what is being rolled
 * @returns {Rng}
 */
export function seed(gameSeed, eventId) {
  const seedOk = (typeof gameSeed === "number" && Number.isSafeInteger(gameSeed)) ||
    (typeof gameSeed === "string" && gameSeed.length > 0);
  if (!seedOk) throw new TypeError(`rng: gameSeed must be a safe integer or a non-empty string, got ${gameSeed}`);
  if (typeof eventId !== "string" || eventId.length === 0) {
    throw new TypeError(`rng: eventId must be a non-empty string, got ${eventId}`);
  }
  const next = sfc32(...cyrb128(`${gameSeed}|${eventId}`));
  for (let i = 0; i < WARM_UP_ROUNDS; i++) next();
  return {
    next,
    int(min, max) {
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
        throw new RangeError(`rng.int: bad bounds ${min}..${max}`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    range(min, max) {
      return min + next() * (max - min);
    },
    chance(p) {
      return next() < p;
    },
    pick(items) {
      if (!Array.isArray(items) || items.length === 0) throw new RangeError("rng.pick: empty list");
      return items[Math.floor(next() * items.length)];
    },
  };
}
