// Upkeep (M4, GDD §7, §9, D-087): every economy tick a realm pays for its buildings, forts and
// professional companies. Numbers come from buildings.json (building and fort upkeep, unpaid fort
// decay) and units.json (economy.upkeep). Levy companies cost grain only (D-114).
//
// Paying: each resource is paid as far as the stock allows; stocks never go below 0. If anything
// is short, the realm is "unpaid" (realm.upkeepUnpaid) until a tick is paid in full. While
// unpaid, its forts lose fortifications.unpaidDecayPctPerHour of their full HP per hour instead of
// repairing (engine/forts.js), and its military buildings stop recruiting (Recruit, M5).

import { greatWorkEffect } from "./greatWorks.js";
import { allArmies } from "./voyages.js";
import { guardUpkeep } from "./espionage.js";
import { borderFortUpkeep } from "./borderForts.js";
import { packHorsesPerDay } from "./pack.js";
import { MS_PER_DAY, MS_PER_HOUR } from "./time.js";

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
 * Upkeep per hour of an army: professional companies value × professionalPctOfValuePerHour, split
 * goldShare / grainShare; levy companies levyGrainPerHour each; the pack horses it takes along (D-298). A fort's free levy garrison costs nothing.
 * @param {import("./rules.js").Rules} rules
 * @param {{units: Record<string, number>, role?: string, pack?: boolean}} army
 * @returns {Record<string, number>}
 */
export function armyUpkeep(rules, army) {
  const up = rules.data.units.economy.upkeep;
  let value = 0;
  let levies = 0;
  for (const [uid, count] of Object.entries(army.units)) {
    const u = rules.units[uid];
    if (u && u.kind === "pro") value += u.value * count;
    else if (u && army.role !== "garrison") levies += count;
  }
  const perHour = value * up.professionalPctOfValuePerHour;
  /** @type {Record<string, number>} */
  const out = {};
  if (perHour > 0) out.gold = perHour * up.goldShare;
  const grain = perHour * up.grainShare + levies * up.levyGrainPerHour;
  if (grain > 0) out.grain = grain;
  if (army.pack) out.horses = packHorsesPerDay(rules, army.units) / (MS_PER_DAY / MS_PER_HOUR);
  return out;
}

/** Upkeep per hour of a fleet's ships (ships.json fleet, D-189). */
export function fleetUpkeep(rules, fleet) {
  const { upkeepPctOfValuePerHour, upkeepGoldShare } = rules.sea.fleet;
  const perHour = Object.entries(fleet.ships).reduce((s, [id, n]) => s + rules.sea.units[id].value * n, 0) * upkeepPctOfValuePerHour;
  return { gold: perHour * upkeepGoldShare, grain: perHour * (1 - upkeepGoldShare) };
}

/**
 * Upkeep per hour of every realm (minors pay none), split by source. In a player's view only his
 * own realm is there (D-136).
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {import("./state.js").GameState} state
 * @returns {Record<string, {buildings: Record<string, number>, forts: Record<string, number>, armies: Record<string, number>, fleets: Record<string, number>, agents: Record<string, number>, total: Record<string, number>}>}
 */
export function realmUpkeep(rules, world, state) {
  /** @type {ReturnType<typeof realmUpkeep>} */
  const out = {};
  for (const realmId of world.realmIds) {
    if (!world.realms[realmId].minor && (!state.viewer || realmId === state.viewer)) out[realmId] = { buildings: {}, forts: {}, armies: {}, fleets: {}, agents: {}, total: {} };
  }
  /** What a realm's Great Work leaves of an upkeep (D-310). */
  const share = (realmId, effect) => 1 + greatWorkEffect(rules, world, state, realmId, effect);
  for (const pid of world.provinceIds) {
    const p = state.provinces[pid];
    const r = out[p.owner];
    if (!r) continue; // minors
    for (const [bid, lvl] of Object.entries(p.buildings)) addInto(r.buildings, buildingUpkeep(rules.buildings, bid, lvl));
    const forts = share(p.owner, "fortUpkeepPct");
    addInto(r.forts, fortUpkeep(rules.buildings, p.fortLevel), forts);
    addInto(r.forts, borderFortUpkeep(rules.buildings, p), forts);
  }
  for (const army of allArmies(state)) {
    if (out[army.owner]) addInto(out[army.owner].armies, armyUpkeep(rules, army));
  }
  for (const [id, r] of Object.entries(out)) if (r.armies.gold) r.armies.gold *= share(id, "armyGoldPct");
  for (const f of Object.values(state.fleets ?? {})) if (out[f.owner]) addInto(out[f.owner].fleets, fleetUpkeep(rules, f));
  for (const [id, r] of Object.entries(out)) {
    const guards = guardUpkeep(rules, state, id); // counter-spies (D-306)
    if (guards) r.agents.gold = guards;
  }
  for (const r of Object.values(out)) for (const part of [r.buildings, r.forts, r.armies, r.fleets, r.agents]) addInto(r.total, part);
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
}

