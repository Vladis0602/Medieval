// Raiding the countryside (M5, GDD §7, D-099): the Pillage stance.
//
//   Pillage puts a field army in raiding mode until StopPillage (engine/orders/raids.js). A
//   raiding army doesn't blockade or occupy (engine/capture.js occupierOf skips it), marches
//   raiding.raiderSlowedPct slower (engine/movement.js armyLinkHours), and raids every hostile
//   province where it stands still: in the city, or holding a road on that province's side. A
//   field army of the owner, or of an ally at war with the raiders, standing in the province stops the raid.
//   Several raiding realms at once: the one with the most companies there raids.
//
//   Each economy tick of a raid:
//     - the province gets a "raid" production penalty (provinceProductionPenaltyPct) lasting
//       penaltyLastsHoursAfter after the last raided tick;
//     - the raiders take lootPctOfProductionPerHour of what the province would produce without
//       the raid penalty: the share the owner loses;
//     - every moraleStepHours of raiding, morale changes by moraleChangePerStep; while the raid
//       penalty lasts, morale doesn't drift up (engine/morale.js);
//     - every buildingLevelLostEveryHours, one level of a random building of buildingCategories
//       is destroyed (seeded, weighted by levels; buildings with queued work are spared).
//   The province remembers the raid (province.raid) while it goes on; a pause ends it.

import { seafarer } from "./ashore.js";
import { noteRuin } from "./buildings.js";
import { MS_PER_HOUR } from "./time.js";
import { againstOwner, battleOf } from "./battles.js";
import { RESOURCES, provinceProductionNow, penaltyActive } from "./economy.js";
import { armiesByProvince } from "./supply.js";
import { companiesOf } from "./units.js";

export const RAID_PENALTY = "raid";

/**
 * Who raids a province now.
 * @param {any} state
 * @param {string} pid
 * @param {any[]} [among]  the armies of the province, if known already
 * @returns {{realm: string, armies: string[]}|null}
 */
export function raiderOf(state, pid, among = Object.values(state.armies)) {
  const owner = state.provinces[pid].owner;
  const here = among.filter((a) => a.location === pid && a.role === "field" && !a.move && !battleOf(state, a.id));
  if (!here.some((a) => a.raiding)) return null;
  const byRealm = {};
  for (const a of againstOwner(state, owner, here)) if (a.raiding) (byRealm[a.owner] ??= []).push(a);
  const realms = Object.keys(byRealm);
  if (!realms.length) return null;
  const total = (r) => byRealm[r].reduce((s, a) => s + companiesOf(a.units), 0);
  const realm = realms.sort((x, y) => total(y) - total(x) || (x < y ? -1 : 1))[0];
  return { realm, armies: byRealm[realm].map((a) => a.id) };
}

/** Seafarers find more to take on a coast (D-203). */
export const raidLootFactor = (rules, world, realm, pid) => (world.seas?.ofProvince[pid] ? seafarer(rules, world, realm)?.lootFactor ?? 1 : 1);

/** Is a province still under a raid penalty (raided in the last penaltyLastsHoursAfter)? */
export function recentlyRaided(prov, time) {
  return penaltyActive(prov, RAID_PENALTY, time);
}

/**
 * Where a raid stands, for the panel. Null if the province isn't being raided.
 * @returns {null|{realm: string, since: number, hours: number, loot: Record<string, number>, nextMoraleAt: number, nextBuildingAt: number}}
 */
export function raidStatus(rules, state, pid) {
  const r = state.provinces[pid].raid;
  if (!r) return null;
  const R = rules.buildings.raiding;
  const H = MS_PER_HOUR;
  return {
    realm: r.realm,
    since: r.since,
    hours: (state.time - r.since) / H,
    loot: { ...r.loot },
    nextMoraleAt: r.since + (r.moraleSteps + 1) * R.moraleStepHours * H,
    nextBuildingAt: r.since + (r.strikes + 1) * R.buildingLevelLostEveryHours * H,
  };
}

/**
 * Economy-tick system: raids start, go on and end.
 * @param {any} draft
 * @param {any} ctx
 */
