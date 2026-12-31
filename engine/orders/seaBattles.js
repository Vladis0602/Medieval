// Battles at sea (stage 2 of the naval layer, D-191): hostile fleets in the same zone, or that meet between two (D-301), fight, round by
// round with the combat code of the land battles (engine/ships.js seaRules), unless both only
// raid. Checked when a fleet arrives and every hour, so wars and new tasks count too.
//
//   Allies in the zone who are at war with the other side's leader fight along; later ones join.
//   A raiding side that would lose slips away to its nearest Port, if it is faster than every
//   hostile fleet there. Beaten fleets flee to their nearest Port; without one they are sunk.
//   Part of what a battle cost is sunk for good (sunkShare), the rest can be repaired.
//   Luck: seed(gameSeed, "<battleId>/round_<n>"), as on land.

import { battleResolvedPayload, createBattle, fightRound, reinforceSide, setCommand } from "../combat.js";
import { atWar } from "../diplomacy.js";
import { fleetsIn, fleetSpeed, nearestPort, onSide, seaBattleOf, seaForecast, shipsOf, willFight } from "../fleets.js";
import { seed } from "../rng.js";
import { seasonAt } from "../seasons.js";
import { watersAt } from "../ships.js";
import { learn, veterans } from "../veterans.js";
import { setSail } from "./fleets.js";

const SIDES = ["a", "b"];
const foe = (k) => (k === "a" ? "b" : "a");
const realmsOf = (fleets) => [...new Set(fleets.map((f) => f.owner))].sort();
const members = (draft, battle, k) => battle.sides[k].fleets.map((id) => draft.fleets[id]).filter(Boolean);

/** For events: who leads a side, who is on it, and with what. Copies: an event is frozen, and allies may still join the battle. */
const sideInfo = (draft, battle, k) => ({ realm: battle.sides[k].realm, realms: [...battle.sides[k].realms], fleets: [...battle.sides[k].fleets] });

/**
 * Fleets in a zone that must fight do so now.
 * @param {string|null} [newcomerId]  the fleet that just arrived: its side attacks
 */
export function seaContact(draft, ctx, zone, newcomerId = null) {
  if (fleetsIn(draft, zone).length < 2) return;
  for (const f of fleetsIn(draft, zone)) if (!seaBattleOf(draft, f.id)) join(draft, ctx, f);
  for (;;) {
    const free = fleetsIn(draft, zone).filter((f) => !seaBattleOf(draft, f.id)).sort((a, b) => (b.id === newcomerId) - (a.id === newcomerId));
    const a = free.find((x) => free.some((y) => willFight(draft, x, y)));
    if (!a) return;
    const b = free.find((y) => willFight(draft, a, y));
    const sideA = onSide(draft, free, a.owner, b.owner);
    const sideB = onSide(draft, free, b.owner, a.owner);
    if (slipAway(draft, ctx, zone, sideA, sideB) || slipAway(draft, ctx, zone, sideB, sideA)) continue;
    begin(draft, ctx, zone, a.owner, sideA, b.owner, sideB);
  }
}

/** Raiders that would lose and are faster than their hunters are gone before the battle. */
function slipAway(draft, ctx, zone, fleets, hunters) {
  const { rules, world } = ctx;
  if (!fleets.every((f) => f.task === "raid")) return false;
  const fastest = Math.max(...hunters.map((f) => fleetSpeed(rules, f.ships)));
  if (!fleets.every((f) => fleetSpeed(rules, f.ships) > fastest)) return false;
  if (seaForecast(rules, world, draft, zone, shipsOf(fleets), shipsOf(hunters), { own: veterans(rules.sea, fleets), enemy: veterans(rules.sea, hunters) }).winner === "a") return false;
  const ports = fleets.map((f) => nearestPort(rules, world, draft, f));
  if (ports.some((p) => !p)) return false;
  fleets.forEach((f, i) => {
    setSail(draft, ctx, f, ports[i].path, { retreat: true });
    ctx.emit("FleetSlippedAway", { realm: f.owner, fleetId: f.id, zoneId: zone, to: ports[i].place, by: hunters[0].owner });
  });
  return true;
}

function begin(draft, ctx, zone, realmA, sideA, realmB, sideB) {
  const { rules, world } = ctx;
  const season = seasonAt(rules.terrain, draft.time, world.scenario.startSeason);
  const id = ctx.nextId("seabattle");
  const side = (realm, fleets) => ({ realm, realms: realmsOf(fleets), fleets: fleets.map((f) => f.id) });
  const setup = (fleets) => ({ units: shipsOf(fleets), martial: null, veterans: veterans(rules.sea, fleets) });
  const battle = {
    id, zoneId: zone, startedAt: draft.time, sides: { a: side(realmA, sideA), b: side(realmB, sideB) },
    combat: createBattle(rules.sea, { attacker: setup(sideA), defender: setup(sideB), terrain: watersAt(world.seas.zones[zone], season) }), scheduleId: null,
  };
  draft.seaBattles[id] = battle;
  scheduleRound(draft, ctx, battle);
  ctx.emit("SeaBattleStarted", { battleId: id, zoneId: zone, attacker: sideInfo(draft, battle, "a"), defender: sideInfo(draft, battle, "b") });
}

