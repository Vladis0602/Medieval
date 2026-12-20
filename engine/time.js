// Game time units. The engine measures game time in integer milliseconds since the match start
// (time 0 = day 1, 00:00, first season). These are unit conversions, not balance numbers:
// durations such as the economy tick come from engine/data/time.json.

export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

/** @param {number} n game minutes @returns {number} game ms */
export const minutes = (n) => Math.round(n * MS_PER_MINUTE);
/** @param {number} n game hours @returns {number} game ms */
export const hours = (n) => Math.round(n * MS_PER_HOUR);
/** @param {number} n game days @returns {number} game ms */
export const days = (n) => Math.round(n * MS_PER_DAY);

/**
 * True if t is a valid game time: a non-negative safe integer (ms).
 * @param {unknown} t
 * @returns {boolean}
 */
export function isGameTime(t) {
  return Number.isSafeInteger(t) && /** @type {number} */ (t) >= 0;
}
