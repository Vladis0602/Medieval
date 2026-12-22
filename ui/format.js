import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "../engine/time.js";

/**
 * Format a game time (ms since the match start) as "Day 3 · 14:05". Day 1 starts at 00:00.
 * @param {number} ms
 * @returns {string}
 */
export function formatGameTime(ms) {
  const day = Math.floor(ms / MS_PER_DAY) + 1;
  const h = Math.floor((ms % MS_PER_DAY) / MS_PER_HOUR);
  const m = Math.floor((ms % MS_PER_HOUR) / MS_PER_MINUTE);
  return `Day ${day} · ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }); // made once: toLocaleString is slow

/** A whole number with thousands separators: "1,050". */
export const wholeNumber = (n) => NUMBER.format(n);
