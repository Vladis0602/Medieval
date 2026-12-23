// What bot realms do about their lords (M8, D-131): the first piece of bot behaviour, so that there
// are commanders to capture and captives can be ransomed. The rest of the bots is M11.
// A behaviour of bots/index.js.

import { captivesFrom, captivesHeldBy, defaultRansom } from "../engine/captives.js";
import { realmCharacters, lordProvince } from "../engine/commanders.js";
import { battleOf } from "../engine/battles.js";

/**
 * @param {{rules: any, state: any, realmId: string}} bot
 * @returns {import("./index.js").Thought[]}
 */
export function lords({ rules, state, realmId }) {
  const { maxRansomMultiple, keepGold } = rules.data.bots.global.lords;
  const out = [];
  for (const c of captivesHeldBy(state, realmId)) {
    if (c.captivity.ransom === null) out.push({ type: "Ransom", payload: { characterId: c.id, gold: defaultRansom(rules, c) }, why: `${c.name} is our captive: ask the usual ransom` });
  }
  let { gold } = state.realms[realmId].resources;
  for (const c of captivesFrom(state, realmId)) {
    const price = c.captivity.ransom;
    if (price === null || price > defaultRansom(rules, c) * maxRansomMultiple || gold - price < keepGold) continue;
    gold -= price;
    out.push({ type: "Ransom", payload: { characterId: c.id, gold: price }, why: `Buy ${c.name} back: the price is fair and enough gold is left` });
  }
  return [...out, ...commands(state, realmId)];
}

/** The best free commander takes over each standing army in his province that has none. The ruler stays home. */
function commands(state, realmId) {
  const free = realmCharacters(state, realmId)
    .filter((c) => c.role === "commander" && c.status === "free" && !c.armyId && !c.travel)
    .sort((a, b) => b.martial - a.martial);
  const out = [];
  for (const a of Object.values(state.armies)) {
    if (a.owner !== realmId || a.role !== "field" || a.commanderId || a.move || a.road || battleOf(state, a.id)) continue;
    const i = free.findIndex((c) => lordProvince(state, c) === a.location);
    if (i < 0) continue;
    const [c] = free.splice(i, 1);
    out.push({ type: "AssignCommander", payload: { characterId: c.id, armyId: a.id }, why: `An army has no commander: ${c.name} (martial ${c.martial}) is the best lord there` });
  }
  return out;
}
