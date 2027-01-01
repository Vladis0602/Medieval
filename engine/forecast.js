// Battle forecast (M5, GDD §23 X1, D-055, D-101): what happens if this army marches to that place,
// worked out by the real combat code (engine/combat.js) with randomness off, never a separate
// formula. Pure: reads the state, changes nothing. The UI shows it in the route preview; bots
// (M11) can call the same function.
//
//   Counted: the troops at the target now: the defending realm's armies there (field armies, and a
//   garrison that would sally out beside them, as in a real battle), against this army and its
//   realm's armies already standing there, both with the allies who would fight along (D-141). If a battle is under way there, the forecast is this
//   army joining it, from the battle's current state. Armies still marching to the target are
//   not counted; hostile ones are named as a warning.
//   A fortified city held only by its garrison gives no battle: the garrison stays behind its walls
//   and the army blockades it (D-098).
//   Fog of war (M9) will hide enemy troops the player can't see: callers then pass visibleState.

import { comeAshore } from "./ashore.js";
import { armyAnywhere } from "./voyages.js";
import { armiesHidden } from "./vision.js";
import { createBattle, fightRound, reinforceSide, setCommand, battleSummary, commanderMultiplier, chargeLeft, screensBackLine, terrainMultiplier, defenderTerrainBonus, battlefield, retreatShare } from "./combat.js";
import { siegeStatus, createAssault, assaultRound, createSally, besiegersBroke } from "./siege.js";
import { hostile, fightersAt, battleAt, sideOf, lineUp, sideToJoin, relieves, sideRealms } from "./battles.js";
import { heldShore } from "./coasts.js";
import { samePoint, pointSide } from "./roads.js";
import { defendedFort, stormHours } from "./borderForts.js";
import { MS_PER_HOUR } from "./time.js";
import { companiesOf } from "./units.js";

/**
 * @typedef {object} ForecastSide
 * @property {string} realm  the leader
 * @property {string[]} realms  the leader first, then the allies beside it (field battles)
 * @property {string[]} armies
 * @property {Record<string, number>} start  companies by unit when the forecast starts
 * @property {Record<string, number>} end    companies by unit when it ends
 * @property {number} strengthEnd  share of the side's starting strength (HP) left, 0–1
 * @property {number} lostValue    value of the companies lost
 * @property {number|null} martial
 */

/**
 * @typedef {object} Forecast
 * @property {"battle"|"join"|"walls"|"busy"|"unknown"|"assault"|"sally"} kind
 *   battle: a new battle; join: this army joins one under way; walls: only a garrison behind its
 *   walls, so no battle (a blockade); assault: storming the castle (forecastAssault); sally: the garrison's one round (forecastSally); busy: a battle between other realms is under way there
 * @property {string} provinceId
 * @property {{a: string, b: string, f: number}|null} road
 * @property {ForecastSide} [attacker]
 * @property {ForecastSide} [defender]
 * @property {"attacker"|"defender"} [mine]  the side the marching army fights on (defender only when it
 *   joins its realm's defence of a battle under way)
 * @property {"attacker"|"defender"|null} [winner]  null: both sides break together
 * @property {boolean} [timedOut]  no side broke within the round limit: the attacker falls back
 * @property {number} [rounds]     rounds still to fight
 * @property {number} [hours]    until it is decided, the time to prepare the storm of a border fort included
 * @property {{provinceId: string, to: string, level: number, hours: number}} [fort]  the border fort the defenders hold; hours: before the fighting begins (D-208)
 * @property {Modifier[]} [modifiers]
 * @property {{realm: string, companies: number|null, fortLevel: number}} [walls]  companies: null when the garrison can't be seen
 * @property {{realm: string, size: string}[]} [seen]  unknown: the hostile armies seen there, by rough size
 * @property {boolean} [hidden]  there may be armies the player can't see (fog of war, D-136)
 * @property {string[]} [busyRealms]
 * @property {{armyId: string, realm: string}[]} approaching  hostile armies marching to the target
 */

