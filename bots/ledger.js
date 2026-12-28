// What a bot's realm earns and spends per hour (D-271). Many behaviours ask in one turn, and the view a
// bot thinks on never changes, so each answer is worked out once per view.

import { realmIncome } from "../engine/economy.js";
import { matchEnd } from "../engine/victory.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { realmUpkeep } from "../engine/upkeep.js";

/** @type {WeakMap<object, Record<string, any>>} */
const KNOWN = new WeakMap();

function once(state, what, work) {
  if (!state.viewer) return work(); // not a player's view: it may still change
  let known = KNOWN.get(state);
  if (!known) KNOWN.set(state, known = {});
  return (known[what] ??= work());
}

/** Production per hour by resource; {} without land. For reading only. @returns {Record<string, number>} */
export const incomeOf = ({ rules, world, state, realmId }) => once(state, `income/${realmId}`, () => realmIncome(rules, world, state)[realmId] ?? {});

/** Upkeep per hour by source (engine/upkeep.js); undefined for a realm that pays none. For reading only. */
export const upkeepOf = ({ rules, world, state, realmId }) => once(state, `upkeep/${realmId}`, () => realmUpkeep(rules, world, state)[realmId]);

/** The grain harvest per hour some hours from now, on today's land (never after the match's end). */
export const harvestIn = ({ rules, world, state, realmId }, hours) => once(state, `harvest/${realmId}/${hours}`, () => {
  const time = Math.min(state.time + hours * MS_PER_HOUR, matchEnd(rules, world) - 1);
  return realmIncome(rules, world, { ...state, time })[realmId]?.grain ?? 0;
});
