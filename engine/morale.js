// Province morale (GDD §6, D-085). The target comes from the realm's base morale, culture, distance
// from the capital, buildings, raised levies, a just ruler, what became of captives, taxes, the size of the realm, its wars, its armies on watch and a conquest that still hurts (a scenario's moraleOverrides set a lasting base for a province
// while that realm owns it, in place of base, culture and distance); each economy tick moves morale toward it. Every number comes from
// engine/data (economy.json morale, buildings.json moraleAdd / moraleLossSlowerPct). Mirrors
// tools/maplib.py (morale_target); a test compares the two.

import { taxMorale } from "./taxes.js";
import { greatWorkEffect } from "./greatWorks.js";
import { MS_PER_HOUR } from "./time.js";
import { penaltyActive } from "./economy.js";
import { RAID_PENALTY } from "./raids.js";
import { traitEffects } from "./characters.js";
import { companyPlaces } from "./armySize.js";
import { fortAt } from "./borderForts.js";
import { warsOf } from "./diplomacy.js";
import { isMinor } from "./world.js";
import { deedEffect } from "./deeds.js";
import { isLevied, leviedProvinces } from "./raised.js";

/** Stirred up by an agent (D-307): among the penalties of a province, without a cut in production. */
export const UNREST = "unrest";

const EARTH_RADIUS_KM = 6371;

/**
 * Great-circle distance between two points in km (maplib.km).
 * @param {{lat: number, lon: number}} a
 * @param {{lat: number, lon: number}} b
 */