/** @typedef {{kind: string, side: "attacker"|"defender", text?: string, unit?: string, value?: number}} Modifier */

/**
 * Forecast for an army marching to a place, or null when no hostile troops are there.
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state
 * @param {string} armyId
 * @param {{province: string, road?: {a: string, b: string, f: number}|null}} place
 *   a city ({province}, `landing`: from the sea onto its open shore; `sea`: from that zone, so that whoever holds the coast road there is met first) or a road point ({road}; province is then its side)
 * @param {string[]} [withIds]  own armies that arrive together with it (D-171)
 * @returns {Forecast|null}
 */
export function forecastBattle(rules, world, state, armyId, place, withIds = []) {
  const found = armyAnywhere(state, armyId);
  if (!found || found.role !== "field") return null;
  if (place.landing || place.sea) {
    const road = place.sea ? heldShore(world, state, found.owner, place.province, place.sea) : null;
    const fort = road && defendedFort(state, road, state.provinces[place.province].owner);
    const ashore = place.landing ? comeAshore(rules, world, state, found.owner, place.province, fort ? stormHours(rules, state, fort.level) * MS_PER_HOUR : 0) : null;
    const landed = { ...found, ...(ashore && { ashore }) };
    return forecastBattle(rules, world, { ...state, armies: { ...state.armies, [armyId]: landed } }, armyId, { province: place.province, road }, withIds);
  }
  const army = found;
  const road = place.road ?? null;
  const pid = road ? pointSide(road) : place.province;
  const at = road ? { province: pid, road } : { province: pid };
  const me = army.owner;
  const approaching = Object.values(state.armies)
    .filter((a) => a.move && hostile(state, me, a.owner) && marchingTo(a, at))
    .map((a) => ({ armyId: a.id, realm: a.owner }));
  const base = { provinceId: pid, road, approaching };
  const fighting = new Set(Object.values(state.battles).flatMap((b) => [...b.sides.a.armies, ...b.sides.b.armies]));
  const others = withIds.filter((id) => id !== armyId && !fighting.has(id)).map((id) => state.armies[id]).filter((a) => a?.owner === me && a.role === "field");

  const current = battleAt(state, at);
  if (current && !relieves(state, current, army)) {
    if (current.sides.a.armies.includes(armyId) || current.sides.b.armies.includes(armyId)) return null; // already fighting there
    const key = sideToJoin(state, current, army);
    if (!key) return { ...base, kind: "busy", busyRealms: [current.sides.a.realm, current.sides.b.realm] };
    return joinForecast(rules, state, current, key, [army, ...others], base);
  }

  const here = fightersAt(state, at, army).filter((a) => a.id !== armyId);
  const foes = [...new Set(here.map((a) => a.owner))].filter((o) => hostile(state, me, o));
  const vague = here.filter((a) => foes.includes(a.owner) && a.units === null);
  if (vague.length) return { ...base, kind: "unknown", seen: vague.map((a) => ({ realm: a.owner, size: a.size })), hidden: false };
  if (!foes.length) return unseen(rules, world, state, at, me, base) ?? wallsOnly(state, at, me, base);
  const provOwner = state.provinces[pid].owner;
  const defender = foes.includes(provOwner) ? provOwner : foes[0];
  const lines = lineUp(state, [...here, ...others.filter((a) => !here.includes(a)), army], me, defender);
  const ids = { a: lines.a.map((a) => a.id), b: lines.b.map((a) => a.id) };
  const geo = world.provinces[pid];
  const fort = road ? defendedFort(state, road, defender) : null;
  if (fort) base.fort = { ...fort, hours: stormHours(rules, state, fort.level) };
  const start = createBattle(rules, {
    attacker: sideOf(rules, state, ids.a, pid),
    defender: sideOf(rules, state, ids.b, pid, fort),
    terrain: geo.terrain,
    river: geo.features.includes("river"),
    fortLevel: 0,
  });
  return finish(rules, start, { a: { realm: me, armies: ids.a, realms: sideRealms(state, { realm: me, armies: ids.a }) }, b: { realm: defender, armies: ids.b, realms: sideRealms(state, { realm: defender, armies: ids.b }) } }, { ...base, kind: "battle" });
}

