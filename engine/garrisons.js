// Free fort garrisons (M5, GDD §7, D-097): every fortified realm province holds a garrison of
// fortifications.garrisonLevies companies of fortifications.garrisonUnit (buildings.json), from
// the start of the game. Finishing a fort level fills it up to the new level's count. Minors'
// garrisons come from the scenario instead. Garrisons can't march; they sally out to fight
// beside their realm's army in the city (engine/battles.js fighters).

import { MINOR_PREFIX } from "./world.js";
import { battleIn } from "./battles.js";
import { MS_PER_HOUR } from "./time.js";

/**
 * The free garrison of a fort level, as unit counts ({} without a fort).
 * @param {import("./rules.js").Rules} rules
 * @param {number} level
 * @returns {Record<string, number>}
 */
export function garrisonUnits(rules, level) {
  const def = rules.fortLevels.find((f) => f.level === level);
  const n = def?.garrisonLevies ?? 0;
  return n > 0 ? { [rules.buildings.fortifications.garrisonUnit]: n } : {};
}

/** The garrison an owner's castle has at full strength: a minor's comes from the scenario. */
export function fullGarrison(rules, world, state, pid) {
  const p = state.provinces[pid];
  if (!p.owner.startsWith(MINOR_PREFIX)) return garrisonUnits(rules, p.fortLevel);
  const lists = world.scenario.minors?.garrisons ?? {};
  const units = {};
  for (const { unit, count } of lists[pid] ?? lists.default ?? []) units[unit] = (units[unit] ?? 0) + count;
  return units;
}

/**
 * How far a province's garrison is from full strength, or null when it is full or gone.
 * @returns {{armyId: string, full: Record<string, number>, missing: number, hours: number}|null}
 *   missing: companies; hours: how long they take to recover outside a siege
 */
export function garrisonRecovery(rules, world, state, pid) {
  const army = garrisonOf(state, pid, state.provinces[pid].owner);
  if (!army) return null;
  const full = fullGarrison(rules, world, state, pid);
  let missing = 0;
  for (const [u, n] of Object.entries(full)) missing += Math.max(0, n - (army.units[u] ?? 0));
  if (missing <= 1e-9) return null;
  return { armyId: army.id, full, missing, hours: missing * rules.buildings.fortifications.garrisonRefillHoursPerCompany };
}

/**
 * What is left of a garrison recovers after a siege or battle (D-122): the companies per tick are
 * shared out by what each unit type is missing. The caller makes sure there is no siege.
 */
export function recoverGarrison(draft, { rules, world }, pid, tickHours) {
  const r = garrisonRecovery(rules, world, draft, pid);
  if (!r || battleIn(draft, pid)) return;
  const share = tickHours / r.hours > 1 - 1e-6 ? 1 : tickHours / r.hours; // the last tick lands on exactly full
  const { units } = draft.armies[r.armyId];
  for (const [u, n] of Object.entries(r.full)) {
    const has = units[u] ?? 0;
    if (n > has) units[u] = share === 1 ? n : has + (n - has) * share;
  }
}

/**
 * A place without the garrison it could have (stormed, starved out or just captured) gets a new one after
 * some quiet hours in a row (D-180): it starts from nothing and grows like any other. The time starts
 * again whenever it isn't quiet.
 */
export function newGarrisonDue(draft, ctx, pid, quiet) {
  const { rules, world } = ctx;
  const p = draft.provinces[pid];
  if (garrisonOf(draft, pid, p.owner) || !Object.keys(fullGarrison(rules, world, draft, pid)).length) p.garrisonDue = null;
  else if (!quiet || p.garrisonDue === null) p.garrisonDue = draft.time + rules.buildings.fortifications.newGarrisonAfterHours * MS_PER_HOUR;
  else if (draft.time >= p.garrisonDue) {
    const army = newGarrison(draft, ctx, pid);
    p.garrisonDue = null;
    ctx.emit("GarrisonReturned", { realm: p.owner, provinceId: pid, armyId: army.id });
  }
}

/** A realm's garrison army in a province, or null. */
export function garrisonOf(state, pid, owner) {
  return Object.values(state.armies).find((a) => a.role === "garrison" && a.location === pid && a.owner === owner) ?? null;
}

/** An empty garrison for the province's owner. */
export function newGarrison(draft, ctx, pid) {
  const id = ctx.nextId("army");
  draft.armies[id] = { id, owner: draft.provinces[pid].owner, location: pid, units: {}, commanderId: null, role: "garrison", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return draft.armies[id];
}

/**
 * Fill a province's garrison up to its fort level's free garrison (after a fort level is
 * finished). Creates the garrison if there is none.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} pid
 */
export function fillGarrison(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const want = garrisonUnits(ctx.rules, prov.fortLevel);
  if (!Object.keys(want).length) return;
  let army = garrisonOf(draft, pid, prov.owner);
  if (!army) {
    army = newGarrison(draft, ctx, pid);
  }
  for (const [u, n] of Object.entries(want)) army.units[u] = Math.max(army.units[u] ?? 0, n);
  ctx.emit("GarrisonFilled", { realm: prov.owner, provinceId: pid, armyId: army.id, units: { ...army.units } });
}