export function greatCircleKm(a, b) {
  const rad = Math.PI / 180;
  const [la1, lo1, la2, lo2] = [a.lat * rad, a.lon * rad, b.lat * rad, b.lon * rad];
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * Morale lost to distance from the capital (≤ 0): none up to freeKm, then in proportion.
 * @param {any} cfg  economy.json morale
 * @param {number} km
 */
export function distancePenalty(cfg, km) {
  const d = cfg.distance;
  const over = km - d.freeKm;
  return over > 0 ? Math.max(d.maxPenalty, (over / d.stepKm) * d.penaltyPerStep) : 0;
}

/** Sum of an effect × level over a province's buildings. */
function buildingSum(buildingsData, buildings, effect) {
  let sum = 0;
  for (const [id, level] of Object.entries(buildings ?? {})) sum += (buildingsData.buildings[id]?.effects?.[effect] ?? 0) * level;
  return sum;
}

/**
 * @typedef {object} MoraleTarget
 * @property {number} target  within min..max
 * @property {{base: number, culture: number, distance: number, buildings: number, levies: number, ruler: number, deeds: number, taxes: number, size: number, wars: number, army: number, conquest: number}} parts  what makes it up (before the clamp)
 * @property {boolean} loyal  the scenario sets this province's base for its owner (moraleOverrides):
 *   that value stands in for base, culture and distance
 */

/** How many provinces a major realm rules with ease on this map (D-178): never fewer than the largest one starts with (D-242). */
export function easyProvinces(rules, world) {
  return Math.max(world.largestStart, Math.floor((rules.data.economy.morale.size.fairShares * world.provinceIds.length) / world.majors));
}

/** What a realm of this many provinces loses in morale for being too large to rule (≤ 0). */
export function sizePenalty(rules, world, provinces) {
  const { penaltyPerProvince, maxPenalty } = rules.data.economy.morale.size;
  const over = provinces - easyProvinces(rules, world);
  return over > 0 ? Math.max(maxPenalty, over * penaltyPerProvince) : 0;
}

/** What a realm's wars do to morale in all its land (≤ 0): every war with a realm that still stands (D-289). */
export function warMorale(rules, state, realmId) {
  const { perWar, maxPenalty } = rules.data.economy.morale.war;
  return Math.max(maxPenalty, perWar * warsOf(state, realmId).length) || 0;
}

/** The province a field army keeps order in: where it stands in the city, or in one of the forts on its roads; else null. */
function watches(state, a) {
  if (a.role !== "field" || a.move) return null;
  return a.road ? fortAt(state, a.road)?.provinceId ?? null : a.location;
}

/** The companies of an army that keep order in a province: all but the levies raised there, who are its own people. */
const watchers = (a, pid) => Math.max(0, companyPlaces(a) - companyPlaces({ units: a.homes?.[pid] ?? {} }));

/** Companies of the owner's armies that keep order, by province (D-289). */
export function companiesOnWatch(state) {
  const out = {};
  for (const a of Object.values(state.armies)) {
    const pid = watches(state, a);
    if (pid !== null && state.provinces[pid]?.owner === a.owner) out[pid] = (out[pid] ?? 0) + watchers(a, pid);
  }
  return out;
}

/** What is left of the penalty of a conquest (≤ 0): it fades evenly (D-289). */
export function conquestMorale(p, time) {
  const c = p.conquest;
  return c && time < c.until ? (c.moraleAdd * (c.until - time)) / (c.until - c.since) : 0;
}

/** What the taker of a province finds there: null for land that was its own at the start of the match. */
export function conquestOf(rules, world, pid, from, to) {
  if (world.scenario.provinces[pid].owner === to) return null;
  return rules.data.economy.morale.conquest[isMinor(from) ? "independent" : "realm"];
}

/** How many provinces each realm owns. */
function provinceCounts(state) {
  const out = {};
  for (const p of Object.values(state.provinces)) out[p.owner] = (out[p.owner] ?? 0) + 1;
  return out;
}

/**
 * Morale target of a province for its current owner.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state
 * @param {string} pid
 * @param {Record<string, number>} [counts]  provinces of each realm, if known already
 * @param {boolean} [levied]  has it levies raised, if known already
 * @param {Record<string, number>} [watch]  companies on watch in each province, if known already
 * @param {number} [war]  what its owner's wars do, if known already
 * @returns {MoraleTarget}
 */
export function moraleTarget(rules, world, state, pid, counts = provinceCounts(state), levied = isLevied(state, pid), watch = companiesOnWatch(state), war = warMorale(rules, state, state.provinces[pid].owner)) {
  const cfg = rules.data.economy.morale;
  const p = state.provinces[pid];
  const prov = world.provinces[pid];
  const realm = world.realms[p.owner];
  const capital = state.realms[p.owner]?.capital;
  const loyal = Object.hasOwn(realm.moraleOverrides, pid);
  const parts = loyal
    ? { base: realm.moraleOverrides[pid], culture: 0, distance: 0, buildings: 0 }
    : {
      base: realm.baseMorale,
      culture: realm.culture && prov.culture !== realm.culture ? cfg.cultureMismatch : 0,
      distance: capital ? distancePenalty(cfg, greatCircleKm(prov, world.provinces[capital])) : 0,
      buildings: 0,
    };
  parts.buildings = buildingSum(rules.buildings, p.buildings, "moraleAdd");
  parts.levies = levied ? rules.data.economy.levies.whileRaised.morale : 0;
  parts.ruler = rulerMorale(rules, state, p.owner);
  parts.deeds = deedEffect(state, p.owner, "moraleAdd");
  parts.taxes = taxMorale(rules, state, p.owner);
  parts.size = realm.minor ? 0 : sizePenalty(rules, world, counts[p.owner]);
  parts.wars = realm.minor ? 0 : war;
  parts.army = realm.minor ? 0 : Math.min(cfg.army.max, cfg.army.perCompany * (watch[pid] ?? 0));
  parts.conquest = conquestMorale(p, state.time);
  parts.works = greatWorkEffect(rules, world, state, p.owner, "moraleAdd");
  const raw = parts.base + parts.culture + parts.distance + parts.buildings + parts.levies + parts.ruler + parts.deeds + parts.taxes + parts.size + parts.wars + parts.army + parts.conquest + parts.works;
  return { target: Math.min(cfg.max, Math.max(cfg.min, raw)), parts, loyal };
}

/** What a realm's ruler does to morale in every province (Just), while he is free. */
function rulerMorale(rules, state, realmId) {
  const ruler = state.characters[state.realms[realmId]?.rulerId];
  return ruler?.status === "free" ? traitEffects(rules, ruler.traits).realmMoraleAdd ?? 0 : 0;
}

/**
 * Morale after `hoursPassed` of drift toward `target`: up at driftPerHour.up, down at
 * driftPerHour.down slowed by the Church (moraleLossSlowerPct × level); never past the target.
 * @param {import("./rules.js").Rules} rules
 * @param {number} morale
 * @param {number} target
 * @param {Record<string, number>} buildings
 * @param {number} hoursPassed
 */
export function driftMorale(rules, morale, target, buildings, hoursPassed) {
  const drift = rules.data.economy.morale.driftPerHour;
  if (morale < target) return Math.min(target, morale + drift.up * hoursPassed);
  const slower = Math.min(1, buildingSum(rules.buildings, buildings, "moraleLossSlowerPct"));
  return Math.max(target, morale - drift.down * (1 - slower) * hoursPassed);
}

/**
 * Economy tick system: every province's morale moves one tick toward its target.
 * Bare states (no world) are left alone.
 * @param {any} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null}} ctx
 */
export function moraleTick(draft, { rules, world }) {
  if (!world) return;
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  const counts = provinceCounts(draft);
  const levied = leviedProvinces(draft);
  const watch = companiesOnWatch(draft);
  const war = {};
  for (const pid of world.provinceIds) {
    const p = draft.provinces[pid];
    const { target } = moraleTarget(rules, world, draft, pid, counts, levied.has(pid), watch, (war[p.owner] ??= warMorale(rules, draft, p.owner)));
    // A raided province doesn't recover while the raid penalty lasts (D-099), nor one that was stirred up (D-307).
    if (target > p.morale && (penaltyActive(p, RAID_PENALTY, draft.time) || penaltyActive(p, UNREST, draft.time))) continue;
    if (p.morale !== target) p.morale = driftMorale(rules, p.morale, target, p.buildings, tickHours);
  }
}
