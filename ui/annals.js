// What the player's armies and battles are called (D-256): "2nd Army of Esztergom", victor at Nyitra. All of
// it is worked out from the event log as the player sees it, so nothing is stored and saved games have it too.
// Pure: no DOM.

import { placeName } from "../engine/index.js";
import { companiesOf } from "../engine/units.js";
import { ordinal, townOrNone } from "./format.js";

/** A battle with fewer companies than this at its start, both sides together, is a skirmish: no name, no honour. */
const NAMED_FROM = 6;

/** @typedef {{id: string, time: number, provinceId: string, road: {a: string, b: string, f: number}|null, name: string, won: boolean|null, winners: string[]}} Battle
 *   won: null = neither side; winners: the army ids on the winning side */

/** The town of a province: shorter than most provinces' names, and what an army would be called after. */
const townName = (world, pid) => townOrNone(world.provinces[pid]) ?? placeName(world, pid);
/** @param {string} realm */
const onSide = (side, realm) => side.realm === realm || Boolean(side.realms?.includes(realm));

/** What a fight is called. */
function battleName(e, world) {
  const p = e.payload, at = placeName(world, p.provinceId);
  if (e.type === "SallyFought") return `Sally at ${at}`;
  if (p.assault) return `Storming of ${at}`;
  return p.road ? `Battle on the road by ${at}` : `Battle of ${at}`;
}

/** One big fight on land in which the realm took part, or null. */
function battleOf(e, world, realm) {
  if (e.type !== "BattleResolved" && e.type !== "SallyFought") return null;
  const p = e.payload, mine = p.start && (onSide(p.attacker, realm) ? "a" : onSide(p.defender, realm) ? "b" : null);
  if (!mine || companiesOf(p.start.a) + companiesOf(p.start.b) < NAMED_FROM) return null;
  const sally = e.type === "SallyFought", side = p.timedOut ? "b" : p.winner;
  const winner = sally || !p.winnerRealm ? null : side === "a" ? p.attacker : p.defender;
  return {
    id: e.id, time: e.time, provinceId: p.provinceId, road: p.road ?? null, name: battleName(e, world),
    won: winner ? winner === (mine === "a" ? p.attacker : p.defender) : null, winners: winner?.armies ?? [],
  };
}

/** Follows which armies there are, so that a free number is given again: "2nd Army of Esztergom". */
function createRoll(world, realm) {
  const armies = new Map(); // army id → {place, n, honours}
  const inUse = new Map(); // place → numbers borne now
  const free = (place) => { let n = 1; while (inUse.get(place)?.has(n)) n++; return n; };
  return {
    armies,
    join(id, place) {
      if (!id || !place || armies.has(id)) return;
      const n = free(place);
      armies.set(id, { place, n, honours: [] });
      if (!inUse.has(place)) inUse.set(place, new Set());
      inUse.get(place).add(n);
    },
    /** The army is no more; old news still finds its name. */
    leave(id) { const a = armies.get(id); if (a) inUse.get(a.place).delete(a.n); },
    first() { return world.provinceIds.find((pid) => world.scenario.provinces[pid]?.capital && world.scenario.provinces[pid].owner === realm); },
  };
}

function read(world, state, realm) {
  const roll = createRoll(world, realm), battles = [];
  const known = (id) => roll.armies.has(id) || roll.join(id, roll.first());
  // The army of the start has no event of its own: it is one that is there, or marches, before any is raised under its id.
  const raised = new Map(); // army id → was its first news that it was raised?
  for (const { type, payload: p } of state.events) {
    if (p.realm !== realm) continue;
    if (type === "ArmySplit") raised.set(p.newArmyId, true);
    if (p.armyId && !raised.has(p.armyId)) raised.set(p.armyId, type === "UnitRecruited" || type === "LeviesMustered");
  }
  for (const a of Object.values({ ...state.armies, ...state.voyages })) if (a.owner === realm && a.role !== "garrison" && !raised.has(a.id)) known(a.id);
  for (const [id, made] of raised) if (!made) known(id);
  for (const e of state.events) {
    const p = e.payload;
    const battle = battleOf(e, world, realm);
    if (battle) {
      battles.push(battle);
      for (const id of battle.winners) roll.armies.get(id)?.honours.push(battle);
    }
    if (p.realm !== realm) continue;
    if (e.type === "UnitRecruited" || e.type === "LeviesMustered") roll.join(p.armyId, p.provinceId);
    else if (e.type === "ArmySplit") { known(p.armyId); roll.join(p.newArmyId, roll.armies.get(p.armyId)?.place ?? p.provinceId); }
    else if (e.type === "ArmiesMerged") {
      const from = roll.armies.get(p.armyId), into = roll.armies.get(p.intoArmyId);
      if (from && into) into.honours = [...new Set([...into.honours, ...from.honours])].sort((a, b) => a.time - b.time);
      roll.leave(p.armyId);
    } else if (e.type === "ArmyDestroyed" || (e.type === "LeviesDisbanded" && p.armyGone)) { known(p.armyId); roll.leave(p.armyId); }
  }
  return { armies: roll.armies, battles };
}

/** Read once per log: a view has a new list whenever something happened. @type {WeakMap<object, Record<string, ReturnType<typeof read>>>} */
const READ = new WeakMap();

/**
 * The named battles of a realm on land, oldest first, and its armies with where they were raised, their number
 * there and the battles they won.
 * @param {{world: any, state: any}} ctx  state: the player's view
 * @param {string|null|undefined} [realm]  default: the viewer's
 * @returns {{armies: Map<string, {place: string, n: number, honours: Battle[]}>, battles: Battle[]}}
 */
export function annals({ world, state }, realm = state?.viewer ?? Object.values(state?.players ?? {})[0]?.realmId) {
  if (!realm || !state?.events || !world?.scenario) return { armies: new Map(), battles: [] };
  let known = READ.get(state.events);
  if (!known) READ.set(state.events, known = {});
  return (known[realm] ??= read(world, state, realm));
}

/**
 * "Army of Esztergom", "2nd Army of Esztergom": the player's own armies are called after where they were raised.
 * Of others he only knows a number: "Army 7".
 * @param {{id: string}} army
 * @param {{world: any, state: any}} [ctx]
 */
export function armyName(army, ctx) {
  const own = ctx && annals(ctx).armies.get(army.id);
  if (own) return `${own.n > 1 ? `${ordinal(own.n)} ` : ""}Army of ${townName(ctx.world, own.place)}`;
  const n = /_(\d+)$/.exec(army.id)?.[1];
  return n ? `Army ${n}` : army.id;
}

/** The battles an army of the player has won, the latest first. @returns {Battle[]} */
export const honoursOf = (id, ctx) => [...(annals(ctx).armies.get(id)?.honours ?? [])].reverse();