export function raidTick(draft, ctx) {
  const { world } = ctx;
  if (!world) return;
  const at = armiesByProvince(draft); // a raid moves no army
  for (const pid of world.provinceIds) {
    const p = draft.provinces[pid];
    const r = raiderOf(draft, pid, at.get(pid) ?? []);
    if (p.raid && (!r || r.realm !== p.raid.realm)) endRaid(draft, ctx, p);
    if (!r) continue;
    if (!p.raid) startRaid(draft, ctx, p, r);
    raidOnce(draft, ctx, p);
  }
}

function startRaid(draft, ctx, p, r) {
  // The raid covers this tick's period, so `since` is the start of the tick.
  p.raid = { realm: r.realm, since: draft.time - ctx.rules.time.economyTickMs, loot: {}, moraleSteps: 0, strikes: 0 };
  ctx.emit("RaidStarted", { provinceId: p.id, realm: r.realm, owner: p.owner, armyIds: r.armies });
}

function endRaid(draft, ctx, p) {
  const r = p.raid;
  p.raid = null;
  ctx.emit("RaidEnded", { provinceId: p.id, realm: r.realm, owner: p.owner, hours: (draft.time - r.since) / MS_PER_HOUR - ctx.rules.time.economyTickMs / MS_PER_HOUR, loot: r.loot });
}

function raidOnce(draft, ctx, p) {
  const { rules, world } = ctx;
  const R = rules.buildings.raiding;
  const H = MS_PER_HOUR;
  const raid = p.raid;
  const tickHours = rules.time.economyTickMs / H;
  // Loot: what the province would produce now without the raid penalty, times the raiders' share.
  const prod = provinceProductionNow(rules, world, draft, p.id, { except: RAID_PENALTY });
  const stock = draft.realms[raid.realm]?.resources;
  const share = R.lootPctOfProductionPerHour * raidLootFactor(rules, world, raid.realm, p.id);
  for (const res of RESOURCES) {
    const v = prod[res] * share * tickHours;
    if (!(v > 0)) continue;
    raid.loot[res] = (raid.loot[res] ?? 0) + v;
    if (stock) stock[res] = (stock[res] ?? 0) + v;
  }
  // The penalty lasts while the raid goes on and penaltyLastsHoursAfter after it.
  const until = draft.time + R.penaltyLastsHoursAfter * H;
  const pen = p.penalties.find((x) => x.source === RAID_PENALTY);
  if (pen) Object.assign(pen, { pct: R.provinceProductionPenaltyPct, until });
  else p.penalties.push({ source: RAID_PENALTY, pct: R.provinceProductionPenaltyPct, until });
  const elapsed = draft.time - raid.since;
  while (elapsed >= (raid.moraleSteps + 1) * R.moraleStepHours * H) {
    raid.moraleSteps += 1;
    const m = rules.data.economy.morale;
    p.morale = Math.min(m.max, Math.max(m.min, p.morale + R.moraleChangePerStep));
    ctx.emit("RaidMoraleLost", { provinceId: p.id, realm: raid.realm, owner: p.owner, morale: p.morale });
  }
  while (elapsed >= (raid.strikes + 1) * R.buildingLevelLostEveryHours * H) {
    raid.strikes += 1;
    strike(rules, p, ctx);
  }
}

/** Destroy one level of a random raidable building (weighted by levels). */
function strike(rules, p, ctx) {
  const R = rules.buildings.raiding;
  const cats = new Set(R.buildingCategories);
  const busy = new Set(p.construction.map((j) => j.building));
  const pool = Object.keys(p.buildings).sort()
    .filter((b) => p.buildings[b] > 0 && cats.has(rules.buildings.buildings[b]?.category) && !busy.has(b));
  const total = pool.reduce((s, b) => s + p.buildings[b], 0);
  let building = null;
  if (total > 0) {
    let k = ctx.rng(`raid/${p.id}/${p.raid.strikes}`).int(0, total - 1);
    building = pool.find((b) => (k -= p.buildings[b]) < 0);
    noteRuin(p, building, p.buildings[building]);
    p.buildings[building] -= 1;
    if (p.buildings[building] === 0) delete p.buildings[building];
  }
  ctx.emit("RaidBuildingLost", { provinceId: p.id, realm: p.raid.realm, owner: p.owner, building, level: building ? p.buildings[building] ?? 0 : null });
}
