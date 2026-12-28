// Commanders in service (M8, GDD §11, D-129): how many a realm may have, and how a lord gets to an
// army that stands elsewhere. Pure queries; the orders are in engine/orders/commanders.js.

import { armyAnywhere } from "./voyages.js";
import { armyStarts, findRoute } from "./movement.js";
import { armyProvince } from "./supply.js";

/** A realm's living characters, by creation: the ruler and the commanders, captives included. */
export function realmCharacters(state, realmId) {
  return Object.values(state.characters).filter((c) => c.realmId === realmId && c.status !== "dead");
}

/**
 * A realm's places for commanders: some to start with, and one for each province whose building
 * gives one (buildings.json realmCommanderSlotAtLevel), up to a maximum. A captive keeps his place.
 * @returns {{used: number, limit: number, max: number}}
 */
export function commanderSlots(rules, state, realmId) {
  const { startSlots, maxSlots } = rules.data.traits.appointment;
  const defs = rules.buildings.buildings;
  let limit = startSlots;
  for (const p of Object.values(state.provinces)) {
    if (p.owner !== realmId) continue;
    for (const [id, level] of Object.entries(p.buildings)) {
      const at = defs[id]?.effects?.realmCommanderSlotAtLevel;
      if (at && level >= at) limit += 1;
    }
  }
  const used = realmCharacters(state, realmId).filter((c) => c.role === "commander").length;
  return { used, limit: Math.min(limit, maxSlots), max: maxSlots };
}

/** The province a lord is in: his army's, or his own; a captive's is his captor's capital. */
export function lordProvince(state, c) {
  if (c.status === "captured") return state.realms[c.captivity.realm]?.capital ?? c.location; // the captor keeps him close
  const army = c.armyId ? armyAnywhere(state, c.armyId) : null;
  return army ? armyProvince(army, state.time) : c.location;
}

/**
 * A lord's ride to an army: he travels like one company of the unit in appointment.rideAs, on the
 * roads that realm's armies may use.
 * @returns {{here: boolean, to: string, arriveAt: number, path?: string[]}|null}  here: he is there already; null: no way there
 */
export function rideTo(rules, world, state, c, army) {
  const to = armyProvince(army, state.time);
  const from = lordProvince(state, c);
  if (from === to) return { here: true, to, arriveAt: state.time };
  const old = c.armyId ? state.armies[c.armyId] : null;
  const rider = { owner: c.realmId, commanderId: c.id, units: { [rules.data.traits.appointment.rideAs]: 1 }, location: from, move: null, road: old?.road ?? null };
  const route = findRoute(rules, world, state, rider, armyStarts(rules, world, state, rider, state.time), to);
  return route && { here: false, to, arriveAt: Math.ceil(route.arriveAt), path: route.path };
}
