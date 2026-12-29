// Battles (M5, GDD §10, D-096, D-097): a battle starts when hostile troops stand at the same place
// (a province's city, or the same point on a road), fights one round of the M2 combat engine (engine/combat.js) every combat round, and ends when a
// side breaks. Losers retreat to their realm's nearest province, or are destroyed if they can't.
//
//   Contact is checked when an army reaches a city or stops on a road (engine/orders/movement.js),
//   when a recruited company forms an army (engine/orders/recruitment.js) and after a battle ends.
//   The newcomer's realm attacks; the troops already there defend (the province owner's first).
//   Armies of the two realms that arrive later join their side as reinforcements. Allies at the
//   place who are at war with the whole other side fight along (engine/battles.js lineUp, D-141);
//   the realm that started the battle or was attacked leads its side.
//   Battles are fought in the open (no fort bonus), with the terrain of the province they are in.
//   A garrison sallies out to fight beside its realm's army in the city; if they lose, its
//   survivors fall back behind the walls (D-097, a siege in M7). Alone behind walls it doesn't
//   fight: taking a fort is a siege.
//   An assault (M7, D-121) is a battle too: a besieger storms the walls (order Assault), the garrison
//   alone defends with the fort's bonuses (engine/siege.js). Beaten attackers retreat, a beaten garrison
//   is destroyed. If the garrison's own field army arrives, the assault is called off and they fight
//   the besiegers together in the open.
//   A sally (order Sally, D-125) is one round fought at once: it never becomes a battle under way.
//   Each round's randomness is seed(gameSeed, "<battleId>/round_<n>"), so battles are
//   reproducible. Losses are shared out to every army of a side in proportion to its companies
//   of each unit type, so counts become fractional (a company at 40% strength = 0.4).

import { scaleHomes } from "../levies.js";
import { noteLost, shareLost } from "../recovery.js";
import { seed } from "../rng.js";
import { createBattle, fightRound, reinforceSide, setCommand, battleResolvedPayload } from "../combat.js";
import { winBattle } from "../characters.js";
import { commanderFate } from "../captives.js";
import { armyStarts, nearestHome } from "../movement.js";
import { canMan, defendedFort, refuge, stormHours } from "../borderForts.js";
import { isSea } from "../coasts.js";
import { MS_PER_HOUR } from "../time.js";
import { hostile, fightersAt, battleOf, battleAt, sideOf, lineUp, sideRealms, sideToJoin, relieves } from "../battles.js";
import { createAssault, assaultRound, siegeStatus, createSally, besiegersBroke } from "../siege.js";
import { depart, sendHome } from "./march.js";
import { callOff, takeOff } from "./voyages.js";
import { withdrawBeforeBattle } from "./standing.js";
import { learn } from "../veterans.js";

const SIDES = ["a", "b"];

/**
 * Start or join a battle at a place if hostile troops stand there.
 * @param {any} draft
 * @param {any} ctx
 * @param {import("../battles.js").Place} place
 * @param {string|null} [newcomerId]  the army that just arrived or formed: its realm attacks
 * @returns {boolean} the newcomer is now in a battle
 */
export function checkContact(draft, ctx, place, newcomerId = null) {
  callOffAssault(draft, ctx, place);
  const here = fightersAt(draft, place);
  const current = battleAt(draft, place);
  if (current) {
    for (const army of here) {
      if (battleOf(draft, army.id)) continue;
      const key = sideToJoin(draft, current, army);
      if (key) joinBattle(draft, ctx, current, key, army);
    }
  } else {
    let pair = opponents(draft, place.province, here, newcomerId);
    // Standing orders (D-102): defenders told to retreat from a stronger army leave first.
    if (pair && withdrawBeforeBattle(draft, ctx, place, here, pair)) {
      const left = fightersAt(draft, place);
      pair = opponents(draft, place.province, left, newcomerId);
      if (pair) startBattle(draft, ctx, place, left, pair);
    } else if (pair) startBattle(draft, ctx, place, here, pair);
  }
  return newcomerId !== null && battleOf(draft, newcomerId) !== null;
}

