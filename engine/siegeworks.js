// Siege engines built on site (M7, GDD §14, D-124): rams and trebuchets made at the siege instead of
// hauled across the map. Every realm in a siege has its own yard there: occupation.works holds
// {id, realm, armyId, unit, paid, startedAt, finishAt, scheduleId}; a realm's first job is being built
// and the rest wait. Numbers: terrain.json siegeOnSite, units.json, buildings.json unitRequirements.
//
//   Needs a commander or crewCompanies of Men-at-Arms (crewUnit, or a unique in its place) among the realm's armies in the
//   siege, and the engine's Siege Workshop level somewhere in the realm (know-how).
//   Terrain changes the timber cost and the time; a Siege Engineer commander builds faster.
//   When the siege ends, or the realm's last army leaves it, the jobs are refunded as if cancelled.

import { missingBuilding, recruitCost, realmRoster } from "./recruitment.js";
import { MS_PER_HOUR } from "./time.js";

/** The engines a realm of `culture` can build at a siege, buildings aside. */
export function siteEngines(units, culture) {
  return realmRoster(units, culture).filter((id) => units[id].tags.includes("Siege"));
}

/** What one engine costs on this terrain, manpower included. */
export function siteCost(rules, unit, terrain) {
  const cost = recruitCost(rules.units, unit);
  if (cost.timber) cost.timber = Math.round(cost.timber * rules.terrain.siegeOnSite.timberCostMultiplier[terrain]);
  return cost;
}

/**
 * Hours to build one engine on this terrain.
 * @param {boolean} engineer  a commander with the Siege Engineer trait is there
 */
export function siteHours(rules, unit, terrain, engineer = false) {
  const S = rules.terrain.siegeOnSite;
  return rules.units[unit].buildHours * S.buildTimeMultiplier[terrain] * (engineer ? S.siegeEngineerTraitTimeMultiplier : 1);
}

/** The first Siege Workshop level the realm lacks for this engine, over all its provinces, or null. */
export function missingKnowHow(rules, state, realm, unit) {
  let best = null;
  for (const p of Object.values(state.provinces)) {
    if (p.owner !== realm) continue;
    const missing = missingBuilding(rules.buildings, unit, p.buildings);
    if (!missing) return null;
    best = missing;
  }
  return best;
}

/** Who can build: a commander, or enough companies of the crew unit (a weakened company counts), among these armies. */
export function siteCrew(rules, state, armies) {
  const { crewUnit, crewCompanies } = rules.terrain.siegeOnSite;
  let crew = 0;
  let commander = false;
  let engineer = false;
  for (const a of armies) {
    const c = a.commanderId ? state.characters[a.commanderId] : null;
    if (c) commander = true;
    if (c?.traits?.includes("siege_engineer")) engineer = true;
    for (const [u, n] of Object.entries(a.units)) {
      if (u === crewUnit || rules.units[u].replaces === crewUnit) crew += Math.ceil(n - 1e-9);
    }
  }
  return { ok: commander || crew >= crewCompanies, engineer };
}

/** A realm's jobs at a siege, the one being built first. */
export function worksOf(prov, realm) {
  return (prov.occupation?.works ?? []).filter((j) => j.realm === realm);
}

/** What cancelling a job gives back: all of it while it waits, else a share (as in recruitment). */
export function worksRefund(rules, job) {
  const share = job.startedAt === null ? 1 : rules.buildings.recruitment.cancelRefund;
  return Object.fromEntries(Object.entries(job.paid).map(([r, v]) => [r, v * share]));
}

/** Take a job off the list and pay its refund. */
export function dropJob(draft, ctx, prov, job) {
  prov.occupation.works = prov.occupation.works.filter((j) => j.id !== job.id);
  if (job.scheduleId) ctx.cancel(job.scheduleId);
  const refund = worksRefund(ctx.rules, job);
  const res = draft.realms[job.realm].resources;
  for (const [r, v] of Object.entries(refund)) res[r] = (res[r] ?? 0) + v;
  return refund;
}

/** The siege is over for these realms (all by default): their unfinished engines are refunded. */
export function closeYards(draft, ctx, prov, over = () => true) {
  const byRealm = {};
  for (const job of prov.occupation?.works ?? []) if (over(job.realm)) (byRealm[job.realm] ??= []).push(job);
  for (const [realm, jobs] of Object.entries(byRealm)) {
    const refund = {};
    for (const job of jobs) for (const [r, v] of Object.entries(dropJob(draft, ctx, prov, job))) refund[r] = (refund[r] ?? 0) + v;
    ctx.emit("EnginesAbandoned", { realm, provinceId: prov.id, units: jobs.map((j) => j.unit), refund });
  }
}

/** Milliseconds one engine takes, for the scheduler. */
export const siteMs = (rules, unit, terrain, engineer) => Math.round(siteHours(rules, unit, terrain, engineer) * MS_PER_HOUR);
