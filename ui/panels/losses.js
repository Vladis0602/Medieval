// What an army loses to hunger and weather, in words (M6, D-117). Shared by the army bar, the
// route preview, the list of the realm and the alerts; the numbers come from engine/supply.js.

import { armyLosses, armyProvince, seasonAt } from "../../engine/index.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { battleOf } from "../../engine/battles.js";

/** An army that hunger costs less than this a day isn't worth an alert. */
const HUNGRY_PCT_PER_DAY = 0.5;

/** Companies or supply slots, to one decimal. */
export const fmtSupply = (n) => String(Math.round(n * 10) / 10);
const fmt = fmtSupply;
/** "about 3%" or "under 1%", per day. */
export const dayPct = (pctPerHour) => (pctPerHour * 24 < 1 ? "under 1%" : `about ${Math.round(pctPerHour * 24)}%`);

/** What an army loses where it is now, or null while it fights (it is spared until the battle ends). */
export function lossesNow(a, { world, engine, state }) {
  if (battleOf(state, a.id)) return null;
  return armyLosses(engine.rules, world, state, a, armyProvince(a, state.time), seasonAt(engine.rules.terrain, state.time, world.scenario.startSeason));
}

/** "about 4 days" / "less than a day" that the land still feeds the armies there. */
export function fedText(ms) {
  const days = Math.round(ms / MS_PER_DAY);
  return days < 1 ? "less than a day" : `about ${days} ${days === 1 ? "day" : "days"}`;
}

/** Is an army too big for the land it stands on, enough to matter? */
export function isHungry(losses) {
  return Boolean(losses) && losses.overPct * 24 >= HUNGRY_PCT_PER_DAY;
}

/**
 * "Loses about 5% strength a day <where>: 4 companies' worth too many for its supplies (5 of 1), bad weather",
 * or "" when it loses nothing.
 * @param {{pctPerHour: number, overPct: number, used: number, limit: number, forcedPct?: number}} l
 * @param {string} where  "here", "in Highcrag (winter)"
 */
export function lossText(l, where) {
  if (!(l.pctPerHour > 0)) return "";
  const weather = l.pctPerHour - l.overPct - (l.forcedPct ?? 0);
  const why = [
    l.forcedPct > 0 && "it is on a forced march",
    l.overPct > 0 && `${l.forcedPct > 0 ? "and " : ""}it needs supplies for ${fmt(l.used)}, the land feeds ${fmt(l.limit)}`,
    weather > 1e-9 && (l.overPct > 0 || l.forcedPct > 0 ? "and the weather is harsh" : "the weather is harsh"),
  ].filter(Boolean).join(" ");
  return `Loses ${dayPct(l.pctPerHour)} strength a day ${where}: ${why}`;
}
