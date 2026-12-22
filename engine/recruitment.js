// Recruitment rules (M5, GDD §7, §9, D-092): which professional units a realm may recruit, where,
// how long training takes and what it costs. Pure helpers, used by the Recruit order and the UI.
// Every number comes from units.json and buildings.json (recruitment, unitRequirements).

/**
 * The realm's roster: unit ids it may recruit anywhere (buildings aside). Core professionals,
 * plus its own culture's professional uniques; a unique that "replaces" a core unit removes that
 * unit from the roster (France recruits Chevaliers, not Knights). With kind "levy": the levies it raises.
 * @param {Record<string, any>} units   rules.units (resolved)
 * @param {string|null} culture        the realm's culture
 * @param {"pro"|"levy"} [kind]
 * @returns {string[]}
 */
export function realmRoster(units, culture, kind = "pro") {
  const own = Object.values(units).filter((u) => u.culture && u.culture === culture);
  const replaced = new Set(own.map((u) => u.replaces).filter(Boolean));
  return Object.values(units)
    .filter((u) => u.kind === kind)
    .filter((u) => (u.culture ? u.culture === culture : !replaced.has(u.id)))
    .map((u) => u.id);
}

/**
 * Why `unitId` can't be recruited by a realm of `culture` (a reason code), or null.
 * @param {Record<string, any>} units
 * @param {string} unitId
 * @param {string|null} culture
 * @param {"pro"|"levy"} [kind]  recruited (pro) or raised (levy)
 * @returns {"UnknownUnit"|"LevyUnit"|"NotLevy"|"WrongCulture"|"ReplacedByUnique"|null}
 */
export function rosterProblem(units, unitId, culture, kind = "pro") {
  const u = Object.hasOwn(units, unitId) ? units[unitId] : null;
  if (!u) return "UnknownUnit";
  if (u.kind !== kind) return kind === "pro" ? "LevyUnit" : "NotLevy";
  if (u.culture && u.culture !== culture) return "WrongCulture";
  if (!u.culture && Object.values(units).some((x) => x.culture === culture && x.replaces === unitId)) return "ReplacedByUnique";
  return null;
}

/**
 * The buildings a unit needs in the recruiting province, and whether only the capital may.
 * @param {any} buildingsData  buildings.json
 * @param {string} unitId
 * @returns {{needs: Record<string, number>, capitalOnly: boolean}}
 */
export function unitRequirement(buildingsData, unitId) {
  const req = buildingsData.unitRequirements?.[unitId] ?? {};
  /** @type {Record<string, number>} */
  const needs = {};
  for (const [k, v] of Object.entries(req)) if (typeof v === "number") needs[k] = v;
  return { needs, capitalOnly: req.capitalOnly === true };
}

/**
 * The first missing building level for `unitId` in a province, or null when all are met.
 * @param {any} buildingsData
 * @param {string} unitId
 * @param {Record<string, number>} buildings  the province's built levels
 * @returns {{building: string, level: number}|null}
 */
export function missingBuilding(buildingsData, unitId, buildings) {
  const { needs } = unitRequirement(buildingsData, unitId);
  for (const [b, lvl] of Object.entries(needs)) if ((buildings[b] ?? 0) < lvl) return { building: b, level: lvl };
  return null;
}

/**
 * Training hours: the unit's buildHours, less timeReductionPerExtraLevel for each level of its
 * building above the requirement (the smallest surplus if it needs several).
 * @param {Record<string, any>} units
 * @param {any} buildingsData
 * @param {string} unitId
 * @param {Record<string, number>} buildings
 * @returns {number}
 */
export function recruitHours(units, buildingsData, unitId, buildings) {
  const { needs } = unitRequirement(buildingsData, unitId);
  const surplus = Object.entries(needs).map(([b, lvl]) => Math.max(0, (buildings[b] ?? 0) - lvl));
  const extra = surplus.length ? Math.min(...surplus) : 0;
  const cut = buildingsData.recruitment.timeReductionPerExtraLevel * extra;
  return units[unitId].buildHours * Math.max(0, 1 - cut);
}

/**
 * Everything one company costs, manpower included.
 * @param {Record<string, any>} units
 * @param {string} unitId
 * @returns {Record<string, number>}
 */
export function recruitCost(units, unitId) {
  const u = units[unitId];
  return { ...(u.cost ?? {}), ...(u.manpower ? { manpower: u.manpower } : {}) };
}
