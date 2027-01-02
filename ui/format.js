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
/** The same for any number, rounded. */
export const rounded = (n) => wholeNumber(Math.round(n));
/** What a realm surely has: rounded down. */
export const roundedDown = (n) => wholeNumber(Math.floor(n + 1e-9)); // a rounding remainder below 0 is 0, not −1
/** "+3", "−0.5". */
export const signed = (n, digits = 0) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(digits)}`;
/** A share as a percentage: "40%". */
export const percent = (share) => `${Math.round(share * 100)}%`;
/** "1 army", "3 armies". */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** "2nd", "11th". */
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** "France, Poland and Venice". */
export const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * A realm's name without its rank, for the map and for lists: "Kingdom of France" → "France", "Welf Germany (Otto IV)" → "Welf Germany",
 * "Grand Principality of Vladimir" → "Vladimir".
 * @param {string} name
 */
export function shortRealmName(name) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  return /^[\p{L}-]+(?: [\p{L}-]+)? of (?:the )?(.+)$/u.exec(plain)?.[1] ?? plain;
}

/** A realm's short name inside a sentence: "France", "the Byzantine Empire". */
export const withArticle = (name) => (/(Empire|Caliphate|Republic|League|States)$/.test(name) ? `the ${name}` : name);

/** The town of a province, or null: a few have none, "—" in the map data. @param {{seat?: string|null}} geo */
export const townOrNone = (geo) => (geo?.seat && geo.seat !== "—" ? geo.seat : null);
