// Damaged companies recover (M12.8, D-179). army.lost = {unit: companies}: the strength a field army has
// lost and can still win back, so units + lost is its full size. It stands in its own or an ally's land,
// never in an enemy's or an independent one, and wins back a share of its full size every hour. The
// numbers are in economy.json `recovery`.
//   Professionals recover for free, but slowly.
//   Levies are replaced from the pools they came from, so that nobody serves twice: a company won back
//   leaves its province's pool. Levies without a home come from the pool of the province where they
//   stand, or from the capital's while they are abroad.
// A kind of company of which nothing is left doesn't come back. Garrisons recover by engine/garrisons.js.

import { greatWorkEffect } from "./greatWorks.js";
import { allied } from "./diplomacy.js";
import { battleOf } from "./battles.js";
import { addHome } from "./levies.js";
import { enemyArmyIn } from "./orders/construction.js";
import { seasonAt } from "./seasons.js";
import { armiesByProvince, armyLosses, armyProvince } from "./supply.js";
import { MS_PER_DAY } from "./time.js";
import { settle } from "./veterans.js";

const EPS = 1e-9;

/** An army lost `n` companies' worth of a unit. */
export function noteLost(army, unit, n) {
  if (army.role === "field" && n > 0) (army.lost ??= {})[unit] = (army.lost[unit] ?? 0) + n;
}

/** `n` of the `had` companies of a unit leave an army: their share of what is lost goes with them, to `into` if given; known: how much that is, if it isn't an equal share (engine/veterans.js). */
export function shareLost(from, unit, n, had, into = null, known = null) {
  const lost = from.lost?.[unit] ?? 0;
  if (!(lost > 0)) return;
  const part = known ?? (n >= had - 1e-6 ? lost : (lost * n) / had);
  if (into) noteLost(into, unit, part);
  if (lost - part > EPS) from.lost[unit] = lost - part;
  else delete from.lost[unit];
}

/** Everything `from` has lost counts for `into`. */
export function mergeLost(into, from) {
  for (const [u, n] of Object.entries(from.lost ?? {})) noteLost(into, u, n);
}

/** Why an army can't recover where it is: "battle", "marching", "land", "unpaid", "enemy" or "hungry"; "" if it can. */
function hindrance(rules, world, state, army, pid, among) {
  if (battleOf(state, army.id)) return "battle";
  if (army.move) return "marching";
  const { owner } = state.provinces[pid];
  if (owner !== army.owner && !allied(state, owner, army.owner)) return "land";
  if (state.realms[army.owner]?.upkeepUnpaid) return "unpaid";
  if (enemyArmyIn(state, pid, army.owner, among)) return "enemy";
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  return armyLosses(rules, world, state, army, pid, season, undefined, among).over > EPS ? "hungry" : "";
}

/** Where levies of this unit are replaced from: [province, share]. */
function sources(state, army, unit, pid) {
  const out = [];
  let homeless = army.units[unit];
  for (const home of Object.keys(army.homes ?? {}).sort()) {
    const n = army.homes[home][unit] ?? 0;
    if (!(n > 0)) continue;
    out.push({ pid: home, share: n / army.units[unit], home: true });
    homeless -= n;
  }
  const from = state.provinces[pid].owner === army.owner ? pid : state.realms[army.owner]?.capital;
  if (homeless > 1e-6 && from) out.push({ pid: from, share: homeless / army.units[unit], home: false });
  return out;
}

/**
 * How an army's damaged companies recover now, or null if it isn't damaged (or its losses aren't known).
 * @param {Map<string, any[]>} [at]  armiesByProvince, if known already
 * @returns {{full: number, missing: number, blocked: string, share: number, perDay: Record<string, number>, days: number}|null}
 *   full, missing: companies; blocked: see hindrance; share: 1 at home, less at an ally's;
 *   perDay: companies a day per unit; days: until full strength, if the pools have men enough
 */
export function armyRecovery(rules, world, state, army, at) {
  const lost = Object.entries(army.lost ?? {}).filter(([u, n]) => n > EPS && army.units?.[u] > 0);
  if (army.role !== "field" || !lost.length) return null;
  const R = rules.data.economy.recovery;
  const pid = armyProvince(army, state.time);
  const share = state.provinces[pid].owner === army.owner ? 1 : R.alliedMultiplier;
  const faster = 1 + greatWorkEffect(rules, world, state, army.owner, "recoveryPct"); // a Great Hospital (D-310)
  const perDay = {};
  let days = 0;
  for (const [u, n] of lost) {
    perDay[u] = (army.units[u] + n) * (R.pctPerDay[rules.units[u].kind] / 100) * share * faster;
    days = Math.max(days, n / perDay[u]);
  }
  const sum = (o) => Object.values(o).reduce((s, n) => s + n, 0);
  const missing = lost.reduce((s, [, n]) => s + n, 0);
  return { full: sum(army.units) + missing, missing, blocked: hindrance(rules, world, state, army, pid, at?.get(pid)), share, perDay, days };
}

/** The kinds of company of an army that win strength back now: levies only while a province of theirs has men left. @returns {string[]} */
export function unitsRecovering(rules, world, state, army) {
  const r = armyRecovery(rules, world, state, army);
  if (!r || r.blocked) return [];
  const pid = armyProvince(army, state.time);
  return Object.keys(r.perDay).filter((u) => rules.units[u].kind !== "levy" || sources(state, army, u, pid).some((s) => canCallUp(state, army, s.pid)));
}

/** Can a province send its levies to an army of its realm? */
function canCallUp(state, army, pid) {
  const p = state.provinces[pid];
  return p.owner === army.owner && !enemyArmyIn(state, pid, p.owner) && p.levyPool > 0;
}

/** Economy-tick system, after the losses to hunger and weather. */
export function recoveryTick(draft, { rules, world }) {
  if (!world) return;
  const part = rules.time.economyTickMs / MS_PER_DAY;
  const at = armiesByProvince(draft); // nobody moves here
  for (const army of Object.values(draft.armies)) {
    settle(army);
    const r = armyRecovery(rules, world, draft, army, at);
    if (!r || r.blocked) continue;
    const pid = armyProvince(army, draft.time);
    for (const [u, perDay] of Object.entries(r.perDay)) {
      const want = Math.min(army.lost[u], perDay * part);
      const got = rules.units[u].kind === "levy" ? callUp(draft, army, u, want, pid) : want;
      army.units[u] += got;
      army.lost[u] -= got;
      if (army.lost[u] <= EPS) delete army.lost[u];
    }
  }
}

/** Levies come from their pools, as far as those have men and no enemy stands in the way. Returns how many came. */
function callUp(draft, army, unit, want, pid) {
  let got = 0;
  for (const s of sources(draft, army, unit, pid)) {
    const p = draft.provinces[s.pid];
    const n = canCallUp(draft, army, s.pid) ? Math.min(want * s.share, p.levyPool) : 0;
    if (!(n > 0)) continue;
    p.levyPool -= n;
    if (s.home) addHome(army, s.pid, unit, n);
    got += n;
  }
  return got;
}
