// What bot realms do about their lords (M8, D-131): the first piece of bot behaviour, so that there
// are commanders to capture and captives can be ransomed. The rest of the bots is M11.
// Pure: reads the state, returns orders like a player's; the host sends them.

import { captivesFrom, captivesHeldBy, defaultRansom } from "../engine/captives.js";
import { realmCharacters, lordProvince } from "../engine/commanders.js";
import { battleOf } from "../engine/battles.js";

/**
 * @param {import("../engine/rules.js").Rules} rules
 * @param {any} state  what the realm may see (visibleState)
 * @param {string} realmId
 * @returns {{type: string, payload: any}[]}
 */
export function lordOrders(rules, state, realmId) {
  const { maxRansomMultiple, keepGold } = rules.data.bots.global.lords;
  const out = [];
  for (const c of captivesHeldBy(state, realmId)) {
    if (c.captivity.ransom === null) out.push({ type: "Ransom", payload: { characterId: c.id, gold: defaultRansom(rules, c) } });
  }
  let { gold } = state.realms[realmId].resources;
  for (const c of captivesFrom(state, realmId)) {
    const price = c.captivity.ransom;
    if (price === null || price > defaultRansom(rules, c) * maxRansomMultiple || gold - price < keepGold) continue;
    gold -= price;
    out.push({ type: "Ransom", payload: { characterId: c.id, gold: price } });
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
    if (i >= 0) out.push({ type: "AssignCommander", payload: { characterId: free.splice(i, 1)[0].id, armyId: a.id } });
  }
  return out;
}

/**
 * Every bot's orders now, for the host. Bots play under the same fog as players (GDD §18): `see`
 * gives what one player may know of the state.
 * @returns {{playerId: string, type: string, payload: any}[]}
 */
export function botOrders(rules, state, see) {
  return Object.values(state.players).filter((p) => p.kind === "bot" && state.realms[p.realmId].status === "active")
    .flatMap((p) => lordOrders(rules, see(state, p.id), p.realmId).map((o) => ({ playerId: p.id, ...o })));
}
