// The line under the clock in the top bar (M5.5, D-106): season and victory points.

import { realmVp, seasonAt } from "../../engine/index.js";
import { label } from "../html.js";

/**
 * @param {{world: any, rules: any, state: any, realmId: string}} o
 * @returns {string}  plain text, e.g. "Spring · 11 of 137 VP"
 */
export function seasonLine({ world, rules, state, realmId }) {
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  return `${label(season)} · ${realmVp(world, state)[realmId] ?? 0} of ${world.vpTotal} VP`;
}
