// What happened to a realm and counts for some days (M8, GDD §11, D-131, D-132): a captive released
// or executed, an execution to avenge, a succession crisis, a broken oath (D-140). Kept in realms[id].deeds. Numbers:
// traits.json captivity and succession.crisis, diplomacy.json oathBreaking.

import { MS_PER_DAY } from "./time.js";

/**
 * Something a realm did, or that was done to it, with effects for some days: moraleAdd on the morale
 * target of all its provinces, damagePct in its battles. The same deed again starts its days anew.
 * @param {any} draft
 * @param {import("./rules.js").Rules} rules
 * @param {string} realmId
 * @param {"released"|"executed"|"vengeance"|"succession"|"oathBroken"} deed  succession: a ruler's death (engine/succession.js); oathBroken: D-140
 */
export function addDeed(draft, rules, realmId, deed) {
  const realm = draft.realms[realmId];
  const { captivity, succession } = rules.data.traits;
  const { days, ...effects } = { succession: succession.crisis, oathBroken: rules.data.diplomacy.oathBreaking }[deed] ?? captivity[deed];
  realm.deeds = [...realm.deeds.filter((d) => d.deed !== deed && d.until > draft.time), { deed, until: draft.time + days * MS_PER_DAY, ...effects }];
}

/** The sum of an effect (moraleAdd, damagePct) of a realm's deeds now. */
export function deedEffect(state, realmId, effect) {
  return (state.realms[realmId]?.deeds ?? []).reduce((sum, d) => sum + (d.until > state.time ? d[effect] ?? 0 : 0), 0);
}

/** A realm's succession crisis now: {until, moraleAdd}, or null. */
export function crisisOf(state, realmId) {
  return (state.realms[realmId]?.deeds ?? []).find((d) => d.deed === "succession" && d.until > state.time) ?? null;
}