/**
 * Forecast of storming the castle this army besieges (order Assault, D-121), or null when it
 * besieges none. The attackers are its realm's armies there; if an ally is storming the castle
 * already, they join that assault (D-123).
 * @param {import("./rules.js").Rules} rules
 * @param {any} world
 * @param {any} state
 * @param {string} armyId
 * @returns {Forecast & {breachedAfter: number|null}|null}  breachedAfter: rounds until the walls fall (0: already down, null: they hold)
 */
export function forecastAssault(rules, world, state, armyId) {
  const pid = state.armies[armyId]?.location;
  const siege = pid && siegeStatus(rules, world, state, pid);
  if (!siege?.armies.includes(armyId)) return null;
  const me = state.armies[armyId].owner;
  const mine = siege.armies.filter((id) => state.armies[id].owner === me);
  const current = battleAt(state, { province: pid });
  if (current && (!current.assault || current.sides.a.armies.includes(armyId))) return null;
  const attackers = current ? [...current.sides.a.armies, ...mine] : mine;
  const start = current ? setCommand(rules, reinforceSide(rules, current.combat, "a", sideOf(rules, state, mine, pid).units), "a", sideOf(rules, state, attackers, pid))
    : createAssault(rules, world, state, pid, mine, [siege.garrison]);
  let hp = siege.hp;
  let breachedAfter = siege.breached ? 0 : null;
  const step = (b) => {
    const r = assaultRound(rules, b, hp, null);
    hp = r.hp;
    if (r.breached) breachedAfter = r.combat.round;
    return r.combat;
  };
  const sides = { a: { realm: current?.sides.a.realm ?? me, armies: attackers }, b: { realm: state.provinces[pid].owner, armies: [siege.garrison] } };
  const f = finish(rules, start, sides, { provinceId: pid, road: null, approaching: [], kind: "assault" }, step);
  return { ...f, breachedAfter };
}

/**
 * Forecast of the garrison of a besieged province sallying out (order Sally, D-125): one round
 * against every besieging army. Null when it isn't besieged.
 * @returns {Forecast & {besiegersBroke: boolean}|null}
 */
export function forecastSally(rules, world, state, pid) {
  const siege = siegeStatus(rules, world, state, pid);
  if (!siege?.armies.length) return null;
  const start = createSally(rules, world, state, pid, siege);
  const sides = { a: { realm: state.provinces[pid].owner, armies: [siege.garrison] }, b: { realm: siege.realm, armies: siege.armies } };
  let broke = false;
  const step = (b) => { const next = fightRound(rules, b, null); broke = besiegersBroke(next); return next; };
  const f = finish(rules, start, sides, { provinceId: pid, road: null, approaching: [], kind: "sally" }, step, 1);
  return { ...f, winner: broke ? "attacker" : null, timedOut: false, besiegersBroke: broke };
}

/** These armies joining the battle under way on their realm's side. */
function joinForecast(rules, state, battle, key, joining, base) {
  const armies = [...battle.sides[key].armies, ...joining.map((a) => a.id)];
  const combat = setCommand(rules, joining.reduce((c, a) => reinforceSide(rules, c, key, a.units), battle.combat), key, sideOf(rules, state, armies, battle.provinceId, key === "b" ? battle.fort : null));
  const all = { ...battle.sides, [key]: { realm: battle.sides[key].realm, armies } };
  const sides = Object.fromEntries(["a", "b"].map((k) => [k, { ...all[k], realms: sideRealms(state, all[k]) }]));
  if (battle.fort) base.fort = { ...battle.fort, hours: Math.max(0, battle.fort.stormAt - state.time) / MS_PER_HOUR };
  return finish(rules, combat, sides, { ...base, kind: "join", mine: key === "a" ? "attacker" : "defender" });
}

