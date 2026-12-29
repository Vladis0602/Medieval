// Revolts. In conquered land (GDD §6, D-289): while the penalty of the conquest lasts, a province with very low
// morale is looked at once per day since it was taken; companies of the owner in the city lower the chance, and
// enough of them end it. Numbers: economy.json morale.revolt. In a succession crisis (M8, GDD §11, D-132): in a succession crisis, provinces with low morale may break away and
// become independent. They are looked at once per game day of the crisis. The capital never revolts,
// nor a province where a field army of its realm stands, nor one under siege or with a battle.
// Numbers: traits.json succession.revolt.

import { companyPlaces } from "./armySize.js";
import { battleIn } from "./battles.js";
import { changeHands } from "./capture.js";
import { crisisOf } from "./deeds.js";
import { fullGarrison, garrisonOf, newGarrison } from "./garrisons.js";
import { seed } from "./rng.js";
import { MS_PER_DAY } from "./time.js";
import { REBELS } from "./world.js";

/** A field army of the realm stands in the city. */
const guarded = (state, pid, realmId) => Object.values(state.armies).some((a) => a.owner === realmId && a.role === "field" && a.location === pid && !a.move && !a.road);

/** Could this province revolt, by its morale and what goes on there? */
function restless(state, pid, below) {
  const p = state.provinces[pid];
  const realm = state.realms[p.owner];
  return p.morale < below && realm?.capital && realm.capital !== pid && !p.occupation && !battleIn(state, pid);
}

const inCrisis = (rules, state, pid) => restless(state, pid, rules.data.traits.succession.revolt.belowMorale) && !guarded(state, pid, state.provinces[pid].owner);

/** The owner's companies standing in the city. */
const guards = (state, pid) => Object.values(state.armies).filter((a) => a.owner === state.provinces[pid].owner && a.role === "field" && a.location === pid && !a.move && !a.road).reduce((s, a) => s + companyPlaces(a), 0);

/** The chance that conquered land breaks away at its next check, by who is there now. */
function conquestChance(rules, state, pid) {
  const R = rules.data.economy.morale.revolt;
  const c = state.provinces[pid].conquest;
  if (!c || c.until <= state.time || !restless(state, pid, R.belowMorale)) return 0;
  return R.chancePerDay * Math.max(0, 1 - guards(state, pid) / R.guardCompanies);
}

/**
 * The danger of a revolt in a province now, or null.
 * @returns {{chance: number, nextAt: number, cause: "crisis"|"conquest", missing: number}|null}  the chance at the next check, when that is,
 *   and how many more companies in the city would rule it out
 */
export function revoltRisk(rules, state, pid) {
  const crisis = crisisOf(state, state.provinces[pid].owner);
  if (!crisis || !inCrisis(rules, state, pid)) {
    const chance = conquestChance(rules, state, pid);
    if (!chance) return null;
    const { since } = state.provinces[pid].conquest;
    return { chance, nextAt: since + (Math.floor((state.time - since) / MS_PER_DAY) + 1) * MS_PER_DAY, cause: "conquest", missing: rules.data.economy.morale.revolt.guardCompanies - guards(state, pid) };
  }
  const left = Math.ceil((crisis.until - state.time) / MS_PER_DAY) - 1; // checks after the next one
  return { chance: rules.data.traits.succession.revolt.chancePerDay, nextAt: crisis.until - left * MS_PER_DAY, cause: "crisis", missing: 1 };
}

/** Scheduled once per day of a crisis. A newer crisis has its own checks. */
function revoltCheck(draft, item, ctx) {
  const { realm, until } = item.payload;
  if (!draft.realms[realm].deeds.some((d) => d.deed === "succession" && d.until === until)) return;
  for (const pid of ctx.world.provinceIds) {
    if (draft.provinces[pid].owner !== realm || !inCrisis(ctx.rules, draft, pid)) continue;
    if (seed(draft.gameSeed, `${pid}/revolt_${draft.time}`).next() < ctx.rules.data.traits.succession.revolt.chancePerDay) revolt(draft, ctx, pid);
  }
}

/** Economy-tick system: conquered provinces that are restless, once per day since each was taken (D-289). */
export function unrestTick(draft, ctx) {
  if (!ctx.world) return;
  for (const pid of ctx.world.provinceIds) {
    const c = draft.provinces[pid].conquest;
    if (!c) continue;
    if (c.until <= draft.time) { draft.provinces[pid].conquest = null; continue; }
    if (draft.time === c.since || (draft.time - c.since) % MS_PER_DAY !== 0) continue;
    const chance = conquestChance(ctx.rules, draft, pid);
    if (chance && seed(draft.gameSeed, `${pid}/unrest_${draft.time}`).next() < chance) revolt(draft, ctx, pid);
  }
}

/** The province becomes independent, and its garrison goes over; without one, its people take up arms. */
function revolt(draft, ctx, pid) {
  const p = draft.provinces[pid];
  const from = p.owner;
  const garrison = garrisonOf(draft, pid, from) ?? newGarrison(draft, ctx, pid);
  draft.realms[REBELS] ??= { id: REBELS, status: "active", capital: null, rulerId: null, resources: {}, deeds: [], leftAlliance: null, trust: null };
  const lost = changeHands(draft, ctx, p, REBELS);
  p.captureChoice = null;
  garrison.owner = REBELS;
  garrison.units = fullGarrison(ctx.rules, ctx.world, draft, pid);
  if (!Object.keys(garrison.units).length) delete draft.armies[garrison.id];
  for (const c of Object.values(draft.characters)) {
    if (c.realmId === from && c.status === "free" && !c.armyId && !c.travel && c.location === pid) c.location = draft.realms[from].capital;
  }
  ctx.emit("ProvinceRevolted", { provinceId: pid, realm: from, to: REBELS, ...lost });
}

export const REVOLT_SCHEDULED = { RevoltCheck: revoltCheck };
