// Forced marches (M12.7, GDD §9, D-177): an army told to hurry (army.forced) marches faster in the land
// of its own realm and its allies, and loses strength for every hour of it. Elsewhere it marches as
// ever and loses nothing. Numbers: terrain.json forcedMarch. The orders are in engine/orders/movement.js.

import { armyEffects } from "./characters.js";
import { allied } from "./diplomacy.js";
import { paceOf } from "./pace.js";

/** Can this army hurry in a province? */
export function forcedLand(state, army, pid) {
  const owner = state.provinces[pid]?.owner;
  return Boolean(army.forced && owner) && (owner === army.owner || allied(state, army.owner, owner));
}

/** % of its strength an army loses per game hour of marching in a province; 0 where it can't hurry. */
export function forcedLoss(rules, state, army, pid) {
  if (!forcedLand(state, army, pid)) return 0;
  return rules.terrain.forcedMarch.lossPctPerHour * paceOf(rules, state).marchSpeed * (1 + (armyEffects(rules, state, army).attritionPct ?? 0));
}