/**
 * Fight the rest of the battle with randomness off, as the engine would (engine/orders/battles.js:
 * a round per combatRoundMs, at most combat.maxRounds in all; one that drags on ends with the
 * attacker falling back).
 */
function finish(rules, start, sides, base, step = (b) => fightRound(rules, b, null), limit = rules.combat.maxRounds) {
  let b = start;
  while (!b.over && b.round < limit) b = step(b);
  const timedOut = !b.over;
  const winner = timedOut ? "b" : b.winner;
  const sum = battleSummary(rules, b);
  const side = (k) => ({
    realm: sides[k].realm,
    realms: sides[k].realms ?? [sides[k].realm],
    armies: [...sides[k].armies],
    start: { ...start.sides[k].units },
    end: { ...b.sides[k].units },
    strengthEnd: b.sides[k].hp0 ? hpOf(rules, b.sides[k].units) / b.sides[k].hp0 : 0,
    lostValue: sum.lostValue[k],
    martial: b.sides[k].martial,
  });
  const rounds = b.round - start.round;
  return {
    mine: "attacker",
    ...base,
    attacker: side("a"),
    defender: side("b"),
    winner: winner === null ? null : winner === "a" ? "attacker" : "defender",
    timedOut,
    rounds,
    hours: (rounds * rules.time.combatRoundMs) / MS_PER_HOUR + (base.fort?.hours ?? 0),
    modifiers: modifiers(rules, start),
  };
}

function hpOf(rules, units) {
  let hp = 0;
  for (const [id, n] of Object.entries(units)) hp += n * rules.units[id].hp;
  return hp;
}

const ROLE = { a: "attacker", b: "defender" };

/**
 * The effects that matter in this battle, read from the same data and rules the combat code uses
 * (descriptive only: the result already includes them).
 */
function modifiers(rules, start) {
  const out = [];
  const { terrain } = start;
  const bonus = defenderTerrainBonus(rules, terrain, start.river);
  if (bonus !== 1) out.push({ kind: "terrainDefense", side: "defender", value: bonus, text: terrain, river: Boolean(start.river) });
  if (start.fortLevel) {
    const { fortDef, wall } = battlefield(rules, start);
    out.push({ kind: "walls", side: "attacker", value: wall }, { kind: "fort", side: "defender", value: fortDef });
  }
  for (const k of ["a", "b"]) {
    for (const [id, n] of Object.entries(start.sides[k].units)) {
      if (!(n > 0)) continue;
      const m = terrainMultiplier(rules, id, terrain);
      if (Math.abs(m - 1) >= 0.05) out.push({ kind: "terrainUnit", side: ROLE[k], unit: id, value: m, text: terrain });
    }
  }
  // Charge: only in the first round of a new battle, for sides with charging units.
  if (start.round === 0) {
    for (const [k, o] of [["a", "b"], ["b", "a"]]) {
      if (!Object.entries(start.sides[k].units).some(([id, n]) => n > 0 && rules.units[id].charge > 0)) continue;
      const left = chargeLeft(rules, start.sides[o].units);
      out.push({ kind: left > 0 ? "charge" : "chargeNegated", side: ROLE[k], value: rules.terrain.charge[terrain], text: terrain, left });
    }
  }
  for (const k of ["a", "b"]) {
    const units = start.sides[k].units;
    const back = Object.entries(units).some(([id, n]) => n > 0 && ["Ranged", "Siege"].some((t) => rules.units[id].tags.includes(t)));
    if (back) out.push({ kind: screensBackLine(rules, units) ? "screened" : "exposed", side: ROLE[k] });
    const m = commanderMultiplier(rules.combat, start.sides[k].martial);
    const traits = Object.entries(traitEffectsFelt(rules, start, k));
    const { vengeancePct, ashorePct, borderFortBonus } = start.sides[k].effects;
    if (borderFortBonus) out.push({ kind: "borderFort", side: ROLE[k], value: 1 + borderFortBonus });
    for (const [id, n] of Object.entries(units)) if (borderFortBonus && n > 0 && rules.units[id].borderFortArmorBonus) out.push({ kind: "fortUnit", side: ROLE[k], unit: id, value: rules.units[id].borderFortArmorBonus });
    const holdsTo = retreatShare(rules, start.sides[k]);
    if (holdsTo < start.sides[k].retreatAt) out.push({ kind: "holdsOut", side: ROLE[k], value: holdsTo });
    if (ashorePct) out.push({ kind: "landing", side: ROLE[k], value: 1 + ashorePct });
    if (vengeancePct) out.push({ kind: "vengeance", side: ROLE[k], value: vengeancePct });
    if (m !== 1 || traits.length) out.push({ kind: start.sides[k].martial === null ? "noCommander" : "commander", side: ROLE[k], value: m });
    for (const [effect, value] of traits) out.push({ kind: "trait", side: ROLE[k], text: effect, value });
  }
  return out;
}

