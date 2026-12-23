// Trust (M10, GDD §18a, D-140): how far realms take one another at their word. Every realm has one
// public score, state.realms[id].trust, from 0 to 100; independent lands have none (null). What it
// does moves it, by diplomacy.json trust.changes. An old friendship or grudge (the scenario's
// affinities) makes two realms see each other's score higher or lower: trustToward.

import { pairKey } from "./diplomacy.js";

const clamp = (T, x) => Math.min(T.max, Math.max(T.min, x));

/**
 * A realm did something others remember.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} realmId
 * @param {string} reason   a key of diplomacy.json trust.changes, or any name with its own `change`
 * @param {number} [change]
 */
export function changeTrust(draft, ctx, realmId, reason, change = ctx.rules.data.diplomacy.trust.changes[reason]) {
  if (typeof change !== "number") throw new Error(`changeTrust: no value for "${reason}"`);
  const realm = draft.realms[realmId];
  if (typeof realm?.trust !== "number") return;
  const trust = clamp(ctx.rules.data.diplomacy.trust, realm.trust + change);
  if (trust === realm.trust) return;
  ctx.emit("TrustChanged", { realm: realmId, reason, change: trust - realm.trust, trust });
  realm.trust = trust;
}

/** The scenario's affinity between two realms, −3 to +3 (0 if it names none). */
export const affinity = (world, a, b) => world.affinities[pairKey(a, b)] ?? 0;

/**
 * How far `by` trusts `realmId`: its public score, moved by the affinity between them. Null for an independent land.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  or a player's view: scores are public
 * @param {string} realmId
 * @param {string} by
 */
export function trustToward(rules, world, state, realmId, by) {
  const trust = state.realms[realmId]?.trust;
  const T = rules.data.diplomacy.trust;
  return typeof trust === "number" ? clamp(T, trust + T.perAffinity * affinity(world, realmId, by)) : null;
}
