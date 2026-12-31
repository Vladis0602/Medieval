// When the next season begins, in a sentence (D-212).

import { seasonAt } from "../../engine/index.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { label } from "../html.js";

/** "Summer begins in 5 days", or "" if no other season comes before the match ends. */
export function nextSeason(rules, world, state) {
  if (state.result) return "";
  const { startSeason } = world.scenario;
  const now = seasonAt(rules.terrain, state.time, startSeason);
  const today = Math.floor(state.time / MS_PER_DAY);
  for (let d = 1; d <= 60; d++) {
    const s = seasonAt(rules.terrain, (today + d) * MS_PER_DAY, startSeason);
    if (s !== now) { const days = Math.ceil(d - (state.time / MS_PER_DAY - today)); return `${label(now)} now. ${label(s)} begins in ${days} ${days === 1 ? "day" : "days"}.`; }
  }
  return "";
}
