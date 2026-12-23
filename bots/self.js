// What a bot knows about its own realm (M11, GDD §18, D-152): what its land lacks and has plenty of,
// which soldiers fight well on it, its climate, and the passes and straits into it. Worked out anew
// from the land held now, so it follows the borders without anything being remembered.

import { landProfile, realmProfile } from "../engine/profile.js";

/** @returns {(NonNullable<ReturnType<typeof realmProfile>> & NonNullable<ReturnType<typeof landProfile>>)|null}  null without land */
export function selfProfile(rules, world, state, realmId) {
  const wealth = realmProfile(rules, world, state, realmId);
  return wealth && { ...wealth, ...landProfile(rules, world, state, realmId) };
}
