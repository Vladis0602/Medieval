// What kind of ruler a bot is (M11, GDD §18, D-146): the scenario picks a personality for each realm
// (botPersonality), or it is the usual one of its culture (byCulture, D-159). engine/data/bot_personalities.json says what it means. Weights from 0 to 1.

/**
 * @param {import("../engine/rules.js").Rules} rules
 * @param {import("../engine/world.js").World} world
 * @param {string} realmId
 * @param {any} [player]  the player it rules for: a steward's nature was chosen by him (D-158)
 * @returns {{id: string, weights: Record<string, number>}}  what the personality doesn't set comes from the defaults
 */
export function personalityOf(rules, world, realmId, player = null) {
  const { defaults, personalities, byCulture } = rules.data.bots;
  const id = player?.steward?.personality ?? world.realms[realmId]?.botPersonality ?? byCulture[world.realms[realmId]?.culture] ?? "default";
  return { id, weights: { ...defaults, ...personalities[id] } };
}
