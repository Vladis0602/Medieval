// Diplomatic relations between realms (M10, GDD §18a, D-138). Peace is the default and is not stored.
//   state.relations["a|b"]  {status: "war", since} or {status: "truce", since, until}. A truce is a
//                           peace that can't be broken before `until`; after that it counts as peace.
//   state.alliances[id]     {id, foundedAt, members: {realmId: {since}}}. A realm is in one at most.
// Everything that asks who is at war or allied goes through this file.

import { appendEvent, nextId } from "./log.js";

/**
 * Key of a realm pair in state.relations: the two ids sorted and joined by "|".
 * @param {string} a
 * @param {string} b
 * @returns {string}
 */
export function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * The alliance a realm belongs to, or null.
 * @param {import("./state.js").GameState} state
 * @param {string} realmId
 * @returns {{id: string, foundedAt: number, members: Record<string, {since: number}>}|null}
 */
export function allianceOf(state, realmId) {
  return Object.values(state.alliances).find((x) => Object.hasOwn(x.members, realmId)) ?? null;
}

/** The other members of a realm's alliance, sorted. */
export function alliesOf(state, realmId) {
  return Object.keys(allianceOf(state, realmId)?.members ?? {}).filter((r) => r !== realmId).sort();
}

/**
 * Current status between two realms.
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 * @returns {"war"|"peace"|"truce"|"alliance"}
 */
export function relationStatus(state, a, b) {
  if (allied(state, a, b)) return "alliance";
  const r = state.relations[pairKey(a, b)];
  return !r || (r.status === "truce" && r.until <= state.time) ? "peace" : r.status;
}

/**
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 */
export function atWar(state, a, b) {
  return state.relations[pairKey(a, b)]?.status === "war";
}

/**
 * Are two realms in the same alliance? A realm is not its own ally.
 * @param {import("./state.js").GameState} state
 * @param {string} a
 * @param {string} b
 */
export function allied(state, a, b) {
  return a !== b && Object.hasOwn(allianceOf(state, a)?.members ?? {}, b);
}

/**
 * Found an alliance. The caller has checked that its members may (size, one alliance each, no war
 * among them).
 * @param {any} draft
 * @param {string[]} realmIds
 * @param {string} cause  "scenario" | "agreed"
 */
export function foundAlliance(draft, realmIds, cause) {
  const members = [...realmIds].sort();
  const id = nextId(draft, "alliance");
  draft.alliances[id] = { id, foundedAt: draft.time, members: Object.fromEntries(members.map((r) => [r, { since: draft.time }])) };
  appendEvent(draft, "AllianceFormed", { allianceId: id, members, cause });
}

/**
 * Take a realm out of its alliance, if it has one. An alliance of one is no alliance: it ends.
 * @param {any} draft
 * @param {string} realmId
 * @param {string} cause  "eliminated" | …
 */
export function leaveAlliance(draft, realmId, cause) {
  const alliance = allianceOf(draft, realmId);
  if (!alliance) return;
  delete alliance.members[realmId];
  const members = Object.keys(alliance.members);
  appendEvent(draft, "AllianceLeft", { allianceId: alliance.id, realm: realmId, members, cause });
  if (members.length > 1) return;
  delete draft.alliances[alliance.id];
  appendEvent(draft, "AllianceEnded", { allianceId: alliance.id, members });
}
