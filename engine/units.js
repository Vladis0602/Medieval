// Unit definitions: core units from units.json and unique units resolved from their base unit
// (delta / set / costMultiplier), each with its cost value and terrain class. Mirrors unit() and
// unit_class() in tools/combat_sim.py exactly, including Python's round-half-to-even on prices.

/** How many companies (or ships) these are, all kinds together. @param {Record<string, number>|null|undefined} units */
export const companiesOf = (units) => Object.values(units ?? {}).reduce((s, n) => s + n, 0);

/**
 * @typedef {object} UnitDef
 * @property {string} id
 * @property {string} name
 * @property {string[]} tags
 * @property {number} hp
 * @property {number} melee
 * @property {number} pierce
 * @property {number} meleeArmor
 * @property {number} pierceArmor
 * @property {Record<string, number>} bonus   bonus damage by target tag
 * @property {number} charge
 * @property {number} value        cost value (resource values from economy.json; levies use balanceValue)
 * @property {string} terrainClass from terrain.json unitClasses (or the unit's own override)
 * @property {Record<string, number>} [cost]
 * @property {number} [javelinRound1Pierce]
 * @property {Record<string, number>} [terrainDamage]  per-terrain damage multiplier for this unit
 * @property {number} [retreatShareMultiplier]  an army of only these retreats at this part of the usual strength (D-232)
 * @property {number} [borderFortArmorBonus]  added to both armours while its army holds a border or coastal fort (D-232)
 */

/**
 * Python's round(): nearest integer, ties to even. Matters for unique-unit prices (262.5 → 262).
 * @param {number} x
 * @returns {number}
 */
export function roundHalfEven(x) {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff === 0.5) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
}

/**
 * Terrain class of a unit: the first rule in terrain.unitClasses.order whose tags it all has.
 * @param {{tags: string[], terrainClass?: string}} unit
 * @param {any} terrain  terrain.json
 * @returns {string}
 */
export function unitClass(unit, terrain) {
  if (unit.terrainClass) return unit.terrainClass;
  for (const rule of terrain.unitClasses.order) {
    if (rule.if.every((tag) => unit.tags.includes(tag))) return rule.class;
  }
  throw new Error(`units: no terrain class matches tags ${unit.tags.join(", ")}`);
}

function applyUnique(base, spec) {
  const u = structuredClone(base);
  for (const [k, v] of Object.entries(spec.delta ?? {})) {
    if (k === "bonus") {
      for (const [tag, dv] of Object.entries(v)) u.bonus[tag] = (u.bonus[tag] ?? 0) + dv;
    } else {
      u[k] = (u[k] ?? 0) + v;
    }
  }
  for (const [k, v] of Object.entries(spec.set ?? {})) u[k] = structuredClone(v);
  const mult = spec.costMultiplier ?? 1.0;
  if (u.cost) u.cost = Object.fromEntries(Object.entries(u.cost).map(([k, v]) => [k, roundHalfEven(v * mult)]));
  if (spec.balanceValue !== undefined) u.balanceValue = spec.balanceValue;
  else if (u.balanceValue !== undefined) u.balanceValue = roundHalfEven(u.balanceValue * mult);
  return u;
}

function costValue(u, resourceValue) {
  if (u.balanceValue) return u.balanceValue;
  let sum = 0;
  for (const [k, v] of Object.entries(u.cost ?? {})) {
    if (resourceValue[k] === undefined) throw new Error(`units: no resource value for "${k}"`);
    sum += resourceValue[k] * v;
  }
  return sum + resourceValue.manpower * (u.manpower ?? 0);
}

/**
 * Resolve every core and unique unit.
 * @param {any} unitsData    units.json
 * @param {any} terrainData  terrain.json
 * @param {any} economyData  economy.json
 * @returns {Record<string, UnitDef>}
 */
export function resolveUnits(unitsData, terrainData, economyData) {
  const resourceValue = economyData.resourceValue;
  const out = {};
  const finish = (id, u, name) => {
    u.id = id;
    u.name = name;
    u.bonus = u.bonus ?? {};
    for (const k of ["melee", "pierce", "meleeArmor", "pierceArmor", "charge"]) u[k] = u[k] ?? 0;
    u.value = costValue(u, resourceValue);
    u.terrainClass = unitClass(u, terrainData);
    out[id] = u;
  };
  for (const [id, def] of Object.entries(unitsData.units)) finish(id, structuredClone(def), def.name);
  for (const [id, spec] of Object.entries(unitsData.uniqueUnits ?? {})) {
    const baseId = spec.replaces ?? spec.base;
    const base = unitsData.units[baseId];
    if (!base) throw new Error(`units: unique unit "${id}" has unknown base "${baseId}"`);
    const name = spec.name ?? id.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    const u = applyUnique({ bonus: {}, ...base }, spec);
    u.baseUnit = baseId;
    u.replaces = spec.replaces ?? null;
    u.culture = spec.culture;
    finish(id, u, name);
  }
  return out;
}