/** Relief: a field army of the garrison's realm, or of an ally in this war, in the city turns an assault into a field battle. */
function callOffAssault(draft, ctx, place) {
  const b = battleAt(draft, place);
  if (!b?.assault || !fightersAt(draft, place).some((a) => relieves(draft, b, a))) return;
  breakOff(draft, ctx, b);
  ctx.emit("AssaultCalledOff", { battleId: b.id, provinceId: b.provinceId, attacker: sideInfo(draft, b.sides.a), defender: sideInfo(draft, b.sides.b) });
}

/** A battle under way just stops: nobody won, and everyone keeps what he has left. */
function breakOff(draft, ctx, b) {
  ctx.cancel(b.scheduleId);
  delete draft.battles[b.id];
  for (const k of SIDES) {
    for (const id of b.sides[k].armies) {
      dropSpentCompanies(ctx.rules, draft.armies[id]);
      if (!Object.keys(draft.armies[id].units).length) destroyArmy(draft, ctx, draft.armies[id], "battle", foeOf(b, k));
    }
  }
}

/** Stop a battle whose sides are no longer enemies (peace, D-139). The armies stay where they are. */
export function stopBattle(draft, ctx, b, reason) {
  breakOff(draft, ctx, b);
  ctx.emit("BattleCalledOff", { battleId: b.id, provinceId: b.provinceId, road: b.road, attacker: sideInfo(draft, b.sides.a), defender: sideInfo(draft, b.sides.b), reason });
}

/** A realm's besieging armies storm the castle, or join their ally's assault (order Assault, engine/orders/siege.js). */
export function startAssault(draft, ctx, pid, realm) {
  const siege = siegeStatus(ctx.rules, ctx.world, draft, pid);
  const armies = siege.armies.filter((id) => draft.armies[id].owner === realm);
  const current = battleAt(draft, { province: pid });
  if (current) {
    for (const id of armies) joinBattle(draft, ctx, current, "a", draft.armies[id]);
    return;
  }
  const p = draft.provinces[pid];
  const id = ctx.nextId("battle");
  const battle = {
    id, provinceId: pid, road: null, startedAt: draft.time,
    sides: { a: { realm, armies }, b: { realm: p.owner, armies: [siege.garrison] } },
    combat: createAssault(ctx.rules, ctx.world, draft, pid, armies, [siege.garrison]),
    assault: { fortLevel: p.fortLevel }, fort: null, scheduleId: null,
  };
  draft.battles[id] = battle;
  scheduleRound(draft, ctx, battle);
  ctx.emit("BattleStarted", { battleId: id, provinceId: pid, road: null, assault: true, attacker: sideInfo(draft, battle.sides.a), defender: sideInfo(draft, battle.sides.b) });
}

/** The garrison attacks its besiegers for one round and returns behind the walls (order Sally, engine/orders/siege.js). */
export function fightSally(draft, ctx, pid) {
  const p = draft.provinces[pid];
  const siege = siegeStatus(ctx.rules, ctx.world, draft, pid);
  const id = ctx.nextId("battle");
  const before = createSally(ctx.rules, ctx.world, draft, pid, siege);
  const combat = fightRound(ctx.rules, before, seed(draft.gameSeed, `${id}/round_1`));
  const sides = { a: { realm: p.owner, armies: [siege.garrison] }, b: { realm: siege.realm, armies: siege.armies } };
  for (const k of SIDES) shareLosses(draft, sides[k].armies, before.sides[k].units, combat.sides[k].units);
  const broke = besiegersBroke(combat);
  learn(ctx.rules, combat, "b", broke ? "a" : null, veteransOf(draft, siege.armies), ctx.rules.combat.experience.sally);
  p.occupation.salliedAt = draft.time;
  ctx.emit("SallyFought", {
    ...battleResolvedPayload(ctx.rules, combat, { battleId: id, provinceId: pid, attacker: sideInfo(draft, sides.a), defender: { realm: siege.realm, armies: [...siege.armies], realms: siege.realms } }),
    besiegersBroke: broke,
  });
  for (const k of SIDES) {
    for (const aid of sides[k].armies) {
      const army = draft.armies[aid];
      dropSpentCompanies(ctx.rules, army);
      if (!Object.keys(army.units).length) destroyArmy(draft, ctx, army, "sally", foeOf({ id, sides }, k));
      else if (k === "b" && broke) retreat(draft, ctx, army, { id, provinceId: pid, road: null }, foeOf({ id, sides }, k));
    }
  }
}

