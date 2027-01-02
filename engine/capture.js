// Province capture (M5, GDD §7, §14, D-098): blockade, capture and what a capture does.
//
//   A realm's field army that stands alone in a hostile province's city (no battle there, no
//   army of the owner's side) occupies it. Each economy tick:
//     - with a garrison in the province, the occupation is a blockade (the Blockade stance of
//       GDD §14; stances: engine/siege.js): the garrison eats one day of food per game day; once
//       the food is gone it loses fortifications.starvingLossPctPerHour of its strength per hour
//       (of what it had when the food ran out) and surrenders when none is left. The walls don't
//       repair and the food doesn't refill meanwhile (engine/forts.js);
//     - with no garrison (no fort, or it surrendered), the occupier takes the province once it
//       has held the city for capture.holdHours.
//   Several hostile realms at once: allies occupy together (engine/siege.js, D-123), the realm that
//   began it leads and gets the province. Realms that aren't allies don't: the side with the most
//   companies there occupies. A battle in the city pauses the occupation; when no occupier is left it ends.
//
//   Capture: the province changes hands with its buildings and fort; the old owner's
//   construction and recruitment queues are lost with no refund; the new owner has no garrison
//   until it finishes a fort level. It produces capture.capturedOutputPct of its output for
//   capturedOutputHours, and the conqueror may Pillage or Raze it within choiceHours (order
//   CaptureChoice, engine/orders/capture.js); Occupy is the default.
//   A realm that loses its capital moves it to its province with the most VP (ties: nearest to the
//   old one, then id), and back when it retakes its scenario capital. A realm with no province
//   left is eliminated.

import { MS_PER_DAY, MS_PER_HOUR } from "./time.js";
import { isMinor } from "./world.js";
import { againstOwner, battleOf, battleIn } from "./battles.js";
import { garrisonOf } from "./garrisons.js";
import { UNREST, conquestOf, greatCircleKm } from "./morale.js";
import { retimeLandings } from "./orders/voyages.js";
import { foodMaxDays } from "./forts.js";
import { fortHp } from "./combat.js";
import { wallHp } from "./forts.js";
import { greatWorkEffect } from "./greatWorks.js";
import { dropGreatWork } from "./orders/greatWorks.js";
import { levelCost, noteRuin } from "./buildings.js";
import { closeYards } from "./siegeworks.js";
import { allied, leaveAlliance } from "./diplomacy.js";
import { besiegers, realmsOf, engineDamagePerHour, batter, blockadeSpeed } from "./siege.js";
import { sideOf } from "./battles.js";
import { armyEffects } from "./characters.js";
import { freeCaptives } from "./captives.js";
import { forgetHome } from "./levies.js";
import { armiesByProvince } from "./supply.js";
import { companiesOf } from "./units.js";

const DONE = 1 - 1e-9;

/**
 * Who occupies a province's city now: the leading realm, and its and its allies' armies.
 * @param {any} state
 * @param {string} pid
 * @param {any[]} [among]  the armies of the province, if known already
 * @returns {{realm: string, armies: string[]}|"contested"|null}  "contested": a battle is fought there
 */
export function occupierOf(state, pid, among = Object.values(state.armies)) {
  if (battleIn(state, pid)) return "contested";
  const owner = state.provinces[pid].owner;
  const here = among.filter((a) => a.location === pid && a.role === "field" && !a.move && !a.road && !battleOf(state, a.id));
  if (!here.some((a) => a.owner !== owner)) return null;
  const enemies = againstOwner(state, owner, here);
  const byRealm = {};
  // Raiding armies don't blockade or occupy (D-099).
  for (const a of enemies) if (!a.raiding) (byRealm[a.owner] ??= []).push(a);
  if (!Object.keys(byRealm).length) return null;
  const total = (list) => list.reduce((s, a) => s + companiesOf(a.units), 0);
  const lead = state.provinces[pid].occupation?.realm;
  const [best] = Object.keys(byRealm).map((realm) => ({ realm, force: besiegers(state, pid, realm), own: total(byRealm[realm]) }))
    .map((x) => ({ ...x, all: x.force.length === byRealm[x.realm].length ? x.own : total(x.force) }))
    // The strongest side; within it the realm that leads already, then the biggest contingent.
    .sort((x, y) => (sameSide(state, x.realm, y.realm) ? 0 : y.all - x.all)
      || Number(y.realm === lead) - Number(x.realm === lead) || y.own - x.own || (x.realm < y.realm ? -1 : 1));
  return { realm: best.realm, armies: best.force.map((a) => a.id) };
}