/** A fleet joins a battle in its zone, if it belongs to one of its sides. */
function join(draft, ctx, fleet) {
  for (const battle of Object.values(draft.seaBattles)) {
    if (battle.zoneId !== fleet.at) continue;
    const k = SIDES.find((s) => onSide(draft, [fleet], battle.sides[s].realm, battle.sides[foe(s)].realm).length);
    if (!k) continue;
    const side = battle.sides[k];
    side.fleets.push(fleet.id);
    if (!side.realms.includes(fleet.owner)) side.realms.push(fleet.owner);
    battle.combat = reinforceSide(ctx.rules.sea, battle.combat, k, fleet.ships);
    battle.combat = setCommand(ctx.rules.sea, battle.combat, k, { units: {}, veterans: veterans(ctx.rules.sea, members(draft, battle, k)) });
    return;
  }
}

function scheduleRound(draft, ctx, battle) {
  battle.scheduleId = ctx.schedule(draft.time + ctx.rules.time.combatRoundMs, "SeaBattleRound", { battleId: battle.id });
}

function seaBattleRound(draft, item, ctx) {
  const battle = draft.seaBattles[item.payload.battleId];
  if (!battle || battle.scheduleId !== item.id) return;
  // Peace, or a realm that is no more: nobody won, everyone keeps what is left.
  if (!atWar(draft, battle.sides.a.realm, battle.sides.b.realm) || SIDES.some((k) => !members(draft, battle, k).length)) return end(draft, ctx, battle, null, false);
  const before = battle.combat;
  const n = before.round + 1;
  battle.combat = fightRound(ctx.rules.sea, before, seed(draft.gameSeed, `${battle.id}/round_${n}`));
  for (const k of SIDES) shareLosses(ctx, members(draft, battle, k), before.sides[k].units, battle.combat.sides[k].units);
  const { over, winner } = battle.combat;
  if (over) end(draft, ctx, battle, winner, true);
  else if (n >= ctx.rules.sea.combat.maxRounds) end(draft, ctx, battle, "b", true); // it drags on: the attacker gives up
  else scheduleRound(draft, ctx, battle);
}

/** Every fleet loses the same share of each ship type as its side did; part of it can be repaired. */
function shareLosses(ctx, fleets, before, after) {
  const { sunkShare } = ctx.rules.sea.fleet;
  for (const [ship, was] of Object.entries(before)) {
    if (!(was > 0)) continue;
    for (const f of fleets) {
      if (!f.ships[ship]) continue;
      const gone = f.ships[ship] * (1 - after[ship] / was);
      f.ships[ship] -= gone;
      f.lost[ship] = (f.lost[ship] ?? 0) + gone * (1 - sunkShare);
    }
  }
}

function end(draft, ctx, battle, winner, decided) {
  ctx.emit("SeaBattleResolved", battleResolvedPayload(ctx.rules.sea, battle.combat, {
    battleId: battle.id, zoneId: battle.zoneId, attacker: sideInfo(draft, battle, "a"), defender: sideInfo(draft, battle, "b"),
    winnerRealm: winner ? battle.sides[winner].realm : null, decided,
  }));
  delete draft.seaBattles[battle.id];
  if (decided) for (const k of SIDES) learn(ctx.rules.sea, battle.combat, k, winner, members(draft, battle, k));
  for (const k of SIDES) for (const f of members(draft, battle, k)) {
    for (const [ship, n] of Object.entries(f.ships)) if (n < ctx.rules.sea.combat.companyGoneBelow) { delete f.ships[ship]; delete f.lost[ship]; }
    const sunk = !Object.keys(f.ships).length;
    if (!sunk && (!decided || k === winner)) continue;
    const port = sunk ? null : nearestPort(ctx.rules, ctx.world, draft, f);
    if (port) setSail(draft, ctx, f, port.path, { retreat: true });
    else sink(draft, ctx, f, battle.sides[foe(k)].realm);
  }
}

function sink(draft, ctx, f, by) {
  delete draft.fleets[f.id];
  ctx.emit("FleetSunk", { realm: f.owner, fleetId: f.id, zoneId: f.at, by });
}

export const SEA_BATTLE_SCHEDULED = { SeaBattleRound: seaBattleRound };