/** Attacker and defender among the owners present, or null if nobody is hostile. */
function opponents(draft, pid, here, newcomerId) {
  const owners = [...new Set(here.map((a) => a.owner))];
  const provOwner = draft.provinces[pid].owner;
  const newcomer = here.find((a) => a.id === newcomerId);
  if (newcomer) {
    const foes = owners.filter((o) => hostile(draft, newcomer.owner, o));
    if (!foes.length) return null;
    return { newcomer: newcomerId, attacker: newcomer.owner, defender: foes.includes(provOwner) ? provOwner : foes[0] };
  }
  for (let i = 0; i < owners.length; i++) {
    for (let j = i + 1; j < owners.length; j++) {
      if (hostile(draft, owners[i], owners[j])) return { attacker: owners[j], defender: owners[i] };
    }
  }
  return null;
}

function startBattle(draft, ctx, place, here, pair) {
  // Whoever holds a border fort defends it, also when nobody has just arrived (engine/borderForts.js).
  const swap = place.road && !defendedFort(draft, place.road, pair.defender) && !pair.newcomer && defendedFort(draft, place.road, pair.attacker);
  const [attacker, defender] = swap ? [pair.defender, pair.attacker] : [pair.attacker, pair.defender];
  const held = place.road ? defendedFort(draft, place.road, defender) : null;
  const id = ctx.nextId("battle");
  const pid = place.province;
  const road = place.road ? { ...place.road } : null;
  const geo = ctx.world.provinces[pid];
  const lines = lineUp(draft, here, attacker, defender);
  const ids = { a: lines.a.map((a) => a.id), b: lines.b.map((a) => a.id) };
  const combat = createBattle(ctx.rules, {
    attacker: sideOf(ctx.rules, draft, ids.a, pid),
    defender: sideOf(ctx.rules, draft, ids.b, pid, held),
    terrain: geo.terrain,
    river: geo.features.includes("river"),
    fortLevel: 0,
  });
  const battle = {
    id, provinceId: pid, road, startedAt: draft.time,
    sides: { a: { realm: attacker, armies: ids.a }, b: { realm: defender, armies: ids.b } },
    combat, assault: null, scheduleId: null,
    // A manned border fort must be made ready to storm first (D-208).
    fort: held && { ...held, stormAt: Math.ceil(draft.time + stormHours(ctx.rules, draft, held.level) * MS_PER_HOUR) },
  };
  draft.battles[id] = battle;
  scheduleRound(draft, ctx, battle, battle.fort?.stormAt);
  ctx.emit("BattleStarted", { battleId: id, provinceId: pid, road, ...(battle.fort && { fort: { ...battle.fort } }), attacker: sideInfo(draft, battle.sides.a), defender: sideInfo(draft, battle.sides.b) });
}

function joinBattle(draft, ctx, battle, key, army) {
  battle.sides[key].armies.push(army.id);
  battle.combat = reinforceSide(ctx.rules, battle.combat, key, army.units);
  battle.combat = setCommand(ctx.rules, battle.combat, key, sideOf(ctx.rules, draft, battle.sides[key].armies, battle.provinceId, key === "b" ? battle.fort : null));
  ctx.emit("BattleJoined", { battleId: battle.id, provinceId: battle.provinceId, realm: army.owner, armyId: army.id, side: key === "a" ? "attacker" : "defender", units: { ...army.units } });
}

function scheduleRound(draft, ctx, battle, from = draft.time) {
  battle.scheduleId = ctx.schedule(from + ctx.rules.time.combatRoundMs, "BattleRound", { battleId: battle.id });
}

/** A side for the event log, with the allies fighting on it (only named if there are any). */
function sideInfo(draft, side) {
  const [, ...allies] = sideRealms(draft, side);
  return { realm: side.realm, armies: [...side.armies], ...(allies.length && { allies }) };
}