const sameSide = (state, a, b) => a === b || allied(state, a, b);

/** The scenario capital of a realm (null for minors). */
export function homeCapital(world, realmId) {
  return world.provinceIds.find((pid) => {
    const st = world.scenario.provinces[pid];
    return st.owner === realmId && st.capital === true;
  }) ?? null;
}

/**
 * Where a realm's capital moves when it loses `lost`: its province with the most VP, then the
 * nearest to the lost capital, then the lowest id. Null if it owns none.
 */
export function nextCapital(world, state, realmId, lost) {
  const from = world.provinces[lost];
  let best = null;
  for (const pid of world.provinceIds) {
    if (state.provinces[pid].owner !== realmId) continue;
    const c = { pid, vp: world.provinces[pid].vp, km: greatCircleKm(from, world.provinces[pid]) };
    if (!best || c.vp > best.vp || (c.vp === best.vp && (c.km < best.km || (c.km === best.km && pid < best.pid)))) best = c;
  }
  return best?.pid ?? null;
}

/**
 * Where an occupation stands, with estimates for the panel (foodLasts: days until the food is gone). Null if nobody occupies the province.
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state
 * @param {string} pid
 * @returns {null|{realm: string, realms: string[], phase: "blockade"|"starving"|"holding", food: number, foodLasts: number, starvedPct: number, captureAt: number}}
 */
export function occupationStatus(rules, world, state, pid) {
  const p = state.provinces[pid];
  const o = p.occupation;
  if (!o || o.holdSince === undefined) return null; // or seen only from a distance (engine/vision.js)
  const H = MS_PER_HOUR;
  const hold = rules.buildings.capture.holdHours * H;
  const rate = rules.buildings.fortifications.starvingLossPctPerHour / 100;
  const force = besiegers(state, pid, o.realm);
  const realms = [...new Set([o.realm, ...realmsOf(force)])];
  const speed = blockadeSpeed(rules, world, state, force, pid);
  if (o.holdSince !== null) return { realm: o.realm, realms, phase: "holding", food: p.food, foodLasts: p.food, starvedPct: 0, captureAt: o.holdSince + hold };
  const lost = o.starving?.lost ?? 0;
  const starveAt = state.time + (p.food / speed) * 24 * H;
  return {
    realm: o.realm,
    realms,
    phase: o.starving ? "starving" : "blockade",
    food: p.food,
    foodLasts: p.food / speed,
    starvedPct: lost * 100,
    captureAt: starveAt + ((1 - lost) / (rate * speed)) * H + hold,
  };
}

/**
 * Economy-tick system: running penalties and capture choices expire; occupations, blockades and
 * captures move on.
 * @param {any} draft
 * @param {any} ctx
 */
export function captureTick(draft, ctx) {
  const { world } = ctx;
  if (!world) return;
  let at = armiesByProvince(draft);
  for (const pid of world.provinceIds) {
    const p = draft.provinces[pid];
    if (p.penalties.length) p.penalties = p.penalties.filter((x) => x.until > draft.time);
    if (p.captureChoice && p.captureChoice.until <= draft.time) p.captureChoice = null;
    const occ = occupierOf(draft, pid, at.get(pid) ?? []);
    if (occ === "contested") continue;
    if (!occ) {
      if (p.occupation) endOccupation(draft, ctx, p, "lifted");
      continue;
    }
    if (p.occupation && allied(draft, p.occupation.realm, occ.realm)) { // the leader left: its ally goes on
      ctx.emit("SiegeLeaderChanged", { provinceId: pid, from: p.occupation.realm, realm: occ.realm, owner: p.owner });
      p.occupation.realm = occ.realm;
    }
    if (!p.occupation || p.occupation.realm !== occ.realm) {
      if (p.occupation) endOccupation(draft, ctx, p, "lifted");
      startOccupation(draft, ctx, p, occ);
      continue;
    }
    advanceOccupation(draft, ctx, p, occ);
    at = armiesByProvince(draft); // a capture sends armies away
  }
}

