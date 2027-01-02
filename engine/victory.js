// Victory points (M4, GDD §20, D-088). Every province is worth victory.points.province, a realm's
// scenario capital adds .capital and a scenario stronghold adds .stronghold. The values are fixed
// by the scenario (world.provinces[id].vp), so the map's total never changes: building forts adds
// none, and a captured capital or stronghold keeps its VP for whoever holds it.
//
// Who wins (M10, GDD §20, D-144; numbers in the scenario's `victory`), checked every economy tick:
//   1. an alliance with alliance.earlyWinShare of all VP, each member holding alliance.memberMinShare;
//   2. a realm that holds earlyWinShare alone;
//   3. when the years of the match are over (state.years, chosen at the start, D-308), the alliance or realm with the most VP.
// In 1 and 3 an alliance counts once it is alliance.minAgeDays old, and only its members who have
// been in it that long: nobody joins the leader at the last minute. Then state.result is set, and
// the match stands still: nothing more happens and no order is accepted (engine/engine.js).

import { MS_PER_DAY } from "./time.js";

/**
 * Victory points held by every owner (realms and minors), from the current owners.
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, number>} owner id → VP (owners with none are listed with 0)
 */
export function realmVp(world, state) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const id of world.realmIds) out[id] = 0;
  for (const pid of world.provinceIds) {
    const owner = state.provinces[pid].owner;
    out[owner] = (out[owner] ?? 0) + world.provinces[pid].vp;
  }
  return out;
}

/**
 * Share of the map's fixed VP total held by every owner (0–1).
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, number>}
 */
export function vpShares(world, state) {
  const vp = realmVp(world, state);
  return Object.fromEntries(Object.entries(vp).map(([id, n]) => [id, n / world.vpTotal]));
}

/**
 * @typedef {object} Side  who competes at the year's end: an alliance or one realm
 * @property {string|null} allianceId  null: a realm on its own
 * @property {string[]} realms   sorted by VP
 * @property {number} vp
 * @property {number} share      0–1
 * @property {number} provinces
 */

const byStrength = (a, b) => b.vp - a.vp || b.provinces - a.provinces;

/**
 * Every major realm by VP, then by provinces.
 * @returns {{realmId: string, vp: number, share: number, provinces: number, fallen: boolean}[]}
 */
export function realmRanking(world, state) {
  const vp = realmVp(world, state);
  const count = {};
  for (const pid of world.provinceIds) count[state.provinces[pid].owner] = (count[state.provinces[pid].owner] ?? 0) + 1;
  return world.realmIds.filter((id) => !world.realms[id].minor)
    .map((id) => ({ realmId: id, vp: vp[id], share: vp[id] / world.vpTotal, provinces: count[id] ?? 0, fallen: state.realms[id].status !== "active" }))
    .sort((a, b) => byStrength(a, b) || (a.realmId < b.realmId ? -1 : 1));
}

/** Members of an alliance who have been in it long enough to win with it. */
function veterans(world, state, alliance) {
  const since = state.time - world.scenario.victory.alliance.minAgeDays * MS_PER_DAY;
  return alliance.foundedAt > since ? [] : Object.keys(alliance.members).filter((r) => alliance.members[r].since <= since);
}

/**
 * The alliances and realms competing for the most VP, the strongest first. A realm new to its
 * alliance competes alone.
 * @returns {Side[]}
 */
export function sideRanking(world, state) {
  const realms = realmRanking(world, state).filter((r) => !r.fallen);
  const sides = [];
  const placed = new Set();
  for (const x of Object.values(state.alliances)) {
    const old = veterans(world, state, x);
    if (old.length < 2) continue;
    old.forEach((r) => placed.add(r));
    sides.push({ allianceId: x.id, members: realms.filter((r) => old.includes(r.realmId)) });
  }
  for (const r of realms) if (!placed.has(r.realmId)) sides.push({ allianceId: null, members: [r] });
  const sum = (members, k) => members.reduce((n, m) => n + m[k], 0);
  return sides.map(({ allianceId, members }) => ({ allianceId, realms: members.map((m) => m.realmId), vp: sum(members, "vp"), share: sum(members, "vp") / world.vpTotal, provinces: sum(members, "provinces") }))
    .sort((a, b) => byStrength(a, b) || (a.realms[0] < b.realms[0] ? -1 : 1));
}

/** VP needed for a share of the total. */
export const vpNeeded = (world, share) => Math.ceil(share * world.vpTotal - 1e-9);

/** Game ms at which the match ends at the latest. @param {import("./rules.js").Rules} rules @param {{years: number}} state */
export const matchEnd = (rules, state) => state.years * rules.terrain.seasons.order.length * rules.terrain.seasons.lengthDays * MS_PER_DAY;

/** @returns {{reason: "alliance"|"solo"|"yearEnd", allianceId: string|null, winners: string[]}|null} */
function findWinner(rules, world, state) {
  const V = world.scenario.victory;
  const sides = sideRanking(world, state);
  const vp = realmVp(world, state);
  const min = vpNeeded(world, V.alliance.memberMinShare);
  const together = sides.find((x) => x.allianceId && x.vp >= vpNeeded(world, V.alliance.earlyWinShare) && x.realms.every((r) => vp[r] >= min));
  if (together) return { reason: "alliance", allianceId: together.allianceId, winners: together.realms };
  const [first] = realmRanking(world, state);
  if (first && first.vp >= vpNeeded(world, V.earlyWinShare)) return { reason: "solo", allianceId: null, winners: [first.realmId] };
  if (state.time < matchEnd(rules, state) || !sides.length) return null;
  const equal = sides.filter((x) => byStrength(x, sides[0]) === 0);
  return { reason: "yearEnd", allianceId: equal.length === 1 ? sides[0].allianceId : null, winners: equal.flatMap((x) => x.realms) };
}

/** Economy-tick system, the last one: is the match over? */
export function victoryTick(draft, { rules, world, emit }) {
  if (!world) return;
  const won = findWinner(rules, world, draft);
  if (!won) return;
  draft.result = { ...won, at: draft.time };
  emit("GameEnded", won);
}
