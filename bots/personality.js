// What kind of ruler a bot is (M11, GDD §18, D-146): the scenario picks a personality for each realm
// (botPersonality), engine/data/bot_personalities.json says what it means. Weights from 0 to 1.

/**
 * @param {import("../engine/rules.js").Rules} rules
 * @param {import("../engine/world.js").World} world
 * @param {string} realmId
 * @returns {{id: string, weights: Record<string, number>}}  what the personality doesn't set comes from the defaults
 */
export function personalityOf(rules, world, realmId) {
  const { defaults, personalities } = rules.data.bots;
  const id = world.realms[realmId]?.botPersonality ?? "default";
  return { id, weights: { ...defaults, ...personalities[id] } };
}
