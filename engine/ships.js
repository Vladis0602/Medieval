// Warships (stage 2 of the naval layer, D-189): the ship types of ships.json as units of the combat
// code, and the yard that builds them. A battle at sea is a battle of engine/combat.js with `rules.sea`
// in place of `rules`: ships for companies, waters for terrain, no commanders, no walls.
// Mirrors sea_battle() in tools/combat_sim.py. Fleets are in engine/fleets.js.

import { missingBuilding, realmRoster, recruitCost, recruitHours, rosterProblem } from "./recruitment.js";
import { resolveUnits } from "./units.js";

const CLASSES = ["Light", "Oared", "Tall"];

/** Check ships.json and make the rules for battles at sea. @param {any} raw  the parsed data files */
export function seaRules(raw) {
  const S = raw.ships;
  const { notes, ...waters } = S.waters ?? {};
  const kinds = Object.keys(waters);
  for (const w of Object.keys(raw.terrain.seasons.sea.speed)) for (const k of [w, `${w}_winter`]) {
    if (!CLASSES.every((c) => waters[k]?.[c] > 0)) throw new Error(`rules: ships.json waters.${k} is missing or bad`);
  }
  const F = S.fleet;
  for (const k of ["upkeepPctOfValuePerHour", "repairPctPerDay", "raidReportHours", "raidReportFrom", "holdShips"]) if (!(F?.[k] > 0)) throw new Error(`rules: ships.json fleet.${k} must be a positive number`);
  for (const k of ["upkeepGoldShare", "sunkShare", "raidShareMax", "raidKept", "coastShare", "openPortFood"]) if (!(F[k] >= 0 && F[k] <= 1)) throw new Error(`rules: ships.json fleet.${k} must be a share from 0 to 1`);
  const T = S.transport;
  for (const k of ["goldPerCompany", "speedKmh", "boardHours", "portHours", "shoreHours"]) if (!(T?.[k] > 0)) throw new Error(`rules: ships.json transport.${k} must be a positive number`);
  for (const k of ["lossPerShip", "maxLoss"]) if (!(T[k] >= 0 && T[k] <= 1)) throw new Error(`rules: ships.json transport.${k} must be a share from 0 to 1`);
  const units = resolveUnits({ units: S.ships, uniqueUnits: S.uniqueShips }, raw.terrain, raw.economy);
  for (const [id, u] of Object.entries(units)) if (!(u.speedKmh > 0) || !(u.raidShare >= 0) || !S.requirements[id]) throw new Error(`rules: ships.json ${id} needs speedKmh, raidShare and requirements`);
  const each = (v) => Object.fromEntries(kinds.map((w) => [w, v]));
  return {
    units,
    combat: { ...raw.units.combat, ...S.combat },
    terrain: {
      terrains: kinds,
      combat: Object.fromEntries(CLASSES.map((c) => [c, Object.fromEntries(kinds.map((w) => [w, waters[w][c]]))])),
      defenderBonus: each(1),
      charge: each(0),
      features: { river: { defenderBonusAdd: 0 } },
    },
    fortLevels: [],
    fleet: F,
    transport: T,
    yard: { unitRequirements: S.requirements, recruitment: raw.buildings.recruitment },
  };
}

/** The waters of a zone in a season, as the combat code knows them. */
export const watersAt = (zone, season) => (season === "winter" ? `${zone.waters}_winter` : zone.waters);

/** Ship types a realm of this culture builds. */
export const shipRoster = (rules, culture) => realmRoster(rules.sea.units, culture);
export const shipProblem = (rules, ship, culture) => rosterProblem(rules.sea.units, ship, culture);
export const shipCost = (rules, ship) => recruitCost(rules.sea.units, ship);
export const shipHours = (rules, ship, buildings) => recruitHours(rules.sea.units, rules.sea.yard, ship, buildings);

/** Does a province have a Port? */
export const hasPort = (rules, prov) => Object.entries(prov.buildings ?? {}).some(([id, n]) => n > 0 && rules.buildings.buildings[id]?.effects?.enablesSeaTrade);

/** The first building level a province lacks for a ship, its Port included; null when it has all. */
export function missingForShip(rules, ship, prov) {
  if (!hasPort(rules, prov)) return { building: Object.keys(rules.buildings.buildings).find((id) => rules.buildings.buildings[id].effects?.enablesSeaTrade), level: 1 };
  return missingBuilding(rules.sea.yard, ship, prov.buildings);
}
