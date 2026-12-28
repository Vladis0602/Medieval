// Armies at sea (stage 4 of the naval layer, D-198 to D-201): where they can cross, how long it takes
// and what it costs. Pure reads; the orders and what happens on the way are in engine/orders/voyages.js.
// Numbers: ships.json `transport`.
//
//   An army embarks in an own or allied Port (seafarers: on any coast where they stand), on hired ships paid per company, and lands on any coast
//   it may enter: quickly in an own or allied Port, slowly on an open shore.
//   At sea it is not in state.armies but in state.voyages, so nothing on land meets it:
//   {id, owner, army, from, dest, at, path, leg, retreat, scheduleId}. `at` is the Port or zone it is at or
//   comes from, `leg` the stretch it sails (null: it waits for a battle of its escort to end).
//   state.embarks[armyId] = {port, dest, boardedAt, scheduleId}: it marches to that Port, or boards there.

import { seafarer } from "./ashore.js";
import { portClosed } from "./blockades.js";
import { allied, atWar } from "./diplomacy.js";
import { coastHours, fleetsIn, isZone, portOpen, sailingTimes, seaBattleOf, wayTo } from "./fleets.js";
import { canEnter, planMove } from "./movement.js";
import { paceOf } from "./pace.js";
import { MS_PER_HOUR } from "./time.js";
import { companiesOf } from "./units.js";

/** Fleet tasks that attack armies at sea. Raiders are after goods. */
export const HUNTING_TASKS = ["guard", "blockade", "escort"];


/** Gold for an army's ships: whole companies, damaged ones too. */
export const passage = (rules, world, army) => Math.ceil(Object.values(army.units).reduce((s, n) => s + Math.ceil(n - 1e-9), 0) * rules.sea.transport.goldPerCompany * (seafarer(rules, world, army.owner)?.priceFactor ?? 1));

/** An army on land or at sea. */
export const armyAnywhere = (state, id) => state.armies[id] ?? state.voyages?.[id]?.army ?? null;

/** Every army of a state, those at sea included. */
export const allArmies = (state) => [...Object.values(state.armies ?? {}), ...Object.values(state.voyages ?? {}).map((v) => v.army)];

/** Hours of boarding or landing, in the match's pace. */
const handling = (rules, state, hours) => hours / paceOf(rules, state).marchSpeed;

/** Is it an open shore for this realm, without a Port that takes its ships in? */
export const openShore = (rules, state, realm, pid) => !portOpen(rules, state, realm, pid);
export const landingHours = (rules, world, state, realm, pid) => handling(rules, state, openShore(rules, state, realm, pid)
  ? rules.sea.transport.shoreHours * (seafarer(rules, world, realm)?.shoreFactor ?? 1) : rules.sea.transport.portHours);

/** Can a realm's army board in this province: in an own or allied Port, or, if it stands there, on any coast (seafarers, D-203)? */
export const canBoard = (rules, world, state, realm, pid, here) => portOpen(rules, state, realm, pid) || Boolean(here && seafarer(rules, world, realm)?.boardOnShore);

/**
 * From a zone to a coast: {path: the zones after it, hours: sailing only}, or null.
 * @param {ReturnType<typeof sailingTimes>} [times]  from that zone, if known already
 */
function wayToCoast(rules, world, state, realm, zone, dest, times = sailingTimes(rules, world, state, realm, rules.sea.transport.speedKmh, zone)) {
  let best = null;
  for (const z of world.seas.ofProvince[dest] ?? []) {
    if (!times[z]) continue;
    const hours = times[z].hours + coastHours(rules, world, state, rules.sea.transport.speedKmh, z, dest);
    if (!best || hours < best.hours) best = { path: wayTo(times, z), hours };
  }
  return best;
}

/**
 * The sea way from a Port to a coast: {path: zones, hours}, or null. A Port closed toward a zone lets nobody out there.
 * @param {Record<string, ReturnType<typeof sailingTimes>>} [known]  times by zone, for many questions about one state
 */
export function seaWay(rules, world, state, realm, port, dest, known = {}) {
  if (port === dest) return null;
  let best = null;
  for (const z of world.seas.ofProvince[port] ?? []) {
    if (portClosed(state, port, z)) continue;
    known[z] ??= sailingTimes(rules, world, state, realm, rules.sea.transport.speedKmh, z);
    const way = wayToCoast(rules, world, state, realm, z, dest, known[z]);
    if (!way) continue;
    const hours = way.hours + coastHours(rules, world, state, rules.sea.transport.speedKmh, z, port);
    if (!best || hours < best.hours) best = { path: [z, ...way.path], hours };
  }
  return best;
}

/**
 * The fastest crossing for an army on land: march to a Port, board, sail, land.
 * @returns {{port: string, dest: string, march: ReturnType<typeof planMove>|null, boardAt: number, sailAt: number, landAt: number,
 *   arriveAt: number, path: string[], shore: boolean, cost: number}|null}
 *   march: null if it stands in the Port; landAt: when it begins to land
 */
