// What an army loses to hunger and weather, in words (M6, D-117). Shared by the army bar and the
// route preview; the numbers come from engine/supply.js.

const fmt = (n) => String(Math.round(n * 10) / 10);

/**
 * "Loses about 5% strength a day <where>: 4 companies' worth too many for its supplies (5 of 1), bad weather",
 * or "" when it loses nothing.
 * @param {{pctPerHour: number, overPct: number, used: number, limit: number}} l
 * @param {string} where  "here", "in Highcrag (winter)"
 */
export function lossText(l, where) {
  if (!(l.pctPerHour > 0)) return "";
  const day = l.pctPerHour * 24;
  const why = [
    l.overPct > 0 && `it needs supplies for ${fmt(l.used)}, the land feeds ${fmt(l.limit)}`,
    l.pctPerHour - l.overPct > 1e-9 && (l.overPct > 0 ? "and the weather is harsh" : "the weather is harsh"),
  ].filter(Boolean).join(" ");
  return `Loses ${day < 1 ? "under 1" : `about ${Math.round(day)}`}% strength a day ${where}: ${why}`;
}