/** Scheduled combat round: fight it, share the losses out to the armies, end or go on. */
function battleRound(draft, item, ctx) {
  const battle = draft.battles[item.payload.battleId];
  if (!battle || battle.scheduleId !== item.id) return;
  const before = battle.combat;
  const n = before.round + 1;
  const random = seed(draft.gameSeed, `${battle.id}/round_${n}`);
  if (battle.assault) {
    const p = draft.provinces[battle.provinceId];
    const r = assaultRound(ctx.rules, before, p.fortHp, random);
    battle.combat = r.combat;
    p.fortHp = r.hp;
    if (r.breached) ctx.emit("WallsBreached", { provinceId: p.id, realm: battle.sides.a.realm, owner: p.owner });
  } else battle.combat = fightRound(ctx.rules, before, random);
  for (const k of SIDES) shareLosses(draft, battle.sides[k].armies, before.sides[k].units, battle.combat.sides[k].units);
  if (battle.combat.over || n >= ctx.rules.combat.maxRounds) endBattle(draft, ctx, battle);
  else scheduleRound(draft, ctx, battle);
}

/** Every army loses the same share of each unit type as its side did this round. */
function shareLosses(draft, armyIds, before, after) {
  for (const [uid, was] of Object.entries(before)) {
    if (!(was > 0)) continue;
    const ratio = after[uid] / was;
    for (const id of armyIds) {
      const army = draft.armies[id];
      if (!army?.units[uid]) continue;
      noteLost(army, uid, army.units[uid] * (1 - ratio));
      army.units[uid] *= ratio;
      scaleHomes(army, uid, ratio);
    }
  }
}

function endBattle(draft, ctx, battle) {
  const c = battle.combat;
  const timedOut = !c.over;
  const winner = timedOut ? "b" : c.winner; // a battle that drags on: the attacker falls back
  const losers = winner ? SIDES.filter((k) => k !== winner) : SIDES;
  const payload = battleResolvedPayload(ctx.rules, c, {
    battleId: battle.id,
    provinceId: battle.provinceId,
    road: battle.road,
    attacker: sideInfo(draft, battle.sides.a),
    defender: sideInfo(draft, battle.sides.b),
    winnerRealm: winner ? battle.sides[winner].realm : null,
    timedOut,
  });
  const fort = battle.fort && { ...battle.fort, left: winner === "a" ? loseFortLevel(draft, battle.fort) : battle.fort.level };
  // An assault is reported with the fort it was made on, even if its walls no longer counted.
  ctx.emit("BattleResolved", battle.assault ? { ...payload, assault: true, fortLevel: battle.assault.fortLevel } : { ...payload, ...(fort && { fort }) });
  delete draft.battles[battle.id];
  for (const k of SIDES) learn(ctx.rules, c, k, winner, veteransOf(draft, battle.sides[k].armies));
  if (winner) learnFromVictory(draft, ctx, battle.sides[winner].armies);
  for (const k of SIDES) {
    for (const id of battle.sides[k].armies) {
      const army = draft.armies[id];
      if (!army) continue;
      dropSpentCompanies(ctx.rules, army);
      if (!Object.keys(army.units).length) destroyArmy(draft, ctx, army, battle.assault && k === "b" ? "assault" : "battle", foeOf(battle, k));
      else if (battle.assault && k === "b" && winner === "a") destroyArmy(draft, ctx, army, "assault", foeOf(battle, k));
      else if (losers.includes(k)) retreat(draft, ctx, army, battle, foeOf(battle, k), timedOut);
    }
  }
  // An alliance may have ended while they fought: guests who aren't welcome any more go home.
  for (const id of SIDES.flatMap((k) => battle.sides[k].armies)) if (draft.armies[id]?.role === "field" && !draft.armies[id].move) sendHome(draft, ctx, draft.armies[id]);
  checkContact(draft, ctx, placeOf(battle));
}

/** A border fort taken by storm loses a level; the first is lost for good. Returns the level left. */
function loseFortLevel(draft, { provinceId, to }) {
  const forts = draft.provinces[provinceId].borderForts;
  if (!forts[to]) return 0;
  if (forts[to].level > 1) return --forts[to].level;
  delete forts[to];
  return 0;
}

/** Who learns from a battle: field armies. Garrisons are raised anew for each place. */
const veteransOf = (draft, ids) => ids.map((id) => draft.armies[id]).filter((a) => a?.role === "field");

