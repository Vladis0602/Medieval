// Upkeep (M4, GDD §7, §9, D-087): every economy tick a realm pays for its buildings, forts and
// professional companies. Numbers come from buildings.json (building and fort upkeep, unpaid fort
// decay) and units.json (economy.upkeep). Raised levies' grain upkeep joins in M6.
//
// Paying: each resource is paid as far as the stock allows; stocks never go below 0. If anything
// is short, the realm is "unpaid" (realm.upkeepUnpaid) until a tick is paid in full. While
// unpaid, its forts lose fortifications.unpaidDecayPctPerHour of their full HP per hour, and its
// military buildings stop recruiting (checked by Recruit from M5).

import { MS_PER_HOUR } from "./time.js";
import { fortHp } from "./combat.js";
import { MINOR_PREFIX } from "./world.js";

/** Add `mult` × every entry of `src` into `into`. */
function addInto(into, src, mult = 1) {
  for (const [r, v] of Object.entries(src ?? {})) into[r] = (into[r] ?? 0) + v * mult;
}

/**
 * Upkeep per hour of one building at a level: base upkeep × (1 + g + … + g^(level−1)), with
 * g = growth.upkeepGrowth (1.0 today: the same upkeep per level).
 * @param {any} buildingsData  buildings.json
 * @param {string} bid
 * @param {number} level
 * @returns {Record<string, number>}
 */
export function buildingUpkeep(buildingsData, bid, level) {
  const g = buildingsData.growth.upkeepGrowth;
  let levels = 0;
  for (let k = 0; k < level; k++) levels += g ** k;
  /** @type {Record<string, number>} */
  const out = {};
  addInto(out, buildingsData.buildings[bid]?.upkeep, levels);
  return out;
}

/**
 * Upkeep per hour of a fort level (0 = no fort).
 * @param {any} buildingsData
 * @param {number} level
 * @returns {Record<string, number>}
 */
export function fortUpkeep(buildingsData, level) {
  const def = buildingsData.fortifications.levels.find((f) => f.level === level);
  return { ...(def?.upkeep ?? {}) };
}

/**
 * Upkeep per hour of an army's professional companies: value × professionalPctOfValuePerHour,
 * split goldShare / grainShare. Levies cost nothing until they are raised levies (M6).
 * @param {import("./rules.js").Rules} rules
 * @param {{units: Record<string, number>}} army
 * @returns {Record<string, number>}
 */
export function armyUpkeep(rules, army) {
  const up = rules.data.units.economy.upkeep;
  let value = 0;
  for (const [uid, count] of Object.entries(army.units)) {
    const u = rules.units[uid];
    if (u && u.kind === "pro") value += u.value * count;
  }
  const perHour = value * up.professionalPctOfValuePerHour;
  return perHour > 0 ? { gold: perHour * up.goldShare, grain: perHour * up.grainShare } : {};
}

/**
 * Upkeep per hour of every realm (minors pay none), split by source.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, {buildings: Record<string, number>, forts: Record<string, number>, armies: Record<string, number>, total: Record<string, number>}>}
 */
export function realmUpkeep(rules, world, state) {
  /** @type {ReturnType<typeof realmUpkeep>} */
  const out = {};
  for (const realmId of world.realmIds) {
    if (!world.realms[realmId].minor) out[realmId] = { buildings: {}, forts: {}, armies: {}, total: {} };
  }
  for (const pid of world.provinceIds) {
    const p = state.provinces[pid];
    const r = out[p.owner];
    if (!r) continue; // minors
    for (const [bid, lvl] of Object.entries(p.buildings)) addInto(r.buildings, buildingUpkeep(rules.buildings, bid, lvl));
    addInto(r.forts, fortUpkeep(rules.buildings, p.fortLevel));
  }
  for (const army of Object.values(state.armies)) {
    if (out[army.owner]) addInto(out[army.owner].armies, armyUpkeep(rules, army));
  }
  for (const r of Object.values(out)) for (const part of [r.buildings, r.forts, r.armies]) addInto(r.total, part);
  return out;
}

/**
 * Economy-tick system: every realm pays one tick of upkeep; unpaid realms' forts decay.
 * @param {import("./state.js").GameState} draft
 * @param {{rules: import("./rules.js").Rules, world: import("./world.js").World|null, emit: Function}} ctx
 */
export function upkeepTick(draft, { rules, world, emit }) {
  if (!world) return;
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  const upkeep = realmUpkeep(rules, world, draft);
  for (const realmId of Object.keys(upkeep).sort()) {
    const realm = draft.realms[realmId];
    if (realm.status !== undefined && realm.status !== "active") continue;
    /** @type {Record<string, number>} */
    const short = {};
    for (const [res, perHour] of Object.entries(upkeep[realmId].total)) {
      const due = perHour * tickHours;
      const have = realm.resources[res] ?? 0;
      const paid = Math.min(have, due);
      realm.resources[res] = have - paid;
      if (paid < due) short[res] = due - paid;
    }
    const unpaid = Object.keys(short).length > 0;
    if (unpaid !== realm.upkeepUnpaid) {
      realm.upkeepUnpaid = unpaid;
      emit(unpaid ? "UpkeepUnpaid" : "UpkeepPaid", unpaid ? { realm: realmId, short } : { realm: realmId });
    }
  }
  decayUnpaidForts(draft, rules, world, tickHours);
}

/** Forts of unpaid realms lose a share of their full HP per hour, down to 0. */
function decayUnpaidForts(draft, rules, world, tickHours) {
  const pct = rules.buildings.fortifications.unpaidDecayPctPerHour / 100;
  for (const pid of world.provinceIds) {
    const p = draft.provinces[pid];
    if (p.owner.startsWith(MINOR_PREFIX) || !draft.realms[p.owner]?.upkeepUnpaid || p.fortLevel <= 0) continue;
    const full = fortHp(rules, p.fortLevel, world.provinces[pid].terrain);
    p.fortHp = Math.max(0, p.fortHp - full * pct * tickHours);
  }
}