/** The commander's trait effects this side can feel: not a cavalry master's without cavalry. */
function traitEffectsFelt(rules, start, k) {
  const { effects, morale, units } = start.sides[k];
  const has = (tag) => Object.entries(units).some(([id, n]) => n > 0 && rules.units[id].tags.includes(tag));
  const { cavalryDamagePct, levyDamagePct, fortDamagePct, vengeancePct: _, ashorePct: __, borderFortBonus: ___, ...rest } = effects;
  return {
    ...rest, ...(morale !== 1 && { armyMoraleAdd: Math.round((morale - 1) * 100) }),
    ...(cavalryDamagePct && has("Cav") && { cavalryDamagePct }), ...(levyDamagePct && has("Levy") && { levyDamagePct }),
    ...(fortDamagePct && start.fortLevel && has("Siege") && { fortDamagePct }),
  };
}

/** Marching where the player can't see who waits: at best the fort level is known. Null when he sees it. */
function unseen(rules, world, state, at, me, base) {
  const level = state.sight?.[at.province];
  if (level === undefined || level === "own" || (level === "full" && !at.road)) return null;
  const p = state.provinces[at.province];
  if (!hostile(state, me, p.owner)) return null;
  const hidden = armiesHidden(rules, world, state, at.province, at.road ?? null);
  if (at.road) return hidden ? { ...base, kind: "unknown", seen: [], hidden } : null;
  if (p.fortLevel > 0) return { ...base, kind: "walls", walls: { realm: p.owner, companies: null, fortLevel: p.fortLevel }, hidden };
  return { ...base, kind: "unknown", seen: [], hidden };
}

/** A fortified city held only by a hostile garrison: no battle, a blockade. */
function wallsOnly(state, at, me, base) {
  if (at.road) return null;
  const p = state.provinces[at.province];
  if (!(p.fortLevel > 0) || !hostile(state, me, p.owner)) return null;
  const garrison = Object.values(state.armies).filter((a) => a.location === at.province && a.role === "garrison" && a.owner === p.owner && !a.move);
  if (!garrison.length) return null;
  const companies = garrison.reduce((s, a) => s + companiesOf(a.units), 0);
  return { ...base, kind: "walls", walls: { realm: p.owner, companies, fortLevel: p.fortLevel } };
}

/** Is a moving army headed for this place (the city, or the same road point)? */
function marchingTo(a, at) {
  const m = a.move;
  if (at.road) return Boolean(m.point) && samePoint(m.point, at.road);
  return !m.point && m.dest === at.province;
}