/** Every commander on the winning side has won a battle; enough of them make him better (GDD §11). */
function learnFromVictory(draft, ctx, armyIds) {
  for (const id of armyIds) {
    const c = draft.characters[draft.armies[id]?.commanderId];
    if (c && winBattle(ctx.rules, c)) ctx.emit("CommanderImproved", { realm: c.realmId, characterId: c.id, name: c.name, armyId: id, provinceId: draft.armies[id].location, martial: c.martial });
  }
}

/** The enemy of a side, as its commanders' fate needs it (engine/captives.js). */
const foeOf = (battle, k) => ({ id: battle.id, realm: battle.sides[k === "a" ? "b" : "a"].realm });

const placeOf = (battle) => ({ province: battle.provinceId, road: battle.road });

export function dropSpentCompanies(rules, army) {
  for (const [uid, n] of Object.entries(army.units)) {
    if (n >= rules.combat.companyGoneBelow) continue;
    delete army.units[uid];
    scaleHomes(army, uid, 0);
    shareLost(army, uid, n, n);
  }
}

/**
 * A beaten army falls back to its realm's nearest province by marching time (from a city battle,
 * another one than the battle's). A garrison falls back behind its walls, or is routed if there
 * are none; an army with no way home is destroyed. Its commander may be taken or killed on the way,
 * unless it falls back in good order (a battle that nobody won in time). A border fort of its own on
 * the road into that province is near enough: it stops there and mans it (D-208).
 */
function retreat(draft, ctx, army, battle, foe, orderly = false) {
  if (army.role !== "field") {
    if ((draft.provinces[army.location]?.fortLevel ?? 0) > 0) {
      ctx.emit("GarrisonWithdrew", { realm: army.owner, armyId: army.id, provinceId: army.location, battleId: battle.id });
      return;
    }
    return destroyArmy(draft, ctx, army, "routed", foe);
  }
  // Beaten on a hostile shore, the way is back onto the ships, not past the enemy into his land.
  const beach = battle.road && isSea(ctx.world, battle.road.b) && !canMan(draft, army.owner, battle.provinceId);
  if (beach && takeOff(draft, ctx, army)) {
    if (!orderly) commanderFate(draft, ctx, army, "beaten", foe);
    return;
  }
  const starts = armyStarts(ctx.rules, ctx.world, draft, army, draft.time);
  const best = nearestHome(ctx.rules, ctx.world, draft, army, starts, battle.road ? null : battle.provinceId);
  if (!best) {
    // No way home by land: from a coast it flees by ship.
    if (battle.road || !takeOff(draft, ctx, army)) return destroyArmy(draft, ctx, army, "noRetreat", foe);
    if (!orderly) commanderFate(draft, ctx, army, "beaten", foe);
    return;
  }
  if (!orderly) commanderFate(draft, ctx, army, "beaten", foe);
  const fort = refuge(draft, army, best.path);
  const target = fort ? { province: fort.a, toward: fort.b, frac: fort.f } : { province: best.dest };
  if (fort && best.path.length === 1) {
    // Already on the road into it: straight along to the fort.
    const far = army.road.a === fort.a ? army.road.f : 1 - army.road.f;
    depart(draft, ctx, army, { path: [], arriveAt: draft.time + (best.startAt - draft.time) * (1 - fort.f / far), startAt: draft.time, point: null, direct: true }, target, { retreat: true });
  } else {
    const point = fort && { a: fort.b, b: fort.a, f: 1 - fort.f };
    depart(draft, ctx, army, { path: fort ? best.path.slice(0, -1) : best.path, arriveAt: best.arriveAt, startAt: best.startAt, point, direct: false }, target, { retreat: true });
  }
  ctx.emit("ArmyRetreated", { realm: army.owner, armyId: army.id, from: battle.provinceId, dest: best.dest, route: best.path, etaAt: best.arriveAt, road: battle.road, ...(fort && { toFort: { ...fort } }) });
}

/** Remove an army. foe: the battle and the enemy who may take its commander; null for hunger and winter. */
export function destroyArmy(draft, ctx, army, reason, foe = null) {
  callOff(draft, ctx, army.id);
  delete draft.armies[army.id];
  ctx.emit("ArmyDestroyed", { realm: army.owner, armyId: army.id, provinceId: army.location, reason });
  commanderFate(draft, ctx, army, "destroyed", foe);
}

export const BATTLE_SCHEDULED = { BattleRound: battleRound };
