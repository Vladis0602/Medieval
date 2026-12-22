// Free fort garrisons (M5, GDD §7, D-097): every fortified realm province holds a garrison of
// fortifications.garrisonLevies companies of fortifications.garrisonUnit (buildings.json), from
// the start of the game. Finishing a fort level fills it up to the new level's count. Minors'
// garrisons come from the scenario instead. Garrisons can't march; they sally out to fight
// beside their realm's army in the city (engine/battles.js fighters).

/**
 * The free garrison of a fort level, as unit counts ({} without a fort).
 * @param {import("./rules.js").Rules} rules
 * @param {number} level
 * @returns {Record<string, number>}
 */
export function garrisonUnits(rules, level) {
  const def = rules.fortLevels.find((f) => f.level === level);
  const n = def?.garrisonLevies ?? 0;
  return n > 0 ? { [rules.buildings.fortifications.garrisonUnit]: n } : {};
}

/** A realm's garrison army in a province, or null. */
export function garrisonOf(state, pid, owner) {
  return Object.values(state.armies).find((a) => a.role === "garrison" && a.location === pid && a.owner === owner) ?? null;
}

/**
 * Fill a province's garrison up to its fort level's free garrison (after a fort level is
 * finished). Creates the garrison if there is none.
 * @param {any} draft
 * @param {any} ctx
 * @param {string} pid
 */
export function fillGarrison(draft, ctx, pid) {
  const prov = draft.provinces[pid];
  const want = garrisonUnits(ctx.rules, prov.fortLevel);
  if (!Object.keys(want).length) return;
  let army = garrisonOf(draft, pid, prov.owner);
  if (!army) {
    const id = ctx.nextId("army");
    army = { id, owner: prov.owner, location: pid, units: {}, commanderId: null, role: "garrison", move: null, road: null, raiding: false, standing: null, homes: {} };
    draft.armies[id] = army;
  }
  for (const [u, n] of Object.entries(want)) army.units[u] = Math.max(army.units[u] ?? 0, n);
  ctx.emit("GarrisonFilled", { realm: prov.owner, provinceId: pid, armyId: army.id, units: { ...army.units } });
}
