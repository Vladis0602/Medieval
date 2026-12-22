// Captives (M8, GDD §11, D-131): what becomes of a commander whose army is beaten or destroyed, who
// holds whom, and what a realm's deeds (a captive released or executed) do for a while. The orders
// Ransom, Release and Execute are in engine/orders/captives.js. Numbers: traits.json captivity.

import { traitEffects } from "./characters.js";
import { realmCharacters } from "./commanders.js";
import { seed } from "./rng.js";
import { MS_PER_DAY } from "./time.js";

/**
 * A commander's chances in a defeat, with his traits. Together at most 1; the rest is escaping.
 * @param {import("./rules.js").Rules} rules
 * @param {string[]} traits
 * @param {"destroyed"|"beaten"} how  his army is gone, or falls back beaten
 * @returns {{captured: number, killed: number}}
 */
export function fateChances(rules, traits, how) {
  const base = rules.data.traits.captivity[how];
  const fx = traitEffects(rules, traits);
  const both = 1 + (fx.killedOrCapturedPct ?? 0);
  const captured = Math.max(0, base.captured * (both + (fx.capturedPct ?? 0)));
  const killed = Math.max(0, base.killed * both);
  const over = Math.max(1, captured + killed);
  return { captured: captured / over, killed: killed / over };
}

/** The default price of a captive: gold per point of martial (GDD §11). */
export const defaultRansom = (rules, c) => rules.data.traits.captivity.ransomGoldPerMartial * c.martial;

/** The captives a realm holds, by creation. */
export function captivesHeldBy(state, realmId) {
  return Object.values(state.characters).filter((c) => c.status === "captured" && c.captivity?.realm === realmId);
}

/** A realm's own people who are held by others. */
export function captivesFrom(state, realmId) {
  return realmCharacters(state, realmId).filter((c) => c.status === "captured");
}

/**
 * The commander of a beaten or destroyed army is captured, killed or gets away (at random, from the
 * battle's id). With his army gone, he gets away to the capital; otherwise he stays with it. Without
 * an enemy (hunger, winter) he always gets away.
 * Until a dead ruler has an heir (the next M8 task), a ruler who would be killed is captured.
 * @param {any} draft
 * @param {any} ctx
 * @param {any} army   still in the state
 * @param {"destroyed"|"beaten"} how
 * @param {{id: string, realm: string}|null} foe  the battle and who won it
 */
export function commanderFate(draft, ctx, army, how, foe) {
  const c = army.commanderId ? draft.characters[army.commanderId] : null;
  if (!c) return;
  const roll = foe ? seed(draft.gameSeed, `${foe.id}/fate_${c.id}`).next() : 1;
  const odds = fateChances(ctx.rules, c.traits, how);
  const captured = roll < odds.captured + (c.role === "ruler" ? odds.killed : 0);
  const killed = !captured && roll < odds.captured + odds.killed;
  if (!captured && !killed && how === "beaten") return; // he rides away with his men
  army.commanderId = null;
  Object.assign(c, { armyId: null, location: army.location });
  const facts = { realm: c.realmId, characterId: c.id, name: c.name, role: c.role, provinceId: army.location, by: foe?.realm ?? null };
  if (captured) {
    // Nobody rules an independent province's side, so it asks the default price at once.
    const ransom = ctx.world.realms[foe.realm]?.minor ? defaultRansom(ctx.rules, c) : null;
    Object.assign(c, { status: "captured", captivity: { realm: foe.realm, since: draft.time, ransom } });
    ctx.emit("CommanderCaptured", { ...facts, ransom });
  } else if (killed) {
    c.status = "dead";
    ctx.emit("CommanderKilled", facts);
  } else {
    goHome(draft, c);
    ctx.emit("CommanderEscaped", { ...facts, to: c.location });
  }
}

/** Free, at his realm's capital; where he is if there is none. */
export function goHome(draft, c) {
  Object.assign(c, { status: "free", captivity: null, armyId: null, travel: null, location: draft.realms[c.realmId].capital ?? c.location });
}

/** A realm without land can't hold anyone: its captives go home. */
export function freeCaptives(draft, ctx, realmId) {
  for (const c of captivesHeldBy(draft, realmId)) {
    goHome(draft, c);
    ctx.emit("CommanderFreed", { realm: c.realmId, characterId: c.id, name: c.name, provinceId: c.location, by: realmId });
  }
}

/**
 * Something a realm did, or that was done to it, with effects for some days: moraleAdd on the morale
 * target of all its provinces, damagePct in its battles. The same deed again starts its days anew.
 * @param {any} draft
 * @param {import("./rules.js").Rules} rules
 * @param {string} realmId
 * @param {"released"|"executed"|"vengeance"} deed  a key of traits.json captivity
 */
export function addDeed(draft, rules, realmId, deed) {
  const realm = draft.realms[realmId];
  const { days, ...effects } = rules.data.traits.captivity[deed];
  realm.deeds = [...realm.deeds.filter((d) => d.deed !== deed && d.until > draft.time), { deed, until: draft.time + days * MS_PER_DAY, ...effects }];
}

/** The sum of an effect (moraleAdd, damagePct) of a realm's deeds now. */
export function deedEffect(state, realmId, effect) {
  return (state.realms[realmId]?.deeds ?? []).reduce((sum, d) => sum + (d.until > state.time ? d[effect] ?? 0 : 0), 0);
}