function startOccupation(draft, ctx, p, occ) {
  const garrison = garrisonOf(draft, p.id, p.owner);
  p.occupation = { realm: occ.realm, since: draft.time, holdSince: garrison ? null : draft.time, starving: null, stance: "blockade", works: [], salliedAt: null };
  if (garrison) ctx.emit("SiegeStarted", { provinceId: p.id, realm: occ.realm, owner: p.owner, armyIds: occ.armies, food: p.food / blockadeSpeed(ctx.rules, ctx.world, draft, occ.armies.map((id) => draft.armies[id]), p.id) });
  else ctx.emit("OccupationStarted", { provinceId: p.id, realm: occ.realm, owner: p.owner, armyIds: occ.armies });
}

function endOccupation(draft, ctx, p, reason) {
  const o = p.occupation;
  closeYards(draft, ctx, p);
  p.occupation = null;
  ctx.emit("OccupationEnded", { provinceId: p.id, realm: o.realm, owner: p.owner, reason, blockade: o.holdSince === null });
}

function advanceOccupation(draft, ctx, p, occ) {
  const o = p.occupation;
  const tickHours = ctx.rules.time.economyTickMs / MS_PER_HOUR;
  const garrison = garrisonOf(draft, p.id, p.owner);
  const there = new Set(occ.armies.map((id) => draft.armies[id].owner));
  closeYards(draft, ctx, p, (r) => !garrison || !there.has(r)); // no siege left, or the realm has gone
  if (garrison) {
    const eaten = tickHours * blockadeSpeed(ctx.rules, ctx.world, draft, occ.armies.map((id) => draft.armies[id]), p.id);
    o.holdSince = null;
    if (o.stance === "bombard") bombard(draft, ctx, p, occ, tickHours);
    if (p.food > 0) {
      p.food -= eaten / 24;
      if (p.food <= 1e-9) p.food = 0; // rounding: n ticks of 1/n day empty a stock of 1 day
      if (p.food === 0) ctx.emit("GarrisonStarving", { provinceId: p.id, realm: p.owner, armyId: garrison.id, besieger: o.realm });
      return;
    }
    starve(draft, ctx, p, garrison, eaten);
    return;
  }
  if (o.holdSince === null) o.holdSince = draft.time;
  if (draft.time - o.holdSince >= ctx.rules.buildings.capture.holdHours * MS_PER_HOUR) capture(draft, ctx, p, occ);
}

/** The besieger's engines wear the walls down (M7, D-121). */
function bombard(draft, ctx, p, occ, tickHours) {
  if (p.fortHp <= 0) return;
  const side = sideOf(ctx.rules, draft, occ.armies, p.id);
  p.fortHp = batter(p.fortHp, engineDamagePerHour(ctx.rules, side.units, p.fortLevel, ctx.world.provinces[p.id].terrain, side.effects), tickHours);
  if (p.fortHp === 0) ctx.emit("WallsBreached", { provinceId: p.id, realm: occ.realm, owner: p.owner });
}

function starve(draft, ctx, p, garrison, tickHours) {
  const o = p.occupation;
  o.starving ??= { lost: 0 };
  const before = 1 - o.starving.lost;
  o.starving.lost += (ctx.rules.buildings.fortifications.starvingLossPctPerHour / 100) * tickHours;
  if (o.starving.lost >= DONE) {
    delete draft.armies[garrison.id];
    ctx.emit("GarrisonSurrendered", { provinceId: p.id, realm: p.owner, armyId: garrison.id, besieger: o.realm });
    o.starving = null;
    o.holdSince = draft.time;
    return;
  }
  // A share of what is left, so that losses in an assault stay lost.
  for (const u of Object.keys(garrison.units)) garrison.units[u] *= (1 - o.starving.lost) / before;
}

