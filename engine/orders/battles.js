// Battles (M5, GDD §10, D-096): a battle starts when hostile troops stand in the same province,
// fights one round of the M2 combat engine (engine/combat.js) every combat round, and ends when a
// side breaks. Losers retreat to their realm's nearest province, or are destroyed if they can't.
//
//   Contact is checked when an army arrives in a province (engine/orders/movement.js), when a
//   recruited company forms an army (engine/orders/recruitment.js) and after a battle ends. The
//   newcomer's realm attacks; the troops already there defend (the province owner's first).
//   Armies of the two realms that arrive later join their side as reinforcements.
//   Field battles are fought in the open (no fort bonus): a garrison behind walls is a siege (M7).
//   Each round's randomness is seed(gameSeed, "<battleId>/round_<n>"), so battles are
//   reproducible. Losses are shared out to every army of a side in proportion to its companies
//   of each unit type, so counts become fractional (a company at 40% strength = 0.4).

import { seed } from "../rng.js";
import { createBattle, fightRound, reinforceSide, battleResolvedPayload } from "../combat.js";
import { findRoute } from "../movement.js";
import { hostile, fighters, battleOf, battleIn, sideOf } from "../battles.js";
import { marchAlong } from "./march.js";

const SIDES = ["a", "b"];

/**
 * Start or join a battle in a province if hostile troops stand there.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} pid
 * @param {string|null} [newcomerId]  the army that just arrived or formed: its realm attacks
 * @returns {boolean} the newcomer is now in a battle
 */
export function checkContact(draft, ctx, pid, newcomerId = null) {
  const here = fighters(draft, pid);
  const current = battleIn(draft, pid);
  if (current) {
    for (const army of here) {
      if (battleOf(draft, army.id)) continue;
      const key = SIDES.find((k) => current.sides[k].realm === army.owner);
      if (key) joinBattle(draft, ctx, current, key, army);
    }
  } else {
    const pair = opponents(draft, pid, here, newcomerId);
    if (pair) startBattle(draft, ctx, pid, here, pair);
  }
  return newcomerId !== null && battleOf(draft, newcomerId) !== null;
}

/** Attacker and defender among the owners present, or null if nobody is hostile. */
function opponents(draft, pid, here, newcomerId) {
  const owners = [...new Set(here.map((a) => a.owner))];
  const provOwner = draft.provinces[pid].owner;
  const newcomer = here.find((a) => a.id === newcomerId);
  if (newcomer) {
    const foes = owners.filter((o) => hostile(draft, newcomer.owner, o));
    if (!foes.length) return null;
    return { attacker: newcomer.owner, defender: foes.includes(provOwner) ? provOwner : foes[0] };
  }
  for (let i = 0; i < owners.length; i++) {
    for (let j = i + 1; j < owners.length; j++) {
      if (hostile(draft, owners[i], owners[j])) return { attacker: owners[j], defender: owners[i] };
    }
  }
  return null;
}

function startBattle(draft, ctx, pid, here, { attacker, defender }) {
  const id = ctx.nextId("battle");
  const geo = ctx.world.provinces[pid];
  const ids = {
    a: here.filter((a) => a.owner === attacker).map((a) => a.id),
    b: here.filter((a) => a.owner === defender).map((a) => a.id),
  };
  const combat = createBattle(ctx.rules, {
    attacker: sideOf(draft, ids.a),
    defender: sideOf(draft, ids.b),
    terrain: geo.terrain,
    river: geo.features.includes("river"),
    fortLevel: 0,
  });
  const battle = {
    id, provinceId: pid, startedAt: draft.time,
    sides: { a: { realm: attacker, armies: ids.a }, b: { realm: defender, armies: ids.b } },
    combat, scheduleId: null,
  };
  draft.battles[id] = battle;
  scheduleRound(draft, ctx, battle);
  ctx.emit("BattleStarted", { battleId: id, provinceId: pid, attacker: sideInfo(battle.sides.a), defender: sideInfo(battle.sides.b) });
}

