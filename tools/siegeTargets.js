// The siege timing targets of GDD §22 (balance_targets.json "siegeTargets") played out with the real
// engine: an army stands before a castle until it falls or its walls are breached. Used by
// tools/simulator.html, tools/season_sim.js and the tests. Dev tooling, not game code. The breach
// times of engines alone (S1, S2) and the assault trades (F1, F2) are combat targets: balance.js.

import { createEngine, fortLevelDef, foodMaxDays, MS_PER_HOUR, pairKey } from "../engine/index.js";
import { fortHp } from "../engine/combat.js";
import { status } from "./balance.js";

const GIVE_UP_HOURS = 24 * 21;

/**
 * A siege of a castle of this kind on this terrain, just begun: nothing else in the game moves.
 * @returns {{engine: any, state: any, pid: string}}
 */
function siegeOf(rules, world, { fortLevel, terrain = "plains", buildings = {}, units, siegeOrder = "blockade" }) {
  const engine = createEngine(rules, { world });
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [] }));
  const pid = world.provinceIds.find((id) => world.provinces[id].terrain === terrain && !world.realms[s.provinces[id].owner]?.minor);
  const prov = s.provinces[pid];
  const enemy = world.realmIds.find((r) => r !== prov.owner && !world.realms[r].minor);
  const like = Object.values(s.armies);
  const field = like.find((a) => a.owner === enemy && a.role === "field");
  const guard = like.find((a) => a.owner === prov.owner && a.role === "garrison");
  Object.assign(prov, { fortLevel, fortHp: fortHp(rules, fortLevel, terrain), buildings });
  prov.food = foodMaxDays(rules.buildings, fortLevel, buildings);
  s.armies = {
    [field.id]: { ...field, location: pid, units: { ...units }, homes: {}, siegeOrder },
    [guard.id]: { ...guard, location: pid, units: { [rules.buildings.fortifications.garrisonUnit]: fortLevelDef(rules.buildings, fortLevel).garrisonLevies } },
  };
  s.relations[pairKey(enemy, prov.owner)] = { status: "war", since: 0 };
  return { engine, state: s, pid };
}

/** Game hours from the start of the siege to the first event of a type there, or null. */
function hoursUntil(set, type) {
  const { engine, pid } = set;
  let s = set.state;
  const find = (t) => s.events.find((e) => e.type === t && e.payload.provinceId === pid);
  for (let h = 1; h <= GIVE_UP_HOURS; h++) {
    s = engine.advanceTo(s, h * MS_PER_HOUR);
    const end = find(type);
    if (end) return (end.time - find("SiegeStarted").time) / MS_PER_HOUR;
  }
  return null;
}

/**
 * Run every siege target.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {any} targets  balance_targets.json
 * @param {import("../engine/world.js").World} world
 */
export function runSiegeTargets(rules, targets, world) {
  return targets.siegeTargets.map((t) => {
    if (t.type !== "blockade_days" && t.type !== "bombard_hours") throw new Error(`siege targets: unknown type "${t.type}"`);
    const days = t.type === "blockade_days";
    const hours = hoursUntil(siegeOf(rules, world, { ...t, siegeOrder: days ? "blockade" : "bombard" }), days ? "ProvinceCaptured" : "WallsBreached");
    const value = hours === null ? null : days ? hours / 24 : hours;
    const r = { ...t, unit: days ? "days" : "h", value, ok: value !== null && value >= t.min && value <= t.max };
    return { ...r, status: status(r) };
  });
}
