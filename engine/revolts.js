// Revolts (M8, GDD §11, D-132): in a succession crisis, provinces with low morale may break away and
// become independent. They are looked at once per game day of the crisis. The capital never revolts,
// nor a province where a field army of its realm stands, nor one under siege or with a battle.
// Numbers: traits.json succession.revolt.

import { battleIn } from "./battles.js";
import { changeHands } from "./capture.js";
import { crisisOf } from "./deeds.js";
import { fullGarrison, garrisonOf, newGarrison } from "./garrisons.js";
import { seed } from "./rng.js";
import { MS_PER_DAY } from "./time.js";
import { REBELS } from "./world.js";

/** A field army of the realm stands in the city. */
const guarded = (state, pid, realmId) => Object.values(state.armies).some((a) => a.owner === realmId && a.role === "field" && a.location === pid && !a.move && !a.road);

/** Could this province revolt, by its morale and who is there? */
function restless(rules, state, pid) {
  const p = state.provinces[pid];
  const realm = state.realms[p.owner];
  return p.morale < rules.data.traits.succession.revolt.belowMorale && realm?.capital && realm.capital !== pid && !p.occupation && !battleIn(state, pid) && !guarded(state, pid, p.owner);
}

/**
 * The danger of a revolt in a province now, or null.
 * @returns {{chance: number, nextAt: number}|null}  the chance at the next check, and when that is
 */
export function revoltRisk(rules, state, pid) {
  const crisis = crisisOf(state, state.provinces[pid].owner);
  if (!crisis || !restless(rules, state, pid)) return null;
  const left = Math.ceil((crisis.until - state.time) / MS_PER_DAY) - 1; // checks after the next one
  return { chance: rules.data.traits.succession.revolt.chancePerDay, nextAt: crisis.until - left * MS_PER_DAY };
}

/** Scheduled once per day of a crisis. A newer crisis has its own checks. */
function revoltCheck(draft, item, ctx) {
  const { realm, until } = item.payload;
  if (!draft.realms[realm].deeds.some((d) => d.deed === "succession" && d.until === until)) return;
  for (const pid of ctx.world.provinceIds) {
    if (draft.provinces[pid].owner !== realm || !restless(ctx.rules, draft, pid)) continue;
    if (seed(draft.gameSeed, `${pid}/revolt_${draft.time}`).next() < ctx.rules.data.traits.succession.revolt.chancePerDay) revolt(draft, ctx, pid);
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