function joinBattle(draft, ctx, battle, key, army) {
  battle.sides[key].armies.push(army.id);
  battle.combat = reinforceSide(ctx.rules, battle.combat, key, army.units);
  const { martial } = sideOf(draft, battle.sides[key].armies);
  battle.combat.sides[key].martial = martial;
  ctx.emit("BattleJoined", { battleId: battle.id, provinceId: battle.provinceId, realm: army.owner, armyId: army.id, side: key === "a" ? "attacker" : "defender", units: { ...army.units } });
}

function scheduleRound(draft, ctx, battle) {
  battle.scheduleId = ctx.schedule(draft.time + ctx.rules.time.combatRoundMs, "BattleRound", { battleId: battle.id });
}

const sideInfo = (s) => ({ realm: s.realm, armies: [...s.armies] });

/** Scheduled combat round: fight it, share the losses out to the armies, end or go on. */
function battleRound(draft, item, ctx) {
  const battle = draft.battles[item.payload.battleId];
  if (!battle || battle.scheduleId !== item.id) return;
  const before = battle.combat;
  const n = before.round + 1;
  battle.combat = fightRound(ctx.rules, before, seed(draft.gameSeed, `${battle.id}/round_${n}`));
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
      if (army?.units[uid]) army.units[uid] *= ratio;
    }
  }
}

function endBattle(draft, ctx, battle) {
  const c = battle.combat;
  const timedOut = !c.over;
  const winner = timedOut ? "b" : c.winner; // a battle that drags on: the attacker falls back
  const losers = winner ? SIDES.filter((k) => k !== winner) : SIDES;
  ctx.emit("BattleResolved", battleResolvedPayload(ctx.rules, c, {
    battleId: battle.id,
    provinceId: battle.provinceId,
    attacker: sideInfo(battle.sides.a),
    defender: sideInfo(battle.sides.b),
    winnerRealm: winner ? battle.sides[winner].realm : null,
    timedOut,
  }));
  delete draft.battles[battle.id];
  for (const k of SIDES) {
    for (const id of battle.sides[k].armies) {
      const army = draft.armies[id];
      if (!army) continue;
      dropSpentCompanies(ctx.rules, army);
      if (!Object.keys(army.units).length) destroyArmy(draft, ctx, army, "battle");
      else if (losers.includes(k)) retreat(draft, ctx, army, battle.provinceId);
    }
  }
  checkContact(draft, ctx, battle.provinceId);
}

function dropSpentCompanies(rules, army) {
  for (const [uid, n] of Object.entries(army.units)) if (n < rules.combat.companyGoneBelow) delete army.units[uid];
}

/**
 * A beaten army falls back to its realm's nearest other province (by marching time). A garrison
 * can't march, and an army with no way home is destroyed.
 */
function retreat(draft, ctx, army, pid) {
  if (army.role !== "field") return destroyArmy(draft, ctx, army, "routed");
  let best = null;
  for (const [dest, p] of Object.entries(draft.provinces)) {
    if (p.owner !== army.owner || dest === pid) continue;
    const r = findRoute(ctx.rules, ctx.world, draft, army, [{ province: pid, at: draft.time }], dest);
    if (r && (!best || r.arriveAt < best.arriveAt || (r.arriveAt === best.arriveAt && dest < best.dest))) best = { ...r, dest };
  }
  if (!best) return destroyArmy(draft, ctx, army, "noRetreat");
  marchAlong(draft, ctx, army, best.path, { retreat: true });
  ctx.emit("ArmyRetreated", { realm: army.owner, armyId: army.id, from: pid, dest: best.dest, route: best.path, etaAt: best.arriveAt });
}

/** Remove an army. Its commander's fate (killed, captured) comes with commanders in M8. */
function destroyArmy(draft, ctx, army, reason) {
  if (army.commanderId && draft.characters[army.commanderId]) {
    const c = draft.characters[army.commanderId];
    c.armyId = null;
    c.location = army.location;
  }
  delete draft.armies[army.id];
  ctx.emit("ArmyDestroyed", { realm: army.owner, armyId: army.id, provinceId: army.location, reason });
}

export const BATTLE_SCHEDULED = { BattleRound: battleRound };