export function planCrossing(rules, world, state, army, dest, known = {}) {
  if (!world.seas.ofProvince[dest] || !canEnter(state, army.owner, dest)) return null;
  const T = rules.sea.transport;
  const land = landingHours(rules, world, state, army.owner, dest);
  let best = null;
  for (const port of Object.keys(world.seas.ofProvince)) {
    const here = !army.move && !army.road && army.location === port;
    if (!canBoard(rules, world, state, army.owner, port, here)) continue;
    const way = seaWay(rules, world, state, army.owner, port, dest, known);
    if (!way) continue;
    const march = here ? null : planMove(rules, world, state, army, state.time, { province: port });
    if (!here && !march) continue;
    const boardAt = here ? state.time : march.arriveAt;
    const sailAt = boardAt + handling(rules, state, T.boardHours) * MS_PER_HOUR;
    const landAt = sailAt + way.hours * MS_PER_HOUR;
    const arriveAt = landAt + land * MS_PER_HOUR;
    const worse = best && (Boolean(march?.hostile) - Boolean(best.march?.hostile) || arriveAt - best.arriveAt) >= 0; // rather a longer march than one through hostile land
    if (!worse) best = { port, dest, march, boardAt, sailAt, landAt, arriveAt, path: way.path, shore: openShore(rules, state, army.owner, dest), cost: passage(rules, world, army) };
  }
  return best;
}

export const boardingMs = (rules, state) => handling(rules, state, rules.sea.transport.boardHours) * MS_PER_HOUR;

/** The sea zone an army at sea is in or nearest to; one that leaves or reaches a coast counts as in the zone. */
export function voyageZone(world, v, time) {
  if (!v.leg) return v.at;
  const { from, to, startedAt, arriveAt } = v.leg;
  if (!isZone(world, from)) return to;
  if (!isZone(world, to)) return from;
  return time - startedAt < arriveAt - time ? from : to;
}

/**
 * The way to another coast from where it is at sea. One that sails between two zones finishes that
 * stretch; one that lands somewhere turns back.
 * @returns {{path: string[], hours: number, back: number}|null}  hours: until it has landed; back: ms to get back to the zone first
 */
export function planVoyage(rules, world, state, v, dest) {
  const toCoast = v.leg && !isZone(world, v.leg.to);
  const zone = !v.leg || toCoast ? v.at : v.leg.to;
  const way = wayToCoast(rules, world, state, v.owner, zone, dest);
  if (!way) return null;
  const back = toCoast ? state.time - v.leg.startedAt : 0;
  const wait = toCoast ? back : v.leg ? v.leg.arriveAt - state.time : 0;
  return { path: way.path, back, hours: way.hours + landingHours(rules, world, state, v.owner, dest) + wait / MS_PER_HOUR };
}

/** The nearest own or allied coast from a zone, for ships that turn back: {dest, path}, or null. */
export function nearestShore(rules, world, state, realm, zone, except = null) {
  const times = sailingTimes(rules, world, state, realm, rules.sea.transport.speedKmh, zone);
  let best = null;
  for (const dest of Object.keys(world.seas.ofProvince).sort()) {
    const { owner } = state.provinces[dest];
    if (dest === except || (owner !== realm && !allied(state, realm, owner))) continue;
    const way = wayToCoast(rules, world, state, realm, zone, dest, times);
    const hours = way && way.hours + landingHours(rules, world, state, realm, dest);
    if (way && (!best || hours < best.hours)) best = { dest, path: way.path, hours };
  }
  return best;
}

const friendly = (state, realm, owner) => owner === realm || allied(state, realm, owner);

/** Hostile fleets that would attack a realm's army in a zone: free ones, those no friendly fleet is there to fight. */
export function hunters(state, zone, realm) {
  const here = fleetsIn(state, zone).filter((f) => HUNTING_TASKS.includes(f.task) && !seaBattleOf(state, f.id));
  const shields = here.filter((f) => friendly(state, realm, f.owner));
  return here.filter((f) => atWar(state, f.owner, realm) && !shields.some((x) => atWar(state, x.owner, f.owner)));
}

/** Is a friendly fleet fighting in this zone against someone who would attack the realm's army? */
export const escortFights = (state, zone, realm) => Object.values(state.seaBattles ?? {}).some((b) => b.zoneId === zone
  && ["a", "b"].some((k) => b.sides[k].realms.some((r) => friendly(state, realm, r)) && b.sides[k === "a" ? "b" : "a"].realms.some((r) => atWar(state, r, realm))));

/** The share of an army that hostile ships sink. */
export function sunkShare(rules, fleets) {
  const { lossPerShip, maxLoss } = rules.sea.transport;
  return Math.min(maxLoss, fleets.reduce((s, f) => s + companiesOf(f.ships), 0) * lossPerShip);
}