/** For events: the allies who took part, only if there were any. */
function alliesIn(draft, occ) {
  const allies = realmsOf(occ.armies.map((id) => draft.armies[id])).filter((r) => r !== occ.realm);
  return allies.length ? { allies } : {};
}

/** A province gets a new owner: work and training under way there are lost, and its levies. */
export function changeHands(draft, ctx, p, to) {
  for (const j of [...p.construction, ...p.recruitment, ...p.slipway, ...p.muster]) if (j.scheduleId) ctx.cancel(j.scheduleId);
  const lost = { lostConstruction: p.construction.length, lostRecruitment: p.recruitment.length + p.slipway.length };
  dropGreatWork(draft, ctx, p.owner, p.id);
  p.construction = [];
  p.recruitment = [];
  p.slipway = [];
  p.muster = [];
  p.garrisonDue = null;
  p.conquest = null;
  p.penalties = p.penalties.filter((x) => x.source !== UNREST); // stirred up against the old master
  p.levyPool = 0; // its people don't serve the new owner at once: the pool regrows (D-114)
  forgetHome(draft, p.id);
  retimeLandings(draft, ctx, p.id, () => { p.owner = to; });
  return lost;
}

/** The occupier takes the province. */
function capture(draft, ctx, p, occ) {
  const C = ctx.rules.buildings.capture;
  const from = p.owner;
  const lost = changeHands(draft, ctx, p, occ.realm);
  // Conquered people don't work for their new lord as they did for the old one (D-289).
  const shock = conquestOf(ctx.rules, ctx.world, p.id, from, occ.realm);
  if (shock) {
    p.morale = Math.min(p.morale, shock.startsAt);
    p.conquest = { moraleAdd: shock.moraleAdd, since: draft.time, until: draft.time + Math.round(shock.days * (1 + greatWorkEffect(ctx.rules, ctx.world, draft, occ.realm, "conquestDaysPct")) * MS_PER_DAY) };
  }
  // A cruel conqueror is hated at once (D-130); the morale then heals like any other.
  const mine = occ.armies.map((id) => draft.armies[id]).filter((a) => a.owner === occ.realm);
  const hated = Math.min(0, ...mine.map((a) => armyEffects(ctx.rules, draft, a).occupiedMoraleAdd ?? 0));
  p.morale = Math.max(Math.min(p.morale, ctx.rules.data.economy.morale.min), p.morale + hated);
  if (p.fortLevel > 0) { // broken walls are patched up at once to a quarter of their strength (GDD §7)
    const full = wallHp(ctx.rules, ctx.world, draft, p.id);
    p.fortHp = Math.max(p.fortHp, full * (ctx.rules.buildings.fortifications.afterCaptureByBreachHpPct / 100));
  }
  p.occupation = null;
  p.penalties = [...p.penalties.filter((x) => x.source !== "captured"),
    { source: "captured", pct: 1 - C.capturedOutputPct, until: draft.time + C.capturedOutputHours * MS_PER_HOUR }];
  p.captureChoice = { realm: occ.realm, until: draft.time + C.choiceHours * MS_PER_HOUR };
  ctx.emit("ProvinceCaptured", {
    provinceId: p.id, from, to: occ.realm, armyIds: occ.armies, ...alliesIn(draft, occ),
    ...lost, choiceUntil: p.captureChoice.until,
  });
  if (!isMinor(from)) loseProvince(draft, ctx, from, p.id);
  if (!Object.values(draft.provinces).some((x) => x.owner === from)) freeCaptives(draft, ctx, from);
  gainProvince(draft, ctx, occ.realm, p.id);
}

function loseProvince(draft, ctx, realmId, pid) {
  const realm = draft.realms[realmId];
  if (realm.capital !== pid) return;
  const next = nextCapital(ctx.world, draft, realmId, pid);
  realm.capital = next;
  if (next) ctx.emit("CapitalMoved", { realm: realmId, from: pid, to: next, reason: "lost" });
  else {
    realm.status = "eliminated";
    ctx.emit("RealmEliminated", { realm: realmId, lastProvince: pid });
    leaveAlliance(draft, realmId, "eliminated");
  }
}

function gainProvince(draft, ctx, realmId, pid) {
  const realm = draft.realms[realmId];
  if (!realm.capital) {
    realm.capital = pid;
    realm.status = "active";
    ctx.emit("CapitalMoved", { realm: realmId, from: null, to: pid, reason: "regained" });
  } else if (homeCapital(ctx.world, realmId) === pid && realm.capital !== pid) {
    const from = realm.capital;
    realm.capital = pid;
    ctx.emit("CapitalMoved", { realm: realmId, from, to: pid, reason: "retaken" });
  }
}

/**
 * Loot a capture option gives: lootPct of the cost of every non-fort building level built.
 * @param {import("./rules.js").Rules} rules
 * @param {any} geo   world province
 * @param {Record<string, number>} buildings
 * @param {string} option
 * @returns {Record<string, number>}
 */
export function captureLoot(rules, geo, buildings, option) {
  const pct = rules.buildings.capture.options[option].lootPct;
  const loot = {};
  if (!pct) return loot;
  for (const [bid, level] of Object.entries(buildings)) {
    for (let l = 1; l <= level; l++) {
      for (const [r, v] of Object.entries(levelCost(rules.buildings, rules.terrain, bid, l, geo))) loot[r] = (loot[r] ?? 0) + v * pct;
    }
  }
  return loot;
}

/**
 * What a capture option does to a province (for the panel and the order): loot, buildings after,
 * fort level after, morale after.
 * @param {import("./rules.js").Rules} rules
 * @param {any} geo
 * @param {any} prov  province state
 * @param {string} option
 */
export function captureOutcome(rules, geo, prov, option) {
  const o = rules.buildings.capture.options[option];
  const buildings = {};
  for (const [bid, level] of Object.entries(prov.buildings)) {
    const left = o.buildingLevelsLost === "all" ? 0 : level - o.buildingLevelsLost;
    if (left > 0) buildings[bid] = left;
  }
  const m = rules.data.economy.morale;
  return {
    loot: captureLoot(rules, geo, prov.buildings, option),
    buildings,
    fortLevel: Math.max(0, prov.fortLevel - (o.fortLevelsLost ?? 0)),
    morale: Math.min(m.max, Math.max(m.min, prov.morale + o.moraleChange)),
    penaltyPct: o.productionPenaltyPct,
    penaltyHours: o.penaltyHours,
    trustChange: o.trustChange ?? 0,
  };
}

/**
 * Apply a capture option (Pillage or Raze; Occupy changes nothing) to a province of the draft.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} pid
 * @param {string} option
 */
export function applyCaptureOption(draft, ctx, pid, option) {
  const { rules, world } = ctx;
  const p = draft.provinces[pid];
  const geo = world.provinces[pid];
  const out = captureOutcome(rules, geo, p, option);
  const stock = draft.realms[p.owner].resources;
  for (const [r, v] of Object.entries(out.loot)) stock[r] = (stock[r] ?? 0) + v;
  // What was pillaged can be repaired; what was razed is gone (D-181).
  if (rules.buildings.capture.options[option].buildingLevelsLost === "all") Object.assign(p, { ruins: {}, borderForts: {} });
  else for (const [bid, level] of Object.entries(p.buildings)) if ((out.buildings[bid] ?? 0) < level) noteRuin(p, bid, level);
  p.buildings = out.buildings;
  if (out.fortLevel !== p.fortLevel) {
    p.fortLevel = out.fortLevel;
    p.fortHp = Math.min(p.fortHp, fortHp(rules, out.fortLevel, geo.terrain));
  }
  p.food = Math.min(p.food, foodMaxDays(rules.buildings, p.fortLevel, p.buildings));
  p.morale = out.morale;
  if (out.penaltyPct > 0) p.penalties.push({ source: option, pct: out.penaltyPct, until: draft.time + out.penaltyHours * MS_PER_HOUR });
  p.captureChoice = null;
  return out;
}
